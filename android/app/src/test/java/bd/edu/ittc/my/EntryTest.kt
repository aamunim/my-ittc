package bd.edu.ittc.my

import kotlinx.coroutines.job
import kotlinx.coroutines.cancelAndJoin
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.learn.Later
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.MemoryLearnStore
import bd.edu.ittc.my.learn.MemoryOfficeStore
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.Entry
import bd.edu.ittc.my.session.MemoryEntryStore
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.Name
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.session.Role
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** The sign-in screen: its three tabs, and what the phone remembers for it. */
@OptIn(ExperimentalCoroutinesApi::class)
class EntryTest {
    private val server = MockWebServer()
    private val asked = CopyOnWriteArrayList<String>()
    private var time = 1_000_000L
    private val office = MemoryOfficeStore()
    private val lms = MemoryLearnStore()
    private val both = Login(password = true, otp = true)

    private val started = mutableListOf<AppViewModel>()

    @Before fun begin() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        server.start()
    }

    @After fun end() {
        // Nothing may still be on Main when it is put back.
        runBlocking { started.forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } }
        server.close()
        Dispatchers.resetMain()
    }

    private fun serve(answer: (String, RecordedRequest) -> MockResponse?) {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/")
                asked += "${request.method} $path"
                return answer(path, request) ?: when (path) {
                    "learn/login" -> MockResponse(body = """{"page":"login","open":true,"csrf":"t"}""")
                    "staff/app/door" -> MockResponse(body = """{"page":"office.door","open":true,"csrf":"s"}""")
                    else -> MockResponse(code = 503, body = "{}")
                }
            }
        }
    }

    private fun site() = LearnClient(server.url("/").toString().trimEnd('/'))

    private fun vm(entries: MemoryEntryStore, lms: MemoryLearnStore = this.lms) = ApiClient(server.url("/api").toString()).let {
        AppViewModel(it, Auth(it, MemorySessionStore(null)), 1, learnStore = lms, now = { time }, staffLearn = site(), officeLearn = site(), officeStore = office, entries = entries).also { started += it }
    }

    private suspend fun until(done: () -> Boolean) = withTimeout(5000) { while (!done()) delay(10) }

    @Test fun `the tabs change at once, and keep what was written`() = runBlocking {
        serve { _, _ -> null }
        val vm = vm(MemoryEntryStore(Entry(login = both, names = mapOf(Name.Roll to "ITTC-1"))))
        // The server is down: the form is there all the same.
        assertEquals(Screen.Password(roll = "ITTC-1", otpToo = true), vm.screen.value)
        assertTrue(vm.remembered(vm.screen.value))
        vm.onRollChange("ITTC-2")
        assertEquals(false, vm.remembered(vm.screen.value))
        vm.onPasswordChange("secret")
        vm.turnTo(Role.Teacher)
        assertEquals(Screen.TeacherEntry(), vm.screen.value)
        vm.onTeacher { it.copy(who = "017") }
        vm.turnTo(Role.Staff)
        assertEquals(Screen.OfficeEntry(), vm.screen.value)
        vm.turnTo(Role.Student)
        assertEquals(Screen.Password(roll = "ITTC-2", password = "secret", otpToo = true), vm.screen.value)
        vm.turnTo(Role.Teacher)
        assertEquals("017", (vm.screen.value as Screen.TeacherEntry).who)
    }

    @Test fun `the first time without internet there is a form, and it says why it cannot sign in`() = runBlocking {
        serve { _, _ -> null }
        val vm = vm(MemoryEntryStore())
        val s = withTimeout(5000) { vm.screen.first { it is Screen.Password } } as Screen.Password
        assertTrue(s.error != null)
    }

    @Test fun `the ways in are renewed behind the form`() = runBlocking {
        serve { path, _ -> if (path == "api/v1/config") MockResponse(body = """{"login":{"password":true,"otp":false}}""") else null }
        val entries = MemoryEntryStore(Entry(login = Login(password = false, otp = true), names = mapOf(Name.Roll to "ITTC-1")))
        val vm = vm(entries)
        withTimeout(5000) { vm.screen.first { it == Screen.Password(roll = "ITTC-1") } }
        assertEquals(Login(password = true, otp = false), entries.entry.login)
    }

    @Test fun `an old app is told to update, not to sign in`() = runBlocking<Unit> {
        serve { path, _ -> if (path == "api/v1/config") MockResponse(body = """{"min_version":2,"login":{"password":true}}""") else null }
        val vm = vm(MemoryEntryStore(Entry(login = both, role = Role.Teacher)))
        withTimeout(5000) { vm.screen.first { it == Screen.UpdateNeeded } }
    }

    @Test fun `a teacher who is signed in is told to update too`() = runBlocking<Unit> {
        var min = 2
        serve { path, _ -> if (path == "api/v1/config") MockResponse(body = """{"min_version":$min}""") else null }
        val store = MemoryLearnStore(teacher = true)
        withTimeout(5000) { vm(MemoryEntryStore(), store).screen.first { it == Screen.UpdateNeeded } }
        min = 1
        val vm = vm(MemoryEntryStore(), store)
        kotlinx.coroutines.delay(300)
        assertEquals(Screen.Teacher, vm.screen.value)
    }

    @Test fun `a time to wait for another code goes on in another tab`() = runBlocking {
        serve { path, _ -> if (path == "api/v1/auth/otp/request") MockResponse(body = """{"retry_after":60}""") else null }
        val vm = vm(MemoryEntryStore(Entry(login = both)))
        vm.useCode()
        vm.onPhoneChange("01700000000")
        vm.requestCode()
        withTimeout(5000) { vm.screen.first { it is Screen.Code } }
        vm.turnTo(Role.Staff)
        time += 40_000
        vm.turnTo(Role.Student)
        assertTrue((vm.screen.value as Screen.Code).resendIn in 1..20)
    }

    @Test fun `the form of the website is brought before the button is pressed, and again when it is too old`() = runBlocking {
        var old = true
        serve { path, r ->
            when {
                path == "learn/login" && r.method == "POST" && old -> MockResponse(code = 419, body = "{}").also { old = false }
                path == "learn/login" && r.method == "POST" -> MockResponse(body = """{"to":"learn"}""", headers = headersOf("Set-Cookie", "t=in; path=/"))
                path == "learn" -> MockResponse(body = """{"page":"teacher.today","csrf":"c"}""")
                else -> null
            }
        }
        val entries = MemoryEntryStore(Entry(login = both))
        val vm = vm(entries)
        vm.turnTo(Role.Teacher)
        until { "GET learn/login" in asked }
        delay(200)
        vm.onTeacher { it.copy(who = "01700000000", password = "own words") }
        vm.teacherLogin()
        withTimeout(5000) { vm.screen.first { it == Screen.Teacher } }
        assertEquals(listOf("GET learn/login", "POST learn/login", "GET learn/login", "POST learn/login"), asked.filter { it.endsWith("learn/login") })
        assertEquals(Role.Teacher, entries.entry.role)
        assertEquals("01700000000", entries.entry.names[Name.Teacher])
    }

    @Test fun `half a sign-in of staff is none, and stays while another tab is open`() = runBlocking {
        serve { path, r ->
            when {
                path == "staff/login" -> MockResponse(body = """{"to":"staff/login/code"}""")
                path == "staff/login/code" && r.method == "POST" -> MockResponse(body = """{"to":"staff"}""")
                path == "learn" -> MockResponse(code = 401, body = "{}")
                path == "staff/app" -> MockResponse(body = """{"page":"office.home","csrf":"h"}""")
                else -> null
            }
        }
        val entries = MemoryEntryStore(Entry(login = both))
        lms.teacher = true
        val vm = vm(entries)
        // Whoever teaches here is out now: their sign-in ran out.
        withTimeout(5000) { vm.screen.first { it is Screen.TeacherEntry } }
        vm.turnTo(Role.Staff)
        vm.onOffice { it.copy(email = "staff@example.com", password = "x") }
        vm.officeLogin()
        withTimeout(5000) { vm.screen.first { (it as? Screen.OfficeEntry)?.codeToo == true } }
        assertEquals(false, office.on)
        val doors = asked.count { it == "GET staff/app/door" }
        vm.turnTo(Role.Student)
        vm.turnTo(Role.Staff)
        assertEquals(true, (vm.screen.value as Screen.OfficeEntry).codeToo)
        delay(200)
        assertEquals(doors, asked.count { it == "GET staff/app/door" })
        vm.onOffice { it.copy(code = "123456") }
        vm.officeLogin()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        assertEquals(true, office.on)
        assertEquals(false, lms.teacher)
        assertEquals(Role.Staff, entries.entry.role)
    }

    private val head = MemorySessionStore(null)

    private fun bothParts(entries: MemoryEntryStore) = ApiClient(server.url("/api").toString()).let {
        AppViewModel(it, Auth(it, MemorySessionStore(null)), 1, now = { time }, officeLearn = site(), officeStore = office, entries = entries, headAuth = Auth(it, head), canLock = { true }).also { started += it }
    }

    /** The website and attendance; [known]: what attendance answers to a sign-in. */
    private fun serveBoth(known: (String) -> String?) = serve { path, r ->
        val body = r.body?.utf8().orEmpty()
        when {
            path == "staff/login" -> if ("clerk@example.com" in body && "good" in body) MockResponse(body = """{"to":"staff/login/code"}""") else MockResponse(code = 422, body = """{"errors":{"email":["Not right."]}}""")
            path == "staff/login/code" -> if ("123456" in body) MockResponse(body = """{"to":"staff"}""") else MockResponse(code = 422, body = """{"errors":{"code":["Wrong code."]}}""")
            path == "staff/app" -> MockResponse(body = """{"page":"office.home","name":"Sample Clerk","csrf":"h"}""")
            path == "staff/logout" -> MockResponse(body = """{"to":"staff/login"}""")
            path == "api/v1/attendance/login" -> known(body)?.let { MockResponse(body = """{"session":{"access_token":"t","refresh_token":"r","expires_at":9999999999},"name":"Sample","must_change_password":false,$it}""") }
                ?: MockResponse(code = 401, body = """{"error":{"code":"invalid_principal_login","message":"x"}}""")
            path == "api/v1/auth/logout" -> MockResponse(body = "{}")
            else -> null
        }
    }

    private suspend fun AppViewModel.signIn(who: String, password: String) {
        withTimeout(5000) { screen.first { it !is Screen.Starting } }
        turnTo(Role.Staff)
        onOffice { it.copy(email = who, password = password) }
        officeLogin()
    }

    @Test fun `one email opens the website and attendance, and one press goes from one to the other`() = runBlocking {
        serveBoth { if ("clerk@example.com" in it) """"kind":"staff","web":"clerk@example.com"""" else null }
        val entries = MemoryEntryStore(Entry(login = both))
        val vm = bothParts(entries)
        vm.signIn("clerk@example.com", "good")
        // The code is the website's alone: attendance opens without it.
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        assertEquals(listOf(Part.Website, Part.Attendance), vm.parts.value)
        assertEquals(0, asked.count { it == "POST staff/login/code" })
        vm.go(Part.Website)
        assertEquals(Screen.OpenWebsite(email = "clerk@example.com", codeOnly = true), vm.screen.value)
        vm.notWebsite()
        assertEquals(Screen.Head, vm.screen.value)
        vm.go(Part.Website)
        vm.onWebsite { it.copy(code = "000000") }
        vm.openWebsite()
        withTimeout(5000) { vm.screen.first { (it as? Screen.OpenWebsite)?.error == "Wrong code." } }
        assertEquals(true, (vm.screen.value as Screen.OpenWebsite).codeOnly)
        vm.onWebsite { it.copy(code = "123456") }
        vm.openWebsite()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        // The password was sent once.
        assertEquals(1, asked.count { it == "POST staff/login" })
        vm.go(Part.Attendance)
        assertEquals(Screen.Head, vm.screen.value)
        assertEquals(true, vm.head!!.mine)
        assertEquals(false, vm.head!!.locked.value)
        vm.go(Part.Website)
        assertEquals(Screen.Office, vm.screen.value)
        // The next time it opens where they were, with the other still a press away and behind the phone's lock.
        val next = bothParts(entries)
        next.start()
        assertEquals(Screen.Office, next.screen.value)
        next.go(Part.Attendance)
        assertEquals(true, next.head!!.locked.value)
        next.leaveAll()
        withTimeout(5000) { next.screen.first { it is Screen.OfficeEntry } }
        assertEquals(null, head.load())
        assertEquals(false, office.on)
        assertEquals(null, entries.entry.web)
        assertTrue("POST staff/logout" in asked)
    }

    @Test fun `who has only one part gets that one`() = runBlocking {
        serveBoth { if ("01700000001" in it || "p@example.com" in it) """"kind":"${if ("0170" in it) "staff" else "principal"}"""" else null }
        val vm = bothParts(MemoryEntryStore(Entry(login = both)))
        // Nobody's: what the website says.
        vm.signIn("nobody@example.com", "good")
        withTimeout(5000) { vm.screen.first { (it as? Screen.OfficeEntry)?.error == "Not right." } }
        // The website's alone.
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { (it as? Screen.OfficeEntry)?.codeToo == true } }
        vm.onOffice { it.copy(code = "123456") }
        vm.officeLogin()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        assertEquals(listOf(Part.Website), vm.parts.value)
        assertEquals(null, head.load())
        vm.leaveAll()
        withTimeout(5000) { vm.screen.first { it is Screen.OfficeEntry } }
        // The principal's email, which the website does not know.
        vm.signIn("p@example.com", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        assertEquals(false, vm.head!!.mine)
        vm.leaveAll()
        // A mobile number never goes to the website.
        val before = asked.count { it == "POST staff/login" }
        vm.signIn("01700000001", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        assertEquals(true, vm.head!!.mine)
        assertEquals(before, asked.count { it == "POST staff/login" })
    }

    @Test fun `by the mobile number the website opens with its email and a code, once`() = runBlocking {
        serveBoth { if ("01700000001" in it) """"kind":"staff"""" else null }
        val vm = bothParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("01700000001", "own")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        assertEquals(false, vm.go(Part.Website))
        assertEquals(Screen.Head, vm.screen.value)
        vm.linked("clerk@example.com")
        vm.go(Part.Website)
        assertEquals(Screen.OpenWebsite(email = "clerk@example.com"), vm.screen.value)
        vm.onWebsite { it.copy(password = "good", code = "000000") }
        vm.openWebsite()
        withTimeout(5000) { vm.screen.first { (it as? Screen.OpenWebsite)?.error == "Wrong code." } }
        assertEquals(false, office.on)
        vm.onWebsite { it.copy(code = "123456") }
        vm.openWebsite()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        vm.go(Part.Attendance)
        vm.go(Part.Website)
        assertEquals(Screen.Office, vm.screen.value)
    }

    // Three parts.

    /** The website knows a teacher by who is signed in to attendance ([joined]), or by an email of staff ([teaches]). */
    private var joined = true
    private var teaches = false
    private var learnAnswers = 200
    private var timeUp = false

    private fun serveThree(known: (String) -> String?) {
        serveBoth(known)
        val two = server.dispatcher
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/")
                val body = request.body?.utf8().orEmpty()
                val mine = when {
                    path == "learn/login" && request.method == "POST" -> if (teaches && "good" in body) MockResponse(body = """{"to":"learn"}""") else MockResponse(code = 422, body = """{"errors":{"who":["Nobody."]}}""")
                    path == "learn/app/teacher" -> if (joined) MockResponse(body = """{"open":true,"start":"${server.url("/learn/app/ticket")}"}""") else MockResponse(body = """{"open":false}""")
                    path == "learn/app/ticket" -> MockResponse(code = 302, headers = headersOf("Location", "/learn"))
                    path == "learn" -> if (learnAnswers == 200) MockResponse(body = """{"page":"teacher.today","csrf":"c"}""") else MockResponse(code = learnAnswers, body = "{}")
                    path == "staff/login/code" && timeUp -> MockResponse(body = """{"to":"staff/login","notice":"Time is up."}""")
                    path == "learn/logout" -> MockResponse(body = """{"to":"learn/login"}""")
                    else -> null
                } ?: return two.dispatch(request)
                asked += "${request.method} $path"
                return mine
            }
        }
    }

    private fun threeParts(entries: MemoryEntryStore) = ApiClient(server.url("/api").toString()).let {
        AppViewModel(it, Auth(it, MemorySessionStore(null)), 1, learnStore = lms, now = { time }, staffLearn = site(), officeLearn = site(), officeStore = office, entries = entries, headAuth = Auth(it, head), canLock = { true }).also { started += it }
    }

    private val all = Part.entries.toList()

    @Test fun `one sign-in opens all three, and the code is asked only for the website`() = runBlocking {
        teaches = true
        serveThree { if ("clerk@example.com" in it) """"kind":"principal"""" else null }
        val entries = MemoryEntryStore(Entry(login = both))
        val vm = threeParts(entries)
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        until { vm.parts.value == all }
        assertEquals(true, vm.go(Part.Teacher))
        assertEquals(Screen.Teacher, vm.screen.value)
        assertEquals(0, asked.count { it == "POST staff/login/code" })
        // From the teacher's part to the website, and Back is to the teacher's part.
        vm.go(Part.Website)
        vm.notWebsite()
        assertEquals(Screen.Teacher, vm.screen.value)
        // The next time the app opens there, and the code is still enough.
        val next = threeParts(entries)
        assertEquals(Screen.Teacher, next.screen.value)
        assertEquals(all, next.parts.value)
        next.go(Part.Website)
        assertEquals(Screen.OpenWebsite(email = "clerk@example.com", codeOnly = true, from = Part.Teacher), next.screen.value)
        // The website waited no longer: the password is asked too.
        timeUp = true
        next.onWebsite { it.copy(code = "123456") }
        next.openWebsite()
        withTimeout(5000) { next.screen.first { it is Screen.OpenWebsite && !it.codeOnly && !it.busy && it.error != null } }
        next.notWebsite()
        next.go(Part.Website)
        assertEquals(false, (next.screen.value as Screen.OpenWebsite).codeOnly)
        next.notWebsite()
        next.leaveAll()
        withTimeout(5000) { next.screen.first { it is Screen.OfficeEntry } }
        assertEquals("clerk@example.com", (next.screen.value as Screen.OfficeEntry).email)
        assertEquals(emptyList<Part>(), next.parts.value)
        assertEquals(null, head.load())
        assertEquals(false, lms.teacher)
        assertEquals(false, office.on)
        assertTrue("POST learn/logout" in asked)
    }

    @Test fun `hours later the website asks for the password again`() = runBlocking {
        serveThree { if ("clerk@example.com" in it) """"kind":"staff"""" else null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        time += 9 * 3600_000L
        vm.go(Part.Website)
        assertEquals(false, (vm.screen.value as Screen.OpenWebsite).codeOnly)
    }

    @Test fun `a mobile number opens attendance, and the teacher's part that was joined to it`() = runBlocking {
        serveThree { if ("01700000001" in it) """"kind":"staff"""" else null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("01700000001", "own")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        until { vm.parts.value == listOf(Part.Attendance, Part.Teacher) }
        assertEquals("01700000001", lms.owner)
        assertEquals(0, asked.count { it == "POST learn/login" })
        // A notification of the LMS opens its own part.
        vm.openNews("learn/notices")
        assertEquals(Screen.Teacher, vm.screen.value)
        assertEquals("learn/notices", vm.staff!!.open.value.last())
        // A page still on its way would be taken for the next question's answer.
        until { vm.staff!!.leaves.value["learn"]?.loading == false }
        // The office parted them: what stays is attendance.
        joined = false
        learnAnswers = 401
        time += 120_000
        vm.staff!!.begin()
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        assertEquals(listOf(Part.Attendance), vm.parts.value)
        assertEquals(false, lms.teacher)
    }

    @Test fun `without a joined teacher nothing is different`() = runBlocking {
        joined = false
        serveThree { if ("01700000001" in it) """"kind":"staff"""" else null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("01700000001", "own")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        until { "POST learn/app/teacher" in asked }
        delay(200)
        assertEquals(listOf(Part.Attendance), vm.parts.value)
        vm.leaveAll()
        withTimeout(5000) { vm.screen.first { it is Screen.OfficeEntry } }
        // Only the website's: its code at the sign-in, as ever.
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { (it as? Screen.OfficeEntry)?.codeToo == true } }
        assertEquals(false, office.on)
    }

    @Test fun `a website's teacher without attendance goes in without the code too`() = runBlocking {
        teaches = true
        serveThree { null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Teacher } }
        assertEquals(listOf(Part.Website, Part.Teacher), vm.parts.value)
    }

    @Test fun `the principal's own attendance password leads to the website too`() = runBlocking {
        serveThree { if ("clerk@example.com" in it) """"kind":"principal","web":"clerk@example.com"""" else null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        // The website does not know this password.
        vm.signIn("clerk@example.com", "own")
        withTimeout(5000) { vm.screen.first { it == Screen.Head } }
        until { vm.parts.value == all }
        vm.go(Part.Website)
        val s = vm.screen.value as Screen.OpenWebsite
        assertEquals("clerk@example.com", s.email)
        assertEquals(false, s.codeOnly)
        vm.onWebsite { it.copy(password = "good", code = "123456") }
        vm.openWebsite()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        assertEquals(all, vm.parts.value)
    }

    @Test fun `a teacher's sign-in that ended is cleared before the new one, not after it`() = runBlocking {
        teaches = true
        serveThree { null }
        lms.teacher = true
        lms.owner = "Clerk@example.com"
        learnAnswers = 401
        val vm = threeParts(MemoryEntryStore(Entry(Role.Teacher, mapOf(Name.Staff to "clerk@example.com"), both)))
        withTimeout(5000) { vm.screen.first { it is Screen.TeacherEntry } }
        learnAnswers = 200
        val two = server.dispatcher
        val cleared = CopyOnWriteArrayList<Int>()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (request.method == "POST" && request.url.encodedPath == "/learn/login") cleared += lms.cleared
                return two.dispatch(request)
            }
        }
        vm.signIn("clerk@example.com", "good")
        withTimeout(5000) { vm.screen.first { it == Screen.Teacher } }
        assertEquals(listOf(1), cleared.toList())
        assertEquals(1, lms.cleared)
        assertEquals(true, lms.teacher)
    }

    @Test fun `attendance ends by itself, and the teacher's part stays`() = runBlocking {
        serveThree { if ("01700000001" in it) """"kind":"staff"""" else null }
        val vm = threeParts(MemoryEntryStore(Entry(login = both)))
        vm.signIn("01700000001", "own")
        until { vm.parts.value == listOf(Part.Attendance, Part.Teacher) }
        vm.headOut("Ended.")
        withTimeout(5000) { vm.screen.first { it == Screen.Teacher } }
        assertEquals(listOf(Part.Teacher), vm.parts.value)
    }

    @Test fun `somebody else can take the phone`() = runBlocking {
        serve { _, _ -> null }
        val entries = MemoryEntryStore(Entry(Role.Staff, mapOf(Name.Staff to "staff@example.com", Name.Roll to "ITTC-1"), both))
        val vm = vm(entries)
        assertEquals("staff@example.com", (vm.screen.value as Screen.OfficeEntry).email)
        vm.notMe()
        assertEquals(Screen.OfficeEntry(), vm.screen.value)
        assertEquals(mapOf(Name.Roll to "ITTC-1"), entries.entry.names)
    }

    @Test fun `points a teacher gave without internet outlive a student's visit`() = runBlocking {
        serve { _, _ -> null }
        val waiting = listOf(Later(1, "learn/teaching/observe/3/9", JsonObject(emptyMap())))
        val lms = MemoryLearnStore().apply { owner = "01700000000"; later = waiting }
        val api = ApiClient(server.url("/api").toString())
        val vm = AppViewModel(api, Auth(api, MemorySessionStore(Session("a", "r", Long.MAX_VALUE / 2))), 1, learnStore = lms, now = { time }).also { started += it }
        vm.signOut()
        until { lms.cleared > 0 }
        assertEquals("01700000000" to waiting, lms.owner to lms.later)
        // The teacher's own signing out ends them, as it says.
        lms.clear()
        assertEquals("" to emptyList<Later>(), lms.owner to lms.later)
    }
}
