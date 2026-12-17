package bd.edu.ittc.my

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.readCode
import bd.edu.ittc.my.util.readRoll
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Which screen, and what it shows. */
enum class Page { Dashboard, Fees }

sealed interface Screen {
    data object Starting : Screen
    data class Problem(val message: String) : Screen
    data object UpdateNeeded : Screen
    /** The SMS code. [passwordToo]: the roll number and password are a way in as well. */
    data class Phone(
        val phone: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val passwordToo: Boolean = false,
    ) : Screen
    /** Roll number and password. [otpToo]: the SMS code is a way in as well ("forgot password"). */
    data class Password(
        val roll: String = "",
        val password: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val otpToo: Boolean = false,
    ) : Screen
    /**
     * A new password. On the first sign-in with the office's password ([back] null), [current] is
     * the password just used, kept in memory only for this screen. From the menu ([back] the page
     * to return to), the student types the current one.
     */
    data class NewPassword(
        val roll: String?,
        val current: String,
        val new: String = "",
        val again: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val back: Home? = null,
    ) : Screen
    data class Code(
        val phone: String,
        val code: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val resendIn: Int = 60,
    ) : Screen
    data class Pick(val students: List<Student>) : Screen
    /** Signed in: the dashboard, or one of its modules ([page]). The fees feed both. */
    data class Home(
        val student: Student,
        val canSwitch: Boolean,
        val canChangePassword: Boolean,
        val page: Page = Page.Dashboard,
        val fees: Fees? = null,
        val loading: Boolean = true,
        val error: String? = null,
        val notice: String? = null,
    ) : Screen
}

/**
 * The app's whole flow: start -> sign in (roll number and password, or phone and SMS code, as the
 * office set on the panel) -> (a new password on the first password sign-in) -> (pick a student
 * if the number has several) -> the dashboard, with a tile for each module (fees for now).
 */
class AppViewModel(
    private val api: ApiClient,
    private val auth: Auth,
    private val versionCode: Int,
) : ViewModel() {
    private val _screen = MutableStateFlow<Screen>(Screen.Starting)
    val screen: StateFlow<Screen> = _screen.asStateFlow()

    private var students: List<Student> = emptyList()
    private var login: Login = Login()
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
            login = config.login
            if (!auth.signedIn) {
                _screen.value = signInScreen()
                return@launch
            }
            try {
                showStudents(auth.call { api.me(it) }.students)
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                when (e.code) {
                    // Signed in with the office's password, closed before choosing one's own: the
                    // old password is not kept, so sign in again.
                    "password_change_required", "not_registered" -> signOut()
                    else -> _screen.value = Screen.Problem(e.message)
                }
            }
        }
    }

    /** The first sign-in screen: the password one when that way in is open. */
    private fun signInScreen(): Screen =
        if (login.password) Screen.Password(otpToo = login.otp) else Screen.Phone()

    /** The office closed this way in while the screen was open: read the ways in again. */
    private fun wayClosed(e: ApiException): Boolean {
        if (e.code != "otp_login_off" && e.code != "password_login_off") return false
        countdown?.cancel()
        viewModelScope.launch {
            login = runCatching { api.config().login }.getOrDefault(login)
            _screen.value = when (val next = signInScreen()) {
                is Screen.Password -> next.copy(error = e.message)
                is Screen.Phone -> next.copy(error = e.message)
                else -> next
            }
        }
        return true
    }

    fun usePassword() {
        countdown?.cancel()
        if (login.password) _screen.value = Screen.Password(otpToo = login.otp)
    }

    fun useCode() {
        if (login.otp) _screen.value = Screen.Phone(passwordToo = login.password)
    }

    fun onRollChange(value: String) = _screen.update { if (it is Screen.Password) it.copy(roll = value.take(40), error = null) else it }

    fun onPasswordChange(value: String) = _screen.update { if (it is Screen.Password) it.copy(password = value.take(100), error = null) else it }

    fun passwordLogin() {
        val s = _screen.value as? Screen.Password ?: return
        if (s.busy) return
        val roll = readRoll(s.roll)
        if (roll == null || s.password.isEmpty()) {
            _screen.value = s.copy(error = "Enter your roll number and password.")
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val signed = api.passwordLogin(roll, s.password)
                auth.start(signed.session)
                if (signed.mustChangePassword) {
                    _screen.value = Screen.NewPassword(roll = roll, current = s.password)
                } else {
                    showStudents(signed.students)
                }
            } catch (e: ApiException) {
                if (wayClosed(e)) return@launch
                _screen.update { if (it is Screen.Password) it.copy(busy = false, error = e.message, password = "") else it }
            }
        }
    }

    /** From the menu: change one's password (only for a password sign-in; the API says if not). */
    fun changePasswordFromMenu() {
        val home = _screen.value as? Screen.Home ?: return
        _screen.value = Screen.NewPassword(roll = home.student.studentCode, current = "", back = home.copy(notice = null))
    }

    fun cancelPasswordChange() {
        val s = _screen.value as? Screen.NewPassword ?: return
        if (s.busy) return
        if (s.back != null) _screen.value = s.back else signOut()
    }

    fun onCurrentPasswordChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(current = value.take(100), error = null) else it }

    fun onNewPasswordChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(new = value.take(100), error = null) else it }

    fun onAgainChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(again = value.take(100), error = null) else it }

    fun changePassword() {
        val s = _screen.value as? Screen.NewPassword ?: return
        if (s.busy) return
        val problem = if (s.back != null && s.current.isEmpty()) {
            "Enter your current password."
        } else {
            newPasswordProblem(s.new, s.again, s.roll, s.current)
        }
        if (problem != null) {
            _screen.value = s.copy(error = problem)
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val done = auth.call { api.changePassword(it, s.current, s.new) }
                auth.start(done.session)
                val back = s.back
                val same = back?.let { b -> done.students.firstOrNull { it.id == b.student.id } }
                if (back != null && same != null) {
                    students = done.students
                    _screen.value = back.copy(student = same, canSwitch = students.size > 1, notice = "Your password was changed.")
                    loadFees()
                } else {
                    showStudents(done.students)
                }
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                val message = if (e.code == "not_found") "You signed in with an SMS code: there is no password to change." else e.message
                _screen.update { if (it is Screen.NewPassword) it.copy(busy = false, error = message) else it }
            }
        }
    }

    fun onPhoneChange(value: String) = _screen.update { if (it is Screen.Phone) it.copy(phone = value.take(20), error = null) else it }

    fun requestCode() {
        val s = _screen.value as? Screen.Phone ?: return
        val phone = normalizePhone(s.phone)
        if (phone == null) {
            _screen.value = s.copy(error = "Enter a Bangladeshi mobile number, like 01XXXXXXXXX.")
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val sent = api.requestCode(phone)
                _screen.value = Screen.Code(phone = phone, resendIn = sent.retryAfter)
                tick()
            } catch (e: ApiException) {
                if (wayClosed(e)) return@launch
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
            _screen.value = s.copy(error = "Enter the 6-digit code from the SMS.")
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
                if (wayClosed(e)) return@launch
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
        _screen.value = Screen.Phone(phone = s?.phone ?: "", passwordToo = login.password)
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
        _screen.value = Screen.Home(student = student, canSwitch = students.size > 1, canChangePassword = login.password)
        loadFees()
    }

    fun showPage(page: Page) = _screen.update { if (it is Screen.Home) it.copy(page = page, notice = null) else it }

    fun noticeShown() = _screen.update { if (it is Screen.Home) it.copy(notice = null) else it }

    fun switchStudent() {
        if (students.size > 1) _screen.value = Screen.Pick(students)
    }

    fun loadFees() {
        val s = _screen.value as? Screen.Home ?: return
        _screen.value = s.copy(loading = true, error = null)
        viewModelScope.launch {
            try {
                val fees = auth.call { api.fees(it, s.student.id) }
                _screen.update { if (it is Screen.Home && it.student.id == s.student.id) it.copy(fees = fees, loading = false) else it }
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                if (e.code == "not_found") {
                    // No longer theirs (e.g. archived): start again.
                    start()
                    return@launch
                }
                _screen.update { if (it is Screen.Home) it.copy(loading = false, error = e.message) else it }
            }
        }
    }

    /** Back from the pay page (myittc://payment?tran=...): show the fees again. */
    fun onPaymentReturn() {
        if (_screen.value is Screen.Home) loadFees()
    }

    fun signOut() {
        countdown?.cancel()
        students = emptyList()
        viewModelScope.launch {
            auth.signOut()
            _screen.value = signInScreen()
        }
    }
}
