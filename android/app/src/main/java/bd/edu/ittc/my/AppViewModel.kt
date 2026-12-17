package bd.edu.ittc.my

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.readCode
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Which screen, and what it shows. */
sealed interface Screen {
    data object Starting : Screen
    data class Problem(val message: String) : Screen
    data object UpdateNeeded : Screen
    data class Phone(val phone: String = "", val busy: Boolean = false, val error: String? = null) : Screen
    data class Code(
        val phone: String,
        val code: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val resendIn: Int = 60,
    ) : Screen
    data class Pick(val students: List<Student>) : Screen
    data class FeesScreen(
        val student: Student,
        val canSwitch: Boolean,
        val fees: Fees? = null,
        val loading: Boolean = true,
        val error: String? = null,
    ) : Screen
}

/**
 * The app's whole flow: start -> phone -> code -> (pick a student if the number has several) ->
 * fees. After signing in the app opens straight on the fees.
 */
class AppViewModel(
    private val api: ApiClient,
    private val auth: Auth,
    private val versionCode: Int,
) : ViewModel() {
    private val _screen = MutableStateFlow<Screen>(Screen.Starting)
    val screen: StateFlow<Screen> = _screen.asStateFlow()

    private var students: List<Student> = emptyList()
    private var countdown: Job? = null

    init {
        start()
    }

    fun start() {
        _screen.value = Screen.Starting
        viewModelScope.launch {
            val config = try {
                api.config()
            } catch (e: ApiException) {
                _screen.value = Screen.Problem(e.message)
                return@launch
            }
            if (versionCode < config.minVersion) {
                _screen.value = Screen.UpdateNeeded
                return@launch
            }
            if (!auth.signedIn) {
                _screen.value = Screen.Phone()
                return@launch
            }
            try {
                showStudents(auth.call { api.me(it) }.students)
            } catch (_: SignedOut) {
                _screen.value = Screen.Phone()
            } catch (e: ApiException) {
                if (e.code == "not_registered") signOut() else _screen.value = Screen.Problem(e.message)
            }
        }
    }

    fun onPhoneChange(value: String) = _screen.update { if (it is Screen.Phone) it.copy(phone = value.take(20), error = null) else it }

    fun requestCode() {
        val s = _screen.value as? Screen.Phone ?: return
        val phone = normalizePhone(s.phone)
        if (phone == null) {
            _screen.value = s.copy(error = "বাংলাদেশি মোবাইল নম্বর দিন, যেমন 01XXXXXXXXX।")
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val sent = api.requestCode(phone)
                _screen.value = Screen.Code(phone = phone, resendIn = sent.retryAfter)
                tick()
            } catch (e: ApiException) {
                _screen.value = s.copy(busy = false, error = e.message)
            }
        }
    }

    fun onCodeChange(value: String) = _screen.update { if (it is Screen.Code) it.copy(code = value.take(12), error = null) else it }

    /** From the SMS: fill in and sign in at once. */
    fun onCodeFromSms(code: String) {
        onCodeChange(code)
        verify()
    }

    fun verify() {
        val s = _screen.value as? Screen.Code ?: return
        if (s.busy) return
        val code = readCode(s.code)
        if (code == null) {
            _screen.value = s.copy(error = "SMS-এ আসা ৬ সংখ্যার কোডটা দিন।")
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val signed = api.verifyCode(s.phone, code)
                auth.start(signed.session)
                countdown?.cancel()
                showStudents(signed.students)
            } catch (e: ApiException) {
                _screen.update { if (it is Screen.Code) it.copy(busy = false, error = e.message) else it }
            }
        }
    }

    fun resendCode() {
        val s = _screen.value as? Screen.Code ?: return
        if (s.resendIn > 0 || s.busy) return
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val sent = api.requestCode(s.phone)
                _screen.update { if (it is Screen.Code) it.copy(busy = false, resendIn = sent.retryAfter) else it }
                tick()
            } catch (e: ApiException) {
                _screen.update {
                    if (it is Screen.Code) it.copy(busy = false, error = e.message, resendIn = e.retryAfter ?: 0) else it
                }
                if ((e.retryAfter ?: 0) > 0) tick()
            }
        }
    }

    fun changeNumber() {
        countdown?.cancel()
        val s = _screen.value as? Screen.Code
        _screen.value = Screen.Phone(phone = s?.phone ?: "")
    }

    private fun tick() {
        countdown?.cancel()
        countdown = viewModelScope.launch {
            while (true) {
                delay(1000)
                val s = _screen.value as? Screen.Code ?: return@launch
                if (s.resendIn <= 0) return@launch
                _screen.value = s.copy(resendIn = s.resendIn - 1)
            }
        }
    }

    private fun showStudents(list: List<Student>) {
        students = list
        when {
            list.isEmpty() -> signOut()
            list.size == 1 -> open(list[0])
            else -> _screen.value = Screen.Pick(list)
        }
    }

    fun open(student: Student) {
        _screen.value = Screen.FeesScreen(student = student, canSwitch = students.size > 1)
        loadFees()
    }

    fun switchStudent() {
        if (students.size > 1) _screen.value = Screen.Pick(students)
    }

    fun loadFees() {
        val s = _screen.value as? Screen.FeesScreen ?: return
        _screen.value = s.copy(loading = true, error = null)
        viewModelScope.launch {
            try {
                val fees = auth.call { api.fees(it, s.student.id) }
                _screen.update { if (it is Screen.FeesScreen && it.student.id == s.student.id) it.copy(fees = fees, loading = false) else it }
            } catch (_: SignedOut) {
                _screen.value = Screen.Phone()
            } catch (e: ApiException) {
                if (e.code == "not_found") {
                    // No longer theirs (e.g. archived): start again.
                    start()
                    return@launch
                }
                _screen.update { if (it is Screen.FeesScreen) it.copy(loading = false, error = e.message) else it }
            }
        }
    }

    /** Back from the pay page (myittc://payment?tran=...): show the fees again. */
    fun onPaymentReturn() {
        if (_screen.value is Screen.FeesScreen) loadFees()
    }

    fun signOut() {
        countdown?.cancel()
        students = emptyList()
        viewModelScope.launch {
            auth.signOut()
            _screen.value = Screen.Phone()
        }
    }
}
