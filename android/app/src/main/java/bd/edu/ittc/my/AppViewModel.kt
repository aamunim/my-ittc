package bd.edu.ittc.my

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.ExamCard
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Helpline
import bd.edu.ittc.my.api.HomeData
import bd.edu.ittc.my.api.IdCardInfo
import bd.edu.ittc.my.api.Institution
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.api.Payment
import bd.edu.ittc.my.api.Profile
import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.api.Statement
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Door
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.LearnStore
import bd.edu.ittc.my.learn.MemoryLearnStore
import bd.edu.ittc.my.learn.MemoryOfficeStore
import bd.edu.ittc.my.learn.OFFICE
import bd.edu.ittc.my.learn.OfficeStore
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadRules
import bd.edu.ittc.my.head.HeadSignedIn
import bd.edu.ittc.my.learn.ACCOUNT
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.inTongue
import bd.edu.ittc.my.learn.startAt
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.EntryStore
import bd.edu.ittc.my.session.MemoryEntryStore
import bd.edu.ittc.my.session.MemorySnapshotStore
import bd.edu.ittc.my.session.Name
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.session.Role
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.session.Snapshot
import bd.edu.ittc.my.session.SnapshotStore
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.readCode
import bd.edu.ittc.my.util.readRoll
import bd.edu.ittc.my.util.say
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject

/** How long a sign-in waits for the other parts of the same one. */
private const val BESIDE = 8000L

/** How long the password given at the sign-in is good for the website's code: a little less than the website waits. */
private const val HALF = (8 * 60 - 5) * 60_000L

/** Which screen, and what it shows. */
enum class Page { Dashboard, Learn, Fees, Profile, IdCard, Statement, Exam, ExamCard }

/** A screen's name in the website's report; null: nothing to count. */
fun pageOf(screen: Screen, learn: List<String>, staff: List<String>): String? = when (screen) {
    // Staff at work are not its users.
    Screen.Starting, is Screen.Problem, Screen.UpdateNeeded, Screen.Office, is Screen.OfficeEntry, is Screen.OpenWebsite, Screen.Head -> null
    Screen.Teacher -> staff.last().takeIf { it != ACCOUNT }?.let { "/$it" }
    is Screen.Pay, is Screen.PayResult -> "pay"
    is Screen.ReceiptList -> "receipts"
    is Screen.Home -> when (screen.page) {
        Page.Dashboard -> "home"
        Page.Learn -> "/${learn.last()}"
        Page.Fees -> "fees"
        Page.Profile -> "profile"
        Page.IdCard -> "id-card"
        Page.Statement -> "statement"
        Page.Exam -> "exam"
        Page.ExamCard -> "admit-card"
    }
    else -> "sign-in"
}?.take(300)

/** Whose tab of the sign-in screen it is; null: not that screen. */
fun roleOf(screen: Screen): Role? = when (screen) {
    is Screen.Password, is Screen.Phone, is Screen.Code -> Role.Student
    is Screen.TeacherEntry -> Role.Teacher
    is Screen.OfficeEntry -> Role.Staff
    else -> null
}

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
    /** A teacher, signed in: the LMS and nothing else. */
    data object Teacher : Screen
    /**
     * A teacher's sign-in, with the mobile number and password of the LMS. [first]: the password is the
     * office's, and they choose their own now.
     */
    data class TeacherEntry(
        val who: String = "",
        val password: String = "",
        val first: Boolean = false,
        val new: String = "",
        val again: String = "",
        val busy: Boolean = false,
        val error: String? = null,
    ) : Screen
    /** Staff, signed in: the panel's work. */
    data object Office : Screen
    /**
     * The staff's sign-in, one for both parts: the email of the panel for the website, the principal's email or a mobile
     * number for staff attendance. [codeToo]: now the code of their 2FA app. [first]: the password is the
     * office's, and they choose their own now.
     */
    data class OfficeEntry(
        val email: String = "",
        val password: String = "",
        val codeToo: Boolean = false,
        val code: String = "",
        val first: Boolean = false,
        val new: String = "",
        val again: String = "",
        val busy: Boolean = false,
        val error: String? = null,
    ) : Screen
    /**
     * The website's part, for whoever is in another of theirs already. Only the code of their 2FA app while the
     * password is done ([codeOnly]), else that too. [from]: where Back goes.
     */
    data class OpenWebsite(
        val email: String = "",
        val password: String = "",
        val code: String = "",
        val codeOnly: Boolean = false,
        val from: Part = Part.Attendance,
        val busy: Boolean = false,
        val error: String? = null,
    ) : Screen
    /** The principal, or one of the staff with their own days, signed in: staff attendance and nothing else. */
    data object Head : Screen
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
        /** The exam they came to pay for. */
        val exam: Exam? = null,
        /** The phone's lock was opened just before, for the amount on the fees page. */
        val open: Boolean = false,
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
        /** The exams they were put on the list of, the next one first. */
        val exams: List<Exam> = emptyList(),
        /** The exam of the open page, and its admit card. */
        val examId: String? = null,
        val examCard: ExamCard? = null,
        val pageLoading: Boolean = false,
        val pageError: String? = null,
        /** [fees] are the copy kept on the phone: the server has not answered yet. No paying. */
        val stale: Boolean = false,
        /** When [fees] came from the server (epoch milliseconds). */
        val feesAt: Long = 0,
        /** The office's numbers behind the Helpline button. */
        val helplines: List<Helpline> = emptyList(),
        /** The LMS is open to this student: it is in the menu. */
        val learn: Boolean = false,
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
    private val offline: SnapshotStore = MemorySnapshotStore(),
    private val learn: LearnClient? = null,
    private val learnStore: LearnStore = MemoryLearnStore(),
    private val now: () -> Long = { System.currentTimeMillis() },
    /** The same LMS with a teacher's sign-in, which the phone remembers. */
    private val staffLearn: LearnClient? = null,
    /** The panel's work, with the staff's sign-in. */
    private val officeLearn: LearnClient? = null,
    private val officeStore: OfficeStore = MemoryOfficeStore(),
    private val entries: EntryStore = MemoryEntryStore(),
    /** The principal's sign-in to staff attendance. */
    private val headAuth: Auth? = null,
    /** The phone has a screen lock, which opens staff attendance too. */
    canLock: () -> Boolean = { false },
    onHeadRules: (HeadRules) -> Unit = {},
    /** The address this phone is woken by, when it has one. */
    headPhone: () -> String? = { null },
) : ViewModel() {
    private val _screen = MutableStateFlow<Screen>(Screen.Starting)
    val screen: StateFlow<Screen> = _screen.asStateFlow()

    private val _brand = MutableStateFlow(brandStore.load() ?: Brand())

    /** The institute's name and logo: kept on the phone, refreshed when the office changes them. */
    val brand: StateFlow<Brand> = _brand.asStateFlow()

    private var students: List<Student> = emptyList()
    private var login: Login = entries.entry.login ?: Login()
    private var countdown: Job? = null
    private var checking: Job? = null
    private var syncing: Job? = null
    private var payOpenedAt = 0L
    /** A payment the app was opened for (myittc://payment?tran=...) before it was signed in. */
    private var returnedTran: String? = null
    private val _links = Channel<String>(Channel.BUFFERED)

    /** Pages to open in the browser (a Custom Tab): the payment page, a receipt's check page. */
    val links: Flow<String> = _links.receiveAsFlow()

    // The LMS: pages of the college's website (ui/Learn.kt).

    val learnSite: String get() = learn?.site.orEmpty()

    /** The LMS's pages of this student. */
    val academic: Academic? = learn?.let { Academic(viewModelScope, it, learnStore, ::homeId, { homeId()?.let { id -> askDoor(id) } }, { _screen.value = signInScreen() }, now) }

    /** The LMS's pages of the teacher who signed in on this phone. */
    val staff: Academic? = staffLearn?.let {
        Academic(viewModelScope, it, learnStore, { "teacher" }, null, ::teacherOut, now)
    }

    /** Who signed in as staff last: what they were writing waits when the time ran out. */
    private var officeWho = ""

    /** The office's pages: the panel's work, for staff. Nothing of it is kept on the phone. */
    val office: Academic? = officeLearn?.let {
        Academic(viewModelScope, it, MemoryLearnStore(), { "office" }, null, {
            officeStore.clear()
            entries.entry = entries.entry.copy(half = 0)
            val why = say("You were signed out after a long time without work. Please sign in again.")
            val other = other()
            // The next time it is asked for with this email.
            linkTo(if (other == null) null else _web.value ?: officeWho.ifEmpty { known(Name.Staff) })
            if (_screen.value == Screen.Office) _screen.value = if (other == null) Screen.OfficeEntry(email = officeWho, error = why) else Screen.OpenWebsite(email = _web.value.orEmpty(), from = other, error = why)
        }, now, OFFICE)
    }

    /** The principal's pages. */
    val head: HeadDesk? = headAuth?.let { HeadDesk(viewModelScope, api, it, canLock, now, onHeadRules, ::headOut, headPhone) }

    /** A session whose password is still the office's: good for choosing one's own, and nothing else. */
    private var headPending: Session? = null

    private val _web = MutableStateFlow(entries.entry.web)

    /** The website's part is open: the code was given, and its time has not run out. */
    private val webOpen: Boolean get() = officeLearn != null && officeStore.on && entries.entry.half == 0L

    private val _parts = MutableStateFlow<List<Part>>(emptyList())

    /** The parts of whoever is signed in: with more than one they go from one to the other. */
    val parts: StateFlow<List<Part>> = _parts.asStateFlow()

    private fun recount() {
        _parts.value = Part.entries.filter {
            when (it) {
                Part.Website -> webOpen || officeLearn != null && _web.value != null
                Part.Attendance -> headAuth?.signedIn == true
                Part.Teacher -> staffLearn != null && learnStore.teacher
            }
        }
    }

    /** Another part than the website's, which is open at once: the one used last before the others. */
    private fun other(): Part? = listOfNotNull(Part.Attendance.takeIf { headAuth?.signedIn == true }, Part.Teacher.takeIf { staffLearn != null && learnStore.teacher }).let { all -> all.firstOrNull { it.role == entries.entry.role } ?: all.firstOrNull() }

    /** What else the same email and password open: attendance, and the teacher's part. */
    private class Beside(val head: Deferred<HeadSignedIn?>, val teacher: Deferred<Boolean>)

    private var beside: Beside? = null

    /** The teacher's part is being asked for. */
    private var joining: Job? = null
    private var joinedAt = 0L

    private fun homeId(): String? = when (val s = _screen.value) {
        is Screen.Home -> s
        is Screen.Pay -> s.home
        is Screen.PayResult -> s.home
        is Screen.ReceiptList -> s.home
        is Screen.NewPassword -> s.back
        else -> null
    }?.student?.id

    /** The address that opens the website's own [page] of the LMS with this student's sign-in, or why it does not open. */
    suspend fun learnDoor(page: String): Pair<String?, String?> {
        val id = homeId() ?: return null to null
        return try {
            val door = askDoor(id) ?: return null to null
            if (door.start == null) null to say("The LMS is not open to you now.") else startAt(door.start, inTongue(page, Tongue.bangla)) to null
        } catch (_: SignedOut) {
            _screen.value = signInScreen()
            null to null
        } catch (e: ApiException) {
            null to e.message
        }
    }

    /** What is in front and who is signed in, as the website's report names them. */
    val seen: Flow<Pair<String?, String?>> = combine(_screen, academic?.open ?: flowOf(emptyList()), staff?.open ?: flowOf(emptyList())) { s, pages, staffPages ->
        pageOf(s, pages, staffPages) to if (s == Screen.Teacher) "teacher ${learnStore.owner}" else homeId()
    }.distinctUntilChanged()

    /** Whose pages these are, for the count of the app's use. */
    fun countWith(usage: Usage) {
        learn?.onPass = { usage.mine(homeId(), it) }
        staffLearn?.onPass = { usage.mine("teacher ${learnStore.owner}", it) }
    }

    private suspend fun askDoor(id: String): Door? {
        val door = auth.call { (learn ?: return@call null).enter(it, id) } ?: return null
        _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(learn = door.open) else it }
        learnStore.watch(door.open)
        keep()
        if (door.open) turnToNews()
        return door
    }

    private var learnAskedAt = 0L

    /** Whether the LMS is open, and what waits there: it is on the dashboard too. */
    private fun askLearn() {
        learnAskedAt = now()
        academic?.load(TODAY)
    }

    /** The dashboard, pulled down. */
    fun refreshHome() {
        loadFees()
        askLearn()
    }

    /** A page of the LMS a notification was pressed for, until it can be opened. */
    private var newsPage: String? = null

    /** A notification of the LMS was pressed: open its page, now or when the student is known. */
    fun openNews(page: String) {
        newsPage = page
        turnToNews()
    }

    private fun turnToNews() {
        val page = newsPage ?: return
        val s = _screen.value
        if (s is Screen.Home && s.learn) {
            academic?.begin(page.removePrefix("bn/"))
            _screen.update { if (it is Screen.Home) it.copy(page = Page.Learn, notice = null) else it }
        } else if (s == Screen.Teacher) {
            staff?.begin(page.removePrefix("bn/"))
        } else if (learnStore.teacher) {
            // Comes back here once it is open.
            go(Part.Teacher)
            return
        } else {
            return
        }
        newsPage = null
    }

    /** From the dashboard: a page of the LMS, or its first one. */
    fun openLearn(path: String?) {
        academic?.begin(path)
        _screen.update { if (it is Screen.Home) it.copy(page = Page.Learn, notice = null) else it }
    }

    /** The app's fees page, from the LMS. */
    fun showFees() {
        if (_screen.value is Screen.Home) showPage(Page.Fees)
    }

    /** The tabs of the sign-in screen. */
    val roles: List<Role> = listOfNotNull(Role.Student, Role.Teacher.takeIf { staffLearn != null }, Role.Staff.takeIf { officeLearn != null || headAuth != null })

    /** Whose form the app opens on: the last one who signed in here. */
    val homeRole: Role get() = entries.entry.role.let { if (it == Role.Principal) Role.Staff else it }.takeIf { it in roles } ?: Role.Student

    /** The other tabs as they were left, and when. Only in memory, and gone once anyone is in. */
    private val left = mutableMapOf<Role, Pair<Screen, Long>>()

    /** Another tab of the sign-in screen. Nothing is asked for it, and what was written in this one stays. */
    fun turnTo(role: Role) {
        val s = _screen.value
        val from = roleOf(s) ?: return
        if (role == from || role !in roles || busy(s)) return
        countdown?.cancel()
        left[from] = s to now()
        val (back, at) = left.remove(role) ?: (formOf(role) to now())
        _screen.value = if (back is Screen.Code) back.copy(resendIn = (back.resendIn - ((now() - at) / 1000).toInt()).coerceAtLeast(0)) else fit(back)
        if (back is Screen.Code) tick()
        warm()
    }

    private fun busy(s: Screen) = when (s) {
        is Screen.Password -> s.busy
        is Screen.Phone -> s.busy
        is Screen.Code -> s.busy
        is Screen.TeacherEntry -> s.busy
        is Screen.OfficeEntry -> s.busy
        else -> false
    }

    /** A tab's empty form, with the name of the one who signed in here last. */
    private fun formOf(role: Role): Screen = when (role) {
        Role.Student -> if (login.password) Screen.Password(roll = known(Name.Roll), otpToo = login.otp) else Screen.Phone(phone = known(Name.Phone))
        Role.Teacher -> Screen.TeacherEntry(who = known(Name.Teacher))
        // An app before this one kept the name of attendance apart.
        Role.Staff, Role.Principal -> Screen.OfficeEntry(email = known(Name.Staff).ifEmpty { known(Name.Principal) })
    }

    private fun known(name: Name) = entries.entry.names[name].orEmpty()

    /** Is the name in this form one the phone remembered? Then it can be forgotten ([notMe]). */
    fun remembered(s: Screen): Boolean = nameIn(s)?.let { (name, text) -> text.isNotEmpty() && (text == known(name) || name == Name.Staff && text == known(Name.Principal)) } ?: false

    private fun nameIn(s: Screen): Pair<Name, String>? = when (s) {
        is Screen.Password -> Name.Roll to s.roll
        is Screen.Phone -> Name.Phone to s.phone
        is Screen.TeacherEntry -> Name.Teacher to s.who
        is Screen.OfficeEntry -> Name.Staff to s.email
        else -> null
    }

    /** Somebody else is at the phone: it forgets the name. */
    fun notMe() {
        val s = _screen.value
        if (busy(s)) return
        val name = nameIn(s)?.first ?: return
        entries.entry = entries.entry.let { it.copy(names = if (name == Name.Staff) it.names - name - Name.Principal else it.names - name) }
        _screen.value = when (s) {
            is Screen.Password -> s.copy(roll = "", password = "", error = null)
            is Screen.Phone -> s.copy(phone = "", error = null)
            is Screen.TeacherEntry -> Screen.TeacherEntry()
            is Screen.OfficeEntry -> Screen.OfficeEntry()
            else -> s
        }
    }

    /** What the website's sign-in needs comes while the name is being written. */
    private fun warm() {
        val s = _screen.value
        val client = when {
            // Not in the middle of a sign-in: it would be lost.
            s is Screen.TeacherEntry && !s.first -> staffLearn
            s is Screen.OfficeEntry && !s.codeToo && !s.first || s is Screen.OpenWebsite && !s.codeOnly -> officeLearn
            else -> null
        } ?: return
        viewModelScope.launch { client.warm(if (s is Screen.TeacherEntry) Role.Teacher else Role.Staff) }
    }

    /** Someone is in: they are remembered, and nothing of who was in before stays. [website]: it is theirs, with the code or still without. */
    private fun entered(role: Role, name: Name, text: String, website: Boolean = false) {
        entries.entry = entries.entry.let { it.copy(role = role, names = it.names - Name.Principal + (name to text)) }
        left.clear()
        joining?.cancel()
        if (role != Role.Teacher && learnStore.teacher) dropTeacher()
        if (!website) dropOffice()
    }

    private fun dropOffice() {
        office?.forget()
        officeWho = ""
        officeStore.clear()
        entries.entry = entries.entry.copy(half = 0)
    }

    private fun dropTeacher() {
        staff?.forget()
        learnStore.leave()
    }

    fun onTeacher(change: (Screen.TeacherEntry) -> Screen.TeacherEntry) = _screen.update { if (it is Screen.TeacherEntry && !it.busy) change(it).copy(error = null) else it }

    fun onOffice(change: (Screen.OfficeEntry) -> Screen.OfficeEntry) = _screen.update { if (it is Screen.OfficeEntry && !it.busy) change(it).copy(error = null) else it }

    /**
     * Signs staff in. An email is the website's first. With attendance or the teacher's part beside it they are in at
     * once, and the code is asked when they open the website; else now. A mobile number, or an email the website does
     * not know, opens staff attendance.
     */
    fun officeLogin() {
        val s = _screen.value as? Screen.OfficeEntry ?: return
        if (s.busy) return
        val who = s.email.trim()
        val code = latinDigits(s.code).filter(Char::isDigit)
        val wrong = when {
            s.first -> newPasswordProblem(s.new, s.again, null, s.password)
            s.codeToo && code.length != 6 -> say("Enter the 6-digit code.")
            !s.codeToo && (who.isEmpty() || s.password.isEmpty()) -> say("Write your email or mobile number, and the password.")
            else -> null
        }
        if (wrong != null) return _screen.update { if (it == s) s.copy(error = wrong) else it }
        val busy = s.copy(busy = true, error = null)
        _screen.value = busy
        viewModelScope.launch {
            try {
                val pending = headPending
                when {
                    s.first && pending != null -> api.headPassword(pending.accessToken, s.password, s.new).let { if (_screen.value == busy) attendanceIn(it, s, who) }
                    s.codeToo -> {
                        officeLearn?.staffCode(code)
                        if (_screen.value == busy) websiteIn(who)
                    }
                    else -> enter(s, busy, who)
                }
            } catch (e: ApiException) {
                // The first sign-in, or the time for the code, ran out meanwhile.
                val back = e.code == "unauthorized"
                _screen.update {
                    if (it != busy) it
                    else if (s.first) s.copy(first = !back, password = if (back) "" else s.password, new = if (back) "" else s.new, again = if (back) "" else s.again, error = e.message)
                    else s.copy(codeToo = s.codeToo && !back, code = "", error = e.message)
                }
            }
        }
    }

    private suspend fun enter(s: Screen.OfficeEntry, busy: Screen, who: String) {
        dropBeside()
        var no: ApiException? = null
        if (officeLearn != null && ('@' in who || headAuth == null)) {
            try {
                officeLearn.staff(who, s.password)
                if (_screen.value != busy) return
                // Before the new sign-in: this takes the website's cookies away, and would take that one's too.
                if (learnStore.teacher) dropTeacher()
                val also = Beside(
                    viewModelScope.async { if (headAuth == null) null else try { api.headLogin(who, s.password) } catch (_: ApiException) { null } },
                    viewModelScope.async { try { staffLearn?.login(who, s.password, Tongue.bangla) == false } catch (_: ApiException) { false } },
                )
                beside = also
                val came = withTimeoutOrNull(BESIDE) { also.head.await()?.takeIf { !it.mustChange } }
                // Who was in the teacher's part last goes there again.
                val teaches = if (came != null && entries.entry.role != Role.Teacher) also.teacher.isCompleted && also.teacher.await() else withTimeoutOrNull(BESIDE) { also.teacher.await() } == true
                if (_screen.value != busy) return
                if (came != null || teaches) return insideWith(who, came, teaches, also)
                // The password has done its work.
                _screen.value = s.copy(password = "", codeToo = true, code = "", error = null)
                return
            } catch (e: ApiException) {
                no = e
            }
        }
        if (headAuth == null) throw no ?: ApiException("failed")
        val signed = try {
            api.headLogin(who, s.password)
        } catch (e: ApiException) {
            // Nobody's in either: what the website said, unless attendance knows them and is locked.
            throw if (no == null || e.code == "account_locked") e else no
        }
        if (_screen.value == busy) attendanceIn(signed, s, who)
    }

    /** In, without the website's code: it is asked when they open that. */
    private fun insideWith(who: String, came: HeadSignedIn?, teaches: Boolean, also: Beside) {
        val last = entries.entry.role
        beside = null
        headPending = null
        if (came != null) headAuth?.start(came.session)
        entered(if (came != null) Role.Principal else Role.Teacher, Name.Staff, who, website = true)
        if (!who.equals(officeWho, ignoreCase = true)) office?.forget()
        officeWho = who
        entries.entry = entries.entry.copy(mine = came?.kind == "staff", half = now() + HALF)
        officeStore.keep()
        linkTo(who)
        if (came != null) head?.begin(true, entries.entry.mine)
        if (teaches) teacherIn()
        if (came == null || teaches && last == Role.Teacher) go(Part.Teacher, true) else go(Part.Attendance, true)
        // What took longer comes behind the page.
        joining = viewModelScope.launch {
            if (came == null) also.head.await()?.let { late ->
                if (late.mustChange) return@let logOut(late)
                headAuth?.start(late.session)
                entries.entry = entries.entry.copy(mine = late.kind == "staff")
                head?.begin(true, entries.entry.mine)
                recount()
            }
            if (!teaches) if (also.teacher.await()) teacherIn() else join()
        }
    }

    private fun attendanceIn(signed: HeadSignedIn, s: Screen.OfficeEntry, who: String) {
        if (signed.mustChange) {
            headPending = signed.session
            _screen.value = s.copy(first = true, new = "", again = "", error = null)
            return
        }
        headPending = null
        headAuth?.start(signed.session)
        entered(Role.Principal, Name.Staff, who)
        entries.entry = entries.entry.copy(mine = signed.kind == "staff")
        linkTo(signed.web)
        head?.begin(true, entries.entry.mine)
        _screen.value = Screen.Head
        askTeacher()
    }

    private suspend fun websiteIn(who: String) {
        if (!who.equals(officeWho, ignoreCase = true)) office?.forget()
        officeWho = who
        entries.entry = entries.entry.copy(half = 0)
        officeStore.keep()
        val also = beside
        val signed = withTimeoutOrNull(6000) { also?.head?.await() }?.takeIf { !it.mustChange }
        val teaches = also?.teacher?.let { it.isCompleted && it.await() } == true
        if (signed == null) dropBeside() else headAuth?.start(signed.session)
        beside = null
        entered(Role.Staff, Name.Staff, who, website = true)
        entries.entry = entries.entry.copy(mine = signed?.kind == "staff")
        linkTo(who)
        if (signed != null) head?.begin(true, entries.entry.mine)
        if (teaches) teacherIn() else askTeacher()
        showOffice()
    }

    /** A sign-in to attendance that came, but the code did not: it is ended. */
    private fun dropBeside() {
        val one = beside?.head ?: return
        beside = null
        viewModelScope.launch {
            one.await()?.let { logOut(it) }
        }
    }

    private suspend fun logOut(one: HeadSignedIn) {
        try {
            api.logout(one.session.accessToken)
        } catch (_: ApiException) {
        }
    }

    // The teacher's part of staff who teach too.

    /** It is open on this phone: [who], the name they sign in with, tells whose unsent points wait here. */
    private fun teacherIn(who: String = known(Name.Staff)) {
        staff?.forget()
        if (!learnStore.owner.equals(who, ignoreCase = true)) learnStore.sweep()
        learnStore.owner = who
        learnStore.teacher = true
        learnStore.watch(true)
        joinedAt = now()
        recount()
        turnToNews()
    }

    /** Asks behind the page whether the office joined a teacher to this sign-in. */
    private fun askTeacher() {
        if (staffLearn == null || learnStore.teacher) return
        joining?.cancel()
        joining = viewModelScope.launch { join() }
    }

    private suspend fun join(): Boolean {
        val client = staffLearn ?: return false
        val door = doorOf { if (headAuth?.signedIn == true) headAuth.call { client.teacher(it) } else null } ?: doorOf { if (webOpen) officeLearn?.teacherOfStaff() else null } ?: return false
        try {
            client.start(door.start.orEmpty())
        } catch (_: ApiException) {
            return false
        }
        teacherIn()
        return true
    }

    private suspend fun doorOf(ask: suspend () -> Door?): Door? = try {
        ask()?.takeIf { it.open && it.start != null }
    } catch (_: SignedOut) {
        null
    } catch (_: ApiException) {
        null
    }

    /** The website does not know the teacher any more. Joined to another part of theirs, they come in again by it; if not, that part is what stays. */
    private fun teacherOut() {
        if (!learnStore.teacher) return
        val seen = _screen.value == Screen.Teacher
        if (headAuth?.signedIn != true && !webOpen) {
            val why = say("Please sign in again.")
            if (seen) _screen.value = _web.value?.let { Screen.OfficeEntry(email = it, error = why) } ?: Screen.TeacherEntry(learnStore.owner, error = why)
            return
        }
        joining?.cancel()
        joining = viewModelScope.launch {
            // Once: a sign-in that ends at once will end again.
            if (now() - joinedAt > 60_000 && join()) {
                if (_screen.value == Screen.Teacher) staff?.begin()
                return@launch
            }
            dropTeacher()
            recount()
            if (_screen.value == Screen.Teacher) open()
        }
    }

    private fun linkTo(email: String?) {
        entries.entry = entries.entry.copy(web = email)
        _web.value = email
        recount()
    }

    /** What the server says now: the principal links the two, or takes it back, at any time. */
    fun linked(email: String?) {
        if (officeLearn == null || headAuth?.signedIn != true || email == null && webOpen) return
        if (email != _web.value) linkTo(email)
    }

    private fun showOffice() {
        _screen.value = Screen.Office
        office?.begin()
    }

    /** Goes to another part of theirs; false: not now. The website asks for its code first. */
    fun go(part: Part): Boolean = go(part, false)

    private fun go(part: Part, entering: Boolean): Boolean {
        val s = _screen.value
        if (!entering && !(s == Screen.Head || s == Screen.Office || s == Screen.Teacher || s is Screen.OpenWebsite && !s.busy)) return false
        recount()
        if (part !in _parts.value) return false
        if (part == Part.Website && !webOpen) {
            if (s is Screen.OpenWebsite) return true
            _screen.value = Screen.OpenWebsite(email = _web.value.orEmpty(), codeOnly = entries.entry.half > now(), from = if (s == Screen.Teacher) Part.Teacher else Part.Attendance)
            warm()
            return true
        }
        entries.entry = entries.entry.copy(role = part.role)
        when (part) {
            Part.Website -> if (s != Screen.Office) showOffice()
            Part.Attendance -> _screen.value = Screen.Head
            Part.Teacher -> if (s != Screen.Teacher) showTeacher()
        }
        return true
    }

    /** Away from the website's code, to where they were. */
    fun notWebsite() {
        val s = _screen.value as? Screen.OpenWebsite ?: return
        if (!go(s.from)) other()?.let(::go)
    }

    /** The part used last, of those that open without asking; false: none does. */
    private fun open(): Boolean {
        recount()
        val last = entries.entry.role
        val part = if (webOpen && (last == Role.Staff || other() == null)) Part.Website else other() ?: return false
        return go(part, true)
    }

    fun onWebsite(change: (Screen.OpenWebsite) -> Screen.OpenWebsite) = _screen.update { if (it is Screen.OpenWebsite && !it.busy) change(it).copy(error = null) else it }

    /** Opens the website's part beside the attendance: the password and the code in one go. */
    fun openWebsite() {
        val s = _screen.value as? Screen.OpenWebsite ?: return
        val client = officeLearn ?: return
        if (s.busy) return
        val email = s.email.trim()
        val code = latinDigits(s.code).filter(Char::isDigit)
        val wrong = if (!s.codeOnly && (email.isEmpty() || s.password.isEmpty())) say("Write your email and password.") else if (code.length != 6) say("Enter the 6-digit code.") else null
        if (wrong != null) return _screen.update { if (it == s) s.copy(error = wrong) else it }
        val busy = s.copy(busy = true, error = null)
        _screen.value = busy
        viewModelScope.launch {
            try {
                if (!s.codeOnly) client.staff(email, s.password)
                client.staffCode(code)
                if (_screen.value != busy) return@launch
                entries.entry = entries.entry.copy(half = 0)
                if (!email.equals(officeWho, ignoreCase = true)) office?.forget()
                officeWho = email
                officeStore.keep()
                linkTo(email)
                entries.entry = entries.entry.copy(role = Role.Staff)
                showOffice()
                askTeacher()
            } catch (e: ApiException) {
                // The time for the code ran out: the password again, too.
                val over = s.codeOnly && e.code == "unauthorized"
                if (over) {
                    officeStore.clear()
                    entries.entry = entries.entry.copy(half = 0)
                }
                _screen.update { if (it == busy) s.copy(code = "", codeOnly = s.codeOnly && !over, error = e.message) else it }
            }
        }
    }

    /** Attendance's sign-in is over: the server says so. Their other parts, where they are open, stay. */
    internal fun headOut(why: String) {
        val seen = _screen.value == Screen.Head || _screen.value is Screen.OpenWebsite
        head?.forget()
        endHead()
        recount()
        if (!seen || open()) return
        linkTo(null)
        dropOffice()
        _screen.value = Screen.OfficeEntry(email = known(Name.Staff).ifEmpty { known(Name.Principal) }, error = why)
    }

    /** The phone forgets attendance's sign-in at once, before the server is told. */
    private fun endHead() {
        val was = headAuth?.forget() ?: return
        viewModelScope.launch { api.logout(was.accessToken) }
    }

    /** Signs out of every part that is open. */
    fun leaveAll() {
        if (_screen.value != Screen.Office && _screen.value != Screen.Head && _screen.value != Screen.Teacher) return
        joining?.cancel()
        val several = _parts.value.size > 1
        val (office, teacher) = webOpen to learnStore.teacher
        _screen.value = Screen.Starting
        head?.forget()
        linkTo(null)
        // They signed in with one name for all.
        if (several && entries.entry.role == Role.Teacher && known(Name.Staff).isNotEmpty()) entries.entry = entries.entry.copy(role = Role.Staff)
        endHead()
        if (!office && !teacher) {
            dropOffice()
            return start()
        }
        viewModelScope.launch {
            // The website forgets the sign-ins too. Without internet only the phone does.
            coroutineScope {
                if (office) launch { officeLearn?.let { end(it, "staff/logout", "$OFFICE/door") } }
                if (teacher) launch { staffLearn?.let { end(it, "learn/logout", TODAY) } }
            }
            dropOffice()
            if (teacher) {
                staff?.forget()
                learnStore.clear()
            }
            recount()
            start()
        }
    }

    private suspend fun end(client: LearnClient, out: String, page: String) = withTimeoutOrNull(4000) {
        try {
            client.send("POST", out, client.page(page).frame.csrf.orEmpty(), JsonObject(emptyMap()))
        } catch (_: ApiException) {
        }
    }

    /** Signs the teacher in, or takes the password of their own the first time. */
    fun teacherLogin() {
        val s = _screen.value as? Screen.TeacherEntry ?: return
        if (s.busy) return
        // One way of writing a number: whose points wait on the phone is known by it.
        val who = latinDigits(s.who).trim().let { typed -> typed.filter(Char::isDigit).removePrefix("88").takeIf { it.length == 11 && typed.none(Char::isLetter) } ?: typed }
        val wrong = when {
            s.first && s.new.length < 8 -> say("The new password needs at least 8 characters.")
            s.first && s.new == s.password -> say("Choose a password other than the office's.")
            s.first && s.new != s.again -> say("The two passwords are not the same.")
            !s.first && (who.isEmpty() || s.password.isEmpty()) -> say("Write your mobile number and password.")
            else -> null
        }
        if (wrong != null) return _screen.update { if (it == s) s.copy(error = wrong) else it }
        val busy = s.copy(busy = true, error = null)
        _screen.value = busy
        viewModelScope.launch {
            try {
                val client = staffLearn ?: return@launch
                if (s.first) {
                    client.password(s.password, s.new, Tongue.bangla)
                } else if (client.login(who, s.password, Tongue.bangla)) {
                    _screen.update { if (it == busy) s.copy(first = true, error = null) else it }
                    return@launch
                }
                if (_screen.value != busy) return@launch
                entered(Role.Teacher, Name.Teacher, who)
                linkTo(null)
                teacherIn(who)
                showTeacher()
            } catch (e: ApiException) {
                // The first sign-in ran out while the new password was typed.
                val back = s.first && e.code == "unauthorized"
                _screen.update { if (it == busy) s.copy(first = s.first && !back, new = if (back) "" else s.new, again = if (back) "" else s.again, error = if (back) say("Please sign in again.") else e.message) else it }
            }
        }
    }

    private fun showTeacher() {
        _screen.value = Screen.Teacher
        staff?.begin()
        turnToNews()
    }

    /**
     * Signed in with a copy on the phone: show it at once and ask the server behind it. Signed out:
     * the same with the sign-in screen, as it was last time. Else ask the server first.
     */
    fun start() {
        syncing?.cancel()
        if (headAuth?.signedIn == true || !auth.signedIn && (webOpen || learnStore.teacher && staffLearn != null)) {
            if (headAuth?.signedIn == true) head?.begin(false, entries.entry.mine)
            open()
            askTeacher()
            viewModelScope.launch { askVersion() }
            return
        }
        recount()
        val kept = if (auth.signedIn) offline.load() else null
        if (kept != null && kept.students.isNotEmpty()) {
            login = kept.login
            // The kept copy now; one request brings the rest (sync).
            showStudents(kept.students, load = false)
            sync()
            if (_screen.value is Screen.Home) askLearn()
            return
        }
        if (!auth.signedIn && entries.entry.login != null) {
            showEntry()
            viewModelScope.launch { askConfig() }
            return
        }
        _screen.value = Screen.Starting
        viewModelScope.launch {
            val problem = askConfig()
            if (_screen.value != Screen.Starting) return@launch
            if (!auth.signedIn) {
                // The very first time, without internet: most sign in with a password.
                if (problem != null) login = Login(password = true, otp = false)
                showEntry(problem?.message)
                return@launch
            }
            if (problem != null) {
                _screen.value = Screen.Problem(problem.message)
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

    /** The sign-in screen, at the tab of the last one who signed in here. */
    private fun showEntry(error: String? = null) {
        signedOut()
        _screen.value = when (val form = formOf(homeRole)) {
            is Screen.Password -> form.copy(error = error)
            is Screen.Phone -> form.copy(error = error)
            else -> form
        }
        warm()
    }

    /** Teachers, staff and the principal open at once and use the website only; is this app still good for them? Without an answer it goes on. */
    private suspend fun askVersion() {
        val config = try {
            api.config()
        } catch (_: ApiException) {
            return
        }
        if (versionCode < config.minVersion && (_screen.value == Screen.Teacher || _screen.value == Screen.Office || _screen.value == Screen.Head)) _screen.value = Screen.UpdateNeeded
    }

    /** Asks how one signs in now, and whether this app is still good. Null: it answered. */
    private suspend fun askConfig(): ApiException? {
        val config = try {
            api.config()
        } catch (e: ApiException) {
            return e
        }
        if (versionCode < config.minVersion && (_screen.value == Screen.Starting || roleOf(_screen.value) != null)) {
            _screen.value = Screen.UpdateNeeded
            return null
        }
        learnWays(config.login)
        _screen.update { if (busy(it)) it else fit(it) }
        refreshBrand(config.institution)
        return null
    }

    private fun learnWays(ways: Login) {
        login = ways
        entries.entry = entries.entry.copy(login = ways)
    }

    /** The student's form in the ways that are open now. */
    private fun fit(s: Screen): Screen = when (s) {
        is Screen.Password -> if (login.password) s.copy(otpToo = login.otp) else formOf(Role.Student)
        is Screen.Phone -> if (login.otp || !login.password) s.copy(passwordToo = login.password) else formOf(Role.Student)
        else -> s
    }

    /** Behind the kept copy: everything the dashboard needs, in one request. */
    private fun sync() {
        val asked = (_screen.value as? Screen.Home)?.student?.id
        syncing = viewModelScope.launch {
            try {
                show(auth.call { api.home(it, asked) })
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                when (e.code) {
                    "password_change_required", "not_registered" -> signOut()
                    // A server from before /v1/home: ask for each part.
                    "not_found" -> syncEachPart()
                    // No network...: the kept copy stays, and says why.
                    else -> _screen.update {
                        if (it is Screen.Home && (it.stale || it.fees == null)) it.copy(loading = false, error = e.message) else it
                    }
                }
            }
        }
    }

    private suspend fun show(answer: HomeData) {
        if (versionCode < answer.config.minVersion) {
            _screen.value = Screen.UpdateNeeded
            return
        }
        learnWays(answer.config.login)
        refreshBrand(answer.config.institution)
        students = answer.students
        val s = _screen.value
        if (s is Screen.Pick) showStudents(answer.students)
        if (s !is Screen.Home) return
        val same = answer.students.firstOrNull { it.id == s.student.id }
        if (same == null) {
            offline.save(null)
            showStudents(answer.students)
            return
        }
        val fees = answer.fees
        if (answer.studentId != same.id || fees == null) {
            loadFees()
            return
        }
        _screen.update {
            if (it is Screen.Home && it.student.id == same.id) {
                it.copy(
                    student = same,
                    canChangePassword = login.password,
                    fees = fees,
                    loading = false,
                    error = null,
                    stale = false,
                    feesAt = now(),
                    profile = answer.profile ?: it.profile,
                    card = answer.card ?: it.card,
                    helplines = answer.helplines ?: it.helplines,
                    exams = answer.exams ?: it.exams,
                )
            } else {
                it
            }
        }
        keep()
        val profile = answer.profile ?: return
        val photo = photoFor(same.id, profile.photo)
        _screen.update { if (it is Screen.Home && it.student.id == same.id) it.copy(photo = photo) else it }
        keep()
    }

    /** [sync] against a server without /v1/home. */
    private suspend fun syncEachPart() {
        (_screen.value as? Screen.Home)?.let {
            loadFees()
            prefetch(it.student.id)
        }
        try {
            val config = api.config()
            if (versionCode < config.minVersion) {
                _screen.value = Screen.UpdateNeeded
                return
            }
            learnWays(config.login)
            refreshBrand(config.institution)
            val list = auth.call { api.me(it) }.students
            students = list
            when (val s = _screen.value) {
                is Screen.Pick -> showStudents(list)
                is Screen.Home -> {
                    val same = list.firstOrNull { it.id == s.student.id }
                    if (same == null) {
                        offline.save(null)
                        showStudents(list)
                    } else {
                        _screen.update { if (it is Screen.Home && it.student.id == same.id) it.copy(student = same, canChangePassword = login.password) else it }
                        keep()
                    }
                }
                else -> Unit
            }
        } catch (_: SignedOut) {
            _screen.value = signInScreen()
        } catch (e: ApiException) {
            if (e.code == "password_change_required" || e.code == "not_registered") signOut()
        }
    }

    /** Keeps what the signed-in student's screens show, for the next start. */
    private fun keep() {
        val home = _screen.value as? Screen.Home ?: return
        if (!auth.signedIn || students.isEmpty()) return
        offline.save(
            Snapshot(
                students = students,
                login = login,
                studentId = home.student.id,
                fees = home.fees,
                feesAt = home.feesAt,
                profile = home.profile,
                card = home.card,
                helplines = home.helplines,
                exams = home.exams,
                learn = home.learn,
                photoTag = home.photo?.tag,
                photo = home.photo?.let { Base64.getEncoder().encodeToString(it.bytes) },
            ),
        )
    }

    /**
     * The names come with the config; the logo and the rest only when the logo's hash changed (or
     * nothing is kept yet). A failure keeps what the phone has, and is tried again a little later.
     */
    private var branding: Job? = null

    private fun refreshBrand(i: Institution) {
        val kept = _brand.value
        val named = kept.copy(profile = kept.profile.copy(nameBn = i.nameBn ?: kept.profile.nameBn, nameEn = i.nameEn))
        if (named != kept) {
            _brand.value = named
            brandStore.save(named)
        }
        if (kept.complete && kept.profileHash == i.profileHash) return
        branding?.cancel()
        branding = viewModelScope.launch {
            for (wait in listOf(0L, 5_000L, 30_000L, 120_000L)) {
                delay(wait)
                val profile = runCatching { api.institution() }.getOrNull() ?: continue
                val fresh = Brand(profile, i.profileHash, complete = true)
                _brand.value = fresh
                brandStore.save(fresh)
                break
            }
        }
    }

    /** The receipt of a finished online payment, to save it (from the result screen). */
    suspend fun receiptOf(studentId: String, receiptNo: String): Receipt? = try {
        auth.call { api.receipts(it, studentId) }.receipts.firstOrNull { it.receiptNo == receiptNo }
    } catch (_: Exception) {
        null
    }

    /** The student's sign-in, after they were signed out. */
    private fun signInScreen(): Screen {
        signedOut()
        return formOf(Role.Student)
    }

    /** Signed out, however it happened: nothing of the student stays on the phone but how they sign in. */
    private fun signedOut() {
        syncing?.cancel()
        academic?.forget()
        if (offline.load() != null) learnStore.leave()
        offline.save(null)
    }

    /** The office closed this way in while the screen was open: read the ways in again. */
    private fun wayClosed(e: ApiException): Boolean {
        if (e.code != "otp_login_off" && e.code != "password_login_off") return false
        countdown?.cancel()
        viewModelScope.launch {
            runCatching { api.config().login }.onSuccess(::learnWays)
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
        if (login.password) _screen.value = formOf(Role.Student)
    }

    fun useCode() {
        if (login.otp) _screen.value = Screen.Phone(phone = known(Name.Phone), passwordToo = login.password)
    }

    fun onRollChange(value: String) = _screen.update { if (it is Screen.Password) it.copy(roll = value.take(40), error = null) else it }

    fun onPasswordChange(value: String) = _screen.update { if (it is Screen.Password) it.copy(password = value.take(100), error = null) else it }

    fun passwordLogin() {
        val s = _screen.value as? Screen.Password ?: return
        if (s.busy) return
        val roll = readRoll(s.roll)
        if (roll == null || s.password.isEmpty()) {
            _screen.value = s.copy(error = say("Enter your roll number and password."))
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val signed = api.passwordLogin(roll, s.password)
                auth.start(signed.session)
                entered(Role.Student, Name.Roll, roll)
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

    /** On a phone with no lock, the app's own password opens the amounts. Null: it is right; else why not. */
    suspend fun checkPassword(roll: String, password: String): String? = try {
        // The session this makes is not needed: it ends at once.
        api.logout(api.passwordLogin(roll, password).session.accessToken)
        null
    } catch (e: ApiException) {
        e.message ?: say("It could not be checked. Please try again.")
    }

    /** From the menu: change one's password (only for a password sign-in; the API says if not). */
    fun changePasswordFromMenu() {
        val home = _screen.value as? Screen.Home ?: return
        _screen.value = Screen.NewPassword(roll = home.student.studentCode, current = "", back = home.copy(notice = null))
    }

    fun cancelPasswordChange() {
        val s = _screen.value as? Screen.NewPassword ?: return
        if (s.busy) return
        if (s.back == null) {
            signOut()
            return
        }
        _screen.value = s.back
        if (s.back.stale) loadFees()
    }

    fun onCurrentPasswordChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(current = value.take(100), error = null) else it }

    fun onNewPasswordChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(new = value.take(100), error = null) else it }

    fun onAgainChange(value: String) = _screen.update { if (it is Screen.NewPassword) it.copy(again = value.take(100), error = null) else it }

    fun changePassword() {
        val s = _screen.value as? Screen.NewPassword ?: return
        if (s.busy) return
        val problem = if (s.back != null && s.current.isEmpty()) {
            say("Enter your current password.")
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
                    _screen.value = back.copy(student = same, notice = say("Your password was changed."))
                    loadFees()
                } else {
                    showStudents(done.students)
                }
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                val message = if (e.code == "not_found") say("You signed in with an SMS code: there is no password to change.") else e.message
                _screen.update { if (it is Screen.NewPassword) it.copy(busy = false, error = message) else it }
            }
        }
    }

    fun onPhoneChange(value: String) = _screen.update { if (it is Screen.Phone) it.copy(phone = value.take(20), error = null) else it }

    fun requestCode() {
        val s = _screen.value as? Screen.Phone ?: return
        val phone = normalizePhone(s.phone)
        if (phone == null) {
            _screen.value = s.copy(error = say("Enter a Bangladeshi mobile number, like 01XXXXXXXXX."))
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
            _screen.value = s.copy(error = say("Enter the 6-digit code from the SMS."))
            return
        }
        _screen.value = s.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                val signed = api.verifyCode(s.phone, code)
                auth.start(signed.session)
                entered(Role.Student, Name.Phone, s.phone)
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

    /** [load] false: the caller asks the server for the dashboard itself. */
    private fun showStudents(list: List<Student>, load: Boolean = true) {
        students = list
        when {
            list.isEmpty() -> signOut()
            list.size == 1 -> open(list[0], load)
            else -> _screen.value = Screen.Pick(list)
        }
    }

    fun open(student: Student, load: Boolean = true) {
        val home = homeOf(student)
        academic?.forget()
        _screen.value = home
        turnToNews()
        if (load) {
            loadFees()
            prefetch(student.id)
        }
        returnedTran?.let { tran ->
            returnedTran = null
            _screen.value = Screen.PayResult(home, tran, Phase.Checking)
            checkPayment()
        }
    }

    /** The dashboard, filled from the kept copy when it is this student's. */
    private fun homeOf(student: Student): Screen.Home {
        val empty = Screen.Home(student = student, canChangePassword = login.password)
        val kept = offline.load()?.takeIf { it.studentId == student.id } ?: return empty
        val photo = kept.photoTag?.let { tag ->
            kept.photo?.let { runCatching { Photo(tag, Base64.getDecoder().decode(it)) }.getOrNull() }
        }
        return empty.copy(
            // The days left are counted from today, not from the day the copy was made.
            fees = kept.fees?.copy(today = LocalDate.now(ZoneId.of("Asia/Dhaka")).toString()),
            feesAt = kept.feesAt,
            stale = kept.fees != null,
            profile = kept.profile,
            card = kept.card,
            helplines = kept.helplines,
            exams = kept.exams,
            learn = kept.learn,
            photo = photo,
        )
    }

    private fun loadHelplines(id: String) {
        viewModelScope.launch {
            try {
                val list = auth.call { api.helplines(it) }
                _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(helplines = list) else it }
                keep()
            } catch (_: SignedOut) {
                // The fees call shows the sign-in screen.
            } catch (_: ApiException) {
                // No button until the numbers can be read.
            }
        }
    }

    /** The profile, card and photo, quietly: so the ID card opens at once, also without a network. */
    private fun prefetch(id: String) {
        askLearn()
        loadHelplines(id)
        viewModelScope.launch {
            try {
                val (profile, card) = coroutineScope {
                    val p = async { auth.call { api.profile(it, id) } }
                    val c = async { auth.call { api.idCard(it, id) } }
                    p.await() to c.await()
                }
                val photo = photoFor(id, profile.photo)
                _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(profile = profile, card = card, photo = photo) else it }
                keep()
            } catch (_: SignedOut) {
                // The fees call, running beside this one, shows the sign-in screen.
            } catch (_: ApiException) {
                // Only a head start: the page asks again when it opens.
            }
        }
    }

    /** The photo for [tag]: the one already held when the picture did not change. */
    private suspend fun photoFor(id: String, tag: String?): Photo? {
        if (tag == null) return null
        val kept = (_screen.value as? Screen.Home)?.photo
        if (kept != null && kept.tag == tag) return kept
        // The photo is a nicety: without it the card shows the initials.
        return try {
            auth.call { api.photo(it, id) }?.let { Photo(tag, it) }
        } catch (_: ApiException) {
            null
        }
    }

    fun showPage(page: Page) {
        // Pressed again in the menu: the LMS's first page.
        if (page == Page.Learn && (_screen.value as? Screen.Home)?.page == page) return academic?.begin() ?: Unit
        _screen.update { if (it is Screen.Home) it.copy(page = page, notice = null, pageError = null) else it }
        if (page == Page.Dashboard) askLearn()
        if (page == Page.Learn && (_screen.value as? Screen.Home)?.learn == true) academic?.again()
        if (page == Page.Profile || page == Page.IdCard || page == Page.Statement || page == Page.ExamCard) loadPage()
    }

    /** From the dashboard: what is left for the admit card of an exam. */
    fun openExam(id: String) {
        _screen.update { if (it is Screen.Home) it.copy(examId = id, examCard = it.examCard.takeIf { _ -> it.examId == id }) else it }
        showPage(Page.Exam)
        val s = _screen.value as? Screen.Home ?: return
        viewModelScope.launch { loadExams(s.student.id) }
    }

    /** The exams as they stand now, quietly: what was shown stays when they cannot be read. */
    private suspend fun loadExams(id: String) {
        try {
            val list = auth.call { api.exams(it, id) }
            _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(exams = list) else it }
            keep()
        } catch (_: SignedOut) {
            _screen.value = signInScreen()
        } catch (_: ApiException) {
            // A server from before the exams, or no network.
        }
    }

    fun noticeShown() = _screen.update { if (it is Screen.Home) it.copy(notice = null) else it }

    /**
     * The open page's data: the profile always (the card and the statement PDF show it too), with
     * the photo when it changed, and the card or the statement for their pages.
     */
    fun loadPage() {
        val s = _screen.value as? Screen.Home ?: return
        val page = s.page
        // The exam's page shows the fees' news too: all of it is asked again.
        if (page == Page.Exam) return loadFees()
        if (page != Page.Profile && page != Page.IdCard && page != Page.Statement && page != Page.ExamCard) return
        val exam = s.examId
        if (page == Page.ExamCard && exam == null) return
        val id = s.student.id
        // What went wrong before stays written until the answer: the page does not jump.
        _screen.value = s.copy(pageLoading = true)
        viewModelScope.launch {
            try {
                val admit = if (page == Page.ExamCard && exam != null) {
                    try {
                        auth.call { api.examCard(it, id, exam) }
                    } catch (e: ApiException) {
                        if (e.code != "not_found") throw e
                        // It shut again: the exam's page says what is left.
                        _screen.update { if (it is Screen.Home && it.student.id == id && it.page == Page.ExamCard) it.copy(page = Page.Exam, examCard = null, pageLoading = false) else it }
                        loadExams(id)
                        return@launch
                    }
                } else {
                    null
                }
                val (profile, card, statement) = coroutineScope {
                    val p = async { auth.call { api.profile(it, id) } }
                    val c = if (page == Page.IdCard) async { auth.call { api.idCard(it, id) } } else null
                    val st = if (page == Page.Statement) async { auth.call { api.statement(it, id) } } else null
                    Triple(p.await(), c?.await(), st?.await())
                }
                val photo = photoFor(id, profile.photo)
                _screen.update {
                    if (it is Screen.Home && it.student.id == id) {
                        it.copy(
                            profile = profile,
                            photo = photo,
                            card = card ?: it.card,
                            statement = statement ?: it.statement,
                            examCard = if (admit != null && it.examId == exam) admit else it.examCard,
                            pageLoading = false,
                            pageError = null,
                        )
                    } else {
                        it
                    }
                }
                keep()
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                if (e.code == "not_found") {
                    offline.save(null)
                    start()
                    return@launch
                }
                _screen.update { if (it is Screen.Home && it.student.id == id) it.copy(pageLoading = false, pageError = e.message) else it }
            }
        }
    }

    fun loadFees() {
        val s = _screen.value as? Screen.Home ?: return
        _screen.value = s.copy(loading = true)
        viewModelScope.launch {
            try {
                val fees = auth.call { api.fees(it, s.student.id) }
                _screen.update { if (it is Screen.Home && it.student.id == s.student.id) it.copy(fees = fees, loading = false, error = null, stale = false, feesAt = now()) else it }
                keep()
                // After the fees: asking for them settles a payment made just now.
                loadExams(s.student.id)
            } catch (_: SignedOut) {
                _screen.value = signInScreen()
            } catch (e: ApiException) {
                if (e.code == "not_found") {
                    // No longer theirs (e.g. archived): start again.
                    offline.save(null)
                    start()
                    return@launch
                }
                _screen.update { if (it is Screen.Home) it.copy(loading = false, error = e.message) else it }
            }
        }
    }

    // Paying online.

    fun openPay(open: Boolean = false) {
        val home = _screen.value as? Screen.Home ?: return
        val fees = home.fees ?: return
        // Never pay against the kept copy.
        if (home.stale) return
        if (payOptions(fees).isEmpty()) return
        _screen.value = Screen.Pay(home = home.copy(notice = null), fees = fees, open = open)
    }

    /** What is left for an exam's card, chosen already on the pay screen. */
    fun openPay(exam: Exam) {
        openPay()
        _screen.update { if (it is Screen.Pay) payFor(exam, payOptions(it.fees, exam)).let { (n, other) -> it.copy(choice = n, other = other, exam = exam) } else it }
    }

    fun onPayChoice(index: Int) = _screen.update { if (it is Screen.Pay) it.copy(choice = index, error = null) else it }

    fun onOtherAmount(value: String) = _screen.update { if (it is Screen.Pay) it.copy(other = value.take(12), error = null) else it }

    /** The amount the current choice pays, or null while "another amount" is not a valid one. */
    fun chosenAmount(s: Screen.Pay): Double? {
        val option = payOptions(s.fees, s.exam).getOrNull(s.choice) ?: return null
        return if (option.other) readAmount(s.other, if (s.fees.hideFees) Double.MAX_VALUE else s.fees.totals.payable) else option.amount
    }

    fun startPay() {
        val s = _screen.value as? Screen.Pay ?: return
        if (s.busy) return
        val option = payOptions(s.fees, s.exam).getOrNull(s.choice) ?: return
        val amount = chosenAmount(s)
        if (amount == null) {
            _screen.value = s.copy(error = if (s.fees.hideFees) say("Enter an amount of Tk 10 or more.") else say("Enter an amount from Tk 10 to {0}.", bd.edu.ittc.my.util.taka(s.fees.totals.payable)))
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

    fun onPaused() {
        if (headAuth?.signedIn == true) head?.left()
    }

    /** Back in the app while the payment page was open (the student closed the tab). */
    fun onResumed() {
        if (headAuth?.signedIn == true) head?.resumed()
        if (_screen.value == Screen.Teacher) staff?.giveLater()
        if (_screen.value is Screen.Home && learnAskedAt > 0 && now() - learnAskedAt > 30 * 60_000) askLearn()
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
        _screen.value = s.home.copy(page = if (s.home.page == Page.Exam) Page.Exam else Page.Dashboard)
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
        _screen.value = s.copy(loading = true)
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
                _screen.update { if (it is Screen.ReceiptList) it.copy(receipts = list, pending = pending, loading = false, error = null) else it }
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
        if (loadFeesLater || s.home.fees == null || s.home.stale) {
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
        syncing?.cancel()
        students = emptyList()
        offline.save(null)
        academic?.forget()
        learnStore.leave()
        // The phone forgets it at once, before the server is told: on a weak network that takes long.
        viewModelScope.launch { auth.signOut() }
        _screen.value = signInScreen()
    }

    // Last, when everything above it is there.
    init {
        start()
    }
}
