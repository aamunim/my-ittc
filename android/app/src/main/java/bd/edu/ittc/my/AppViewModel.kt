package bd.edu.ittc.my

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.IdCardInfo
import bd.edu.ittc.my.api.Profile
import bd.edu.ittc.my.api.Statement
import bd.edu.ittc.my.api.Institution
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.api.Payment
import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.readCode
import bd.edu.ittc.my.util.readRoll
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Which screen, and what it shows. */
enum class Page { Dashboard, Fees, Profile, IdCard, Statement }

/** The student's photo; [tag] is the profile's photo tag, which changes with the picture. */
class Photo(val tag: String, val bytes: ByteArray)

/** Where a payment stands on the result screen. */
enum class Phase {
    /** The payment page is open in the browser. */
    Waiting,
    /** Back from it: asking the server. */
    Checking,
    Paid,
    /** Failed or cancelled: no money was taken. */
    Failed,
    /** Not confirmed after about two minutes. */
    Pending,
}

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
    /** Choosing what to pay; [home] is where Back goes. */
    data class Pay(
        val home: Home,
        val fees: Fees,
        val choice: Int = 0,
        val other: String = "",
        val busy: Boolean = false,
        val error: String? = null,
    ) : Screen
    data class PayResult(
        val home: Home,
        val tranId: String,
        val phase: Phase,
        val payment: Payment? = null,
        val error: String? = null,
    ) : Screen
    data class ReceiptList(
        val home: Home,
        val receipts: List<Receipt>? = null,
        val pending: List<Payment> = emptyList(),
        val loading: Boolean = true,
        val error: String? = null,
    ) : Screen
    data class Code(
        val phone: String,
        val code: String = "",
        val busy: Boolean = false,
        val error: String? = null,
        val resendIn: Int = 60,
    ) : Screen
    data class Pick(val students: List<Student>) : Screen
    /**
     * Signed in: the dashboard, or one of its pages ([page]). The fees feed the dashboard and the
     * fees page; the profile, card and statement are fetched when their page opens
     * ([pageLoading], [pageError]) and kept while the student stays signed in.
     */
    data class Home(
        val student: Student,
        val canChangePassword: Boolean,
        val page: Page = Page.Dashboard,
        val fees: Fees? = null,
        val loading: Boolean = true,
        val error: String? = null,
        val notice: String? = null,
        val profile: Profile? = null,
        val photo: Photo? = null,
        val card: IdCardInfo? = null,
        val statement: Statement? = null,
        val pageLoading: Boolean = false,
        val pageError: String? = null,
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
    private val brandStore: BrandStore = BrandStore(null),
) : ViewModel() {
    private val _screen = MutableStateFlow<Screen>(Screen.Starting)
    val screen: StateFlow<Screen> = _screen.asStateFlow()

    private val _brand = MutableStateFlow(brandStore.load() ?: Brand())

    /** The institute's name and logo: kept on the phone, refreshed when the office changes them. */
    val brand: StateFlow<Brand> = _brand.asStateFlow()

    private var students: List<Student> = emptyList()
    private var login: Login = Login()
    private var countdown: Job? = null
    private var checking: Job? = null
    private var payOpenedAt = 0L
    /** A payment the app was opened for (myittc://payment?tran=...) before it was signed in. */
    private var returnedTran: String? = null
    private val _links = Channel<String>(Channel.BUFFERED)

    /** Pages to open in the browser (a Custom Tab): the payment page, a receipt's check page. */
    val links: Flow<String> = _links.receiveAsFlow()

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
            refreshBrand(config.institution)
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

    /**
     * The names come with the config; the logo and the rest only when the logo's hash changed (or
     * nothing is kept yet). A failure keeps what the phone has.
     */
    private fun refreshBrand(i: Institution) {
        val kept = _brand.value
        val named = kept.copy(profile = kept.profile.copy(nameBn = i.nameBn ?: kept.profile.nameBn, nameEn = i.nameEn))
        if (named != kept) {
            _brand.value = named
            brandStore.save(named)
        }
        if (kept.complete && kept.profileHash == i.profileHash) return
        viewModelScope.launch {
            val profile = runCatching { api.institution() }.getOrNull() ?: return@launch
            val fresh = Brand(profile, i.profileHash, complete = true)
            _brand.value = fresh
            brandStore.save(fresh)
        }
    }

    /** The receipt of a finished online payment, to save it (from the result screen). */
    suspend fun receiptOf(studentId: String, receiptNo: String): Receipt? = try {
        auth.call { api.receipts(it, studentId) }.receipts.firstOrNull { it.receiptNo == receiptNo }
    } catch (_: Exception) {
        null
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
                    _screen.value = back.copy(student = same, notice = "Your password was changed.")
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
        val home = Screen.Home(student = student, canChangePassword = login.password)
        _screen.value = home
        loadFees()
        returnedTran?.let { tran ->
            returnedTran = null
            _screen.value = Screen.PayResult(home, tran, Phase.Checking)
            checkPayment()
        }
    }

    fun showPage(page: Page) {
        _screen.update { if (it is Screen.Home) it.copy(page = page, notice = null, pageError = null) else it }
        if (page == Page.Profile || page == Page.IdCard || page == Page.Statement) loadPage()
    }

    fun noticeShown() = _screen.update { if (it is Screen.Home) it.copy(notice = null) else it }

    /**
     * The open page's data: the profile always (the card and the statement PDF show it too), with
     * the photo when it changed, and the card or the statement for their pages.
     */
    fun loadPage() {
        val s = _screen.value as? Screen.Home ?: return
        val page = s.page
        if (page != Page.Profile && page != Page.IdCard && page != Page.Statement) return
        val id = s.student.id
        _screen.value = s.copy(pageLoading = true, pageError = null)
        viewModelScope.launch {
            try {
                val (profile, card, statement) = coroutineScope {
                    val p = async { auth.call { api.profile(it, id) } }
                    val c = if (page == Page.IdCard) async { auth.call { api.idCard(it, id) } } else null
                    val st = if (page == Page.Statement) async { auth.call { api.statement(it, id) } } else null
                    Triple(p.await(), c?.await(), st?.await())
                }
                val tag = profile.photo
                val kept = (_screen.value as? Screen.Home)?.photo
                val photo = when {
                    tag == null -> null
                    kept != null && kept.tag == tag -> kept
                    // The photo is a nicety: without it the card shows the initials.
                    else -> try {
                        auth.call { api.photo(it, id) }?.let { Photo(tag, it) }
                    } catch (_: ApiException) {
                        null
                    }
                }
                _screen.update {
                    if (it is Screen.Home && it.student.id == id) {
                        it.copy(
                            profile = profile,
                            photo = photo,
                            card = card ?: it.card,
                            statement = statement ?: it.statement,
                            pageLoading = false,
                        )
                    } else {
                        it
                    }
                }
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                if (e.code == "not_found") {
                    start()
                    return@launch
                }
                _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(pageLoading = false, pageError = e.message) else it }
            }
        }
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

    // Paying online.

    fun openPay() {
        val home = _screen.value as? Screen.Home ?: return
        val fees = home.fees ?: return
        if (payOptions(fees).isEmpty()) return
        _screen.value = Screen.Pay(home = home.copy(page = Page.Fees, notice = null), fees = fees)
    }

    fun onPayChoice(index: Int) = _screen.update { if (it is Screen.Pay) it.copy(choice = index, error = null) else it }

    fun onOtherAmount(value: String) = _screen.update { if (it is Screen.Pay) it.copy(other = value.take(12), error = null) else it }

    /** The amount the current choice pays, or null while "another amount" is not a valid one. */
    fun chosenAmount(s: Screen.Pay): Double? {
        val option = payOptions(s.fees).getOrNull(s.choice) ?: return null
        return if (option.other) readAmount(s.other, s.fees.totals.payable) else option.amount
    }

    fun startPay() {
        val s = _screen.value as? Screen.Pay ?: return
        if (s.busy) return
        val option = payOptions(s.fees).getOrNull(s.choice) ?: return
        val amount = chosenAmount(s)
        if (amount == null) {
            _screen.value = s.copy(error = "Enter an amount from Tk 1 to ${bd.edu.ittc.my.util.taka(s.fees.totals.payable)}.")
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val started = auth.call { api.pay(it, s.home.student.id, amount, option.installmentId) }
                payOpenedAt = System.currentTimeMillis()
                _screen.value = Screen.PayResult(s.home, started.tranId, Phase.Waiting)
                _links.send(started.checkoutUrl)
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                _screen.update { if (it is Screen.Pay) it.copy(busy = false, error = e.message) else it }
            }
        }
    }

    fun closePay() {
        val s = _screen.value as? Screen.Pay ?: return
        if (!s.busy) _screen.value = s.home
    }

    /** Back in the app while the payment page was open (the student closed the tab). */
    fun onResumed() {
        val s = _screen.value as? Screen.PayResult ?: return
        if (s.phase == Phase.Waiting && System.currentTimeMillis() - payOpenedAt > 1500) checkPayment()
    }

    /** Back from the pay page by its link (myittc://payment?tran=...). */
    fun onPaymentReturn(link: String) {
        val tran = link.ifEmpty { null }
        when (val s = _screen.value) {
            is Screen.PayResult -> if (tran == null || tran == s.tranId) {
                if (s.phase != Phase.Paid && s.phase != Phase.Checking) checkPayment()
            } else {
                _screen.value = Screen.PayResult(s.home, tran, Phase.Checking)
                checkPayment()
            }
            is Screen.Home -> if (tran != null) {
                _screen.value = Screen.PayResult(s.copy(notice = null), tran, Phase.Checking)
                checkPayment()
            } else {
                loadFees()
            }
            is Screen.Pay, is Screen.ReceiptList -> if (tran != null) {
                val home = if (s is Screen.Pay) s.home else (s as Screen.ReceiptList).home
                _screen.value = Screen.PayResult(home, tran, Phase.Checking)
                checkPayment()
            }
            // Not signed in yet (the app was started by the link): check once a student is open.
            else -> if (tran != null) returnedTran = tran
        }
    }

    /**
     * Asks the server about the payment every 3 seconds for about two minutes. Only the server
     * knows: it hears from the gateway. The app never decides a payment went through.
     */
    fun checkPayment() {
        val s = _screen.value as? Screen.PayResult ?: return
        checking?.cancel()
        _screen.value = s.copy(phase = Phase.Checking, error = null)
        checking = viewModelScope.launch {
            var last: Payment? = s.payment
            repeat(40) { round ->
                if (round > 0) delay(3000)
                val now = _screen.value as? Screen.PayResult ?: return@launch
                if (now.tranId != s.tranId) return@launch
                try {
                    val p = auth.call { api.payment(it, s.tranId) }
                    last = p
                    val phase = when (p.status) {
                        "paid" -> Phase.Paid
                        "failed", "cancelled" -> Phase.Failed
                        else -> null
                    }
                    if (phase != null) {
                        _screen.update { if (it is Screen.PayResult && it.tranId == s.tranId) it.copy(phase = phase, payment = p) else it }
                        return@launch
                    }
                    _screen.update { if (it is Screen.PayResult && it.tranId == s.tranId) it.copy(payment = p) else it }
                } catch (_: SignedOut) {
                    _screen.value = signInScreen()
                    return@launch
                } catch (e: ApiException) {
                    if (e.code != NO_NETWORK) {
                        _screen.update {
                            if (it is Screen.PayResult && it.tranId == s.tranId) it.copy(phase = Phase.Pending, payment = last, error = e.message) else it
                        }
                        return@launch
                    }
                }
            }
            _screen.update { if (it is Screen.PayResult && it.tranId == s.tranId) it.copy(phase = Phase.Pending, payment = last) else it }
        }
    }

    /** Leave the result: back to the dashboard, with the fees fresh. */
    fun closeResult() {
        val s = _screen.value as? Screen.PayResult ?: return
        checking?.cancel()
        _screen.value = s.home.copy(page = Page.Dashboard)
        loadFees()
    }

    /** After a failed payment: the pay screen again, with fresh fees. */
    fun payAgain() {
        val s = _screen.value as? Screen.PayResult ?: return
        checking?.cancel()
        _screen.value = s.home.copy(page = Page.Fees)
        loadFees()
    }

    // Receipts.

    fun openReceipts() {
        val home = when (val s = _screen.value) {
            is Screen.Home -> s.copy(notice = null)
            is Screen.PayResult -> { checking?.cancel(); loadFeesLater = true; s.home.copy(page = Page.Dashboard) }
            else -> return
        }
        _screen.value = Screen.ReceiptList(home)
        loadReceipts()
    }

    private var loadFeesLater = false

    fun loadReceipts() {
        val s = _screen.value as? Screen.ReceiptList ?: return
        _screen.value = s.copy(loading = true, error = null)
        viewModelScope.launch {
            try {
                val id = s.home.student.id
                // Both at once; a failure of either ends here (coroutineScope rethrows it).
                val (list, payments) = coroutineScope {
                    val receipts = async { auth.call { api.receipts(it, id) } }
                    val payments = async { auth.call { api.payments(it, id) } }
                    receipts.await().receipts to payments.await().payments
                }
                // Online payments the gateway has not confirmed yet, from the last day.
                val since = java.time.Instant.now().minusSeconds(24 * 3600)
                val pending = payments.filter { p ->
                    p.status == "started" && runCatching { java.time.OffsetDateTime.parse(p.createdAt).toInstant().isAfter(since) }.getOrDefault(false)
                }
                _screen.update { if (it is Screen.ReceiptList) it.copy(receipts = list, pending = pending, loading = false) else it }
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                _screen.update { if (it is Screen.ReceiptList) it.copy(loading = false, error = e.message) else it }
            }
        }
    }

    fun closeReceipts() {
        val s = _screen.value as? Screen.ReceiptList ?: return
        _screen.value = s.home
        if (loadFeesLater || s.home.fees == null) {
            loadFeesLater = false
            loadFees()
        }
    }

    /** A receipt's public check page, in the browser. */
    fun openLink(url: String) {
        if (url.startsWith("https://")) _links.trySend(url)
    }

    fun signOut() {
        countdown?.cancel()
        checking?.cancel()
        students = emptyList()
        viewModelScope.launch {
            auth.signOut()
            _screen.value = signInScreen()
        }
    }
}
