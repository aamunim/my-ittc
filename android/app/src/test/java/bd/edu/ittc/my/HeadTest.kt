package bd.edu.ittc.my

import kotlinx.coroutines.job
import kotlinx.coroutines.cancelAndJoin
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.head.Device
import bd.edu.ittc.my.head.Draft
import bd.edu.ittc.my.head.HeadAhead
import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.summaryNews
import bd.edu.ittc.my.head.minuteClock
import bd.edu.ittc.my.head.HeadInsight
import bd.edu.ittc.my.head.MoreTime
import bd.edu.ittc.my.head.News
import bd.edu.ittc.my.head.timeNews
import bd.edu.ittc.my.head.inOutNews
import bd.edu.ittc.my.head.HeadPerson
import bd.edu.ittc.my.head.HeadRules
import bd.edu.ittc.my.head.HeadSettings
import bd.edu.ittc.my.head.Hours
import bd.edu.ittc.my.head.Tell
import bd.edu.ittc.my.head.HeadLeaves
import bd.edu.ittc.my.head.HeadMonth
import bd.edu.ittc.my.head.HeadTimes
import bd.edu.ittc.my.head.askCount
import bd.edu.ittc.my.head.fixesIn
import bd.edu.ittc.my.head.HeadVoice
import bd.edu.ittc.my.head.askDay
import bd.edu.ittc.my.head.askLeave
import bd.edu.ittc.my.head.askMyTask
import bd.edu.ittc.my.head.monthSheet
import bd.edu.ittc.my.head.outingNews
import bd.edu.ittc.my.head.madeName
import bd.edu.ittc.my.head.ownWhat
import bd.edu.ittc.my.head.onLeave
import bd.edu.ittc.my.head.HeadOutMonth
import bd.edu.ittc.my.head.OutRules
import bd.edu.ittc.my.head.Outing
import bd.edu.ittc.my.head.askOutMonth
import bd.edu.ittc.my.head.clockAfter
import bd.edu.ittc.my.head.later
import bd.edu.ittc.my.head.outsSheet
import bd.edu.ittc.my.head.whyOf
import bd.edu.ittc.my.head.body
import bd.edu.ittc.my.head.excel
import bd.edu.ittc.my.head.allMissed
import bd.edu.ittc.my.head.missingNews
import bd.edu.ittc.my.head.ASK_MINE
import bd.edu.ittc.my.head.HeadMine
import bd.edu.ittc.my.head.HeadSignIn
import bd.edu.ittc.my.head.LeaveAsk
import bd.edu.ittc.my.head.HeadTask
import bd.edu.ittc.my.head.Person
import bd.edu.ittc.my.head.taskNews
import bd.edu.ittc.my.head.askNews
import bd.edu.ittc.my.head.dayShort
import bd.edu.ittc.my.head.mineNews
import bd.edu.ittc.my.head.worthAsking
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.Entry
import bd.edu.ittc.my.session.MemoryEntryStore
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.Name
import bd.edu.ittc.my.session.Role
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.longDay
import bd.edu.ittc.my.util.monthName
import java.time.LocalDateTime
import java.util.concurrent.CopyOnWriteArrayList
import java.util.zip.ZipInputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Staff attendance: the principal's sign-in, its lock, and what the phone tells of. */
@OptIn(ExperimentalCoroutinesApi::class)
class HeadTest {
    private val server = MockWebServer()
    private val asked = CopyOnWriteArrayList<String>()
    private var time = 1_000_000L
    private var secure = true
    private val session = MemorySessionStore(null)
    private val entries = MemoryEntryStore(Entry(login = Login(password = true, otp = false)))
    private val rules = mutableListOf<HeadRules>()
    /** What the server says to each path. */
    private val says = mutableMapOf<String, Pair<Int, String>>()

    private val started = mutableListOf<AppViewModel>()

    @Before fun begin() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/api/v1/")
                asked += path + " " + request.body?.utf8().orEmpty()
                val (code, text) = says[path] ?: (503 to "{}")
                return MockResponse(code = code, body = text)
            }
        }
        server.start()
    }

    @After fun end() {
        // Nothing may still be on Main when it is put back.
        runBlocking { started.forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } }
        server.close()
        Dispatchers.resetMain()
    }

    private fun vm() = ApiClient(server.url("/api").toString()).let {
        AppViewModel(it, Auth(it, MemorySessionStore(null)), 1, now = { time }, entries = entries, headAuth = Auth(it, session), canLock = { secure }, onHeadRules = { r -> rules += r }).also { started += it }
    }

    private suspend fun until(done: () -> Boolean) = withTimeout(5000) { while (!done()) delay(10) }

    private fun signed(token: String, change: Boolean = false) = 200 to """{"session":{"access_token":"$token","refresh_token":"r-$token","expires_at":9999999999},"name":"Sample Principal","must_change_password":$change}"""

    private val day = """{"data":{"day":"2026-12-29","today":"2026-12-29","off_why":null,"device":{"state":"ok","seen":"2026-12-29T10:05"},"hours":{"starts":"09:00","late_after":10,"ends":"17:00","weekly_off":[5]},"tell":{"absent_at":"10:15","cut_off":true},"people":[
        {"id":"a","name":"Sample One","post":"Office","day":"2026-12-29","status":"on_time","came":"08:56","went":null,"late_min":null,"corrected":false,"why":null,"until":null,"off_why":null},
        {"id":"b","name":"Sample Two","post":"","status":"late","came":"09:24","late_min":24},{"id":"c","name":"Sample Three","status":"waiting"},{"id":"d","name":"Sample Four","status":"leave","until":"2026-12-30"}]}}"""

    @Test fun `the first sign-in asks for a password of one's own, then opens today`() = runBlocking {
        says["attendance/login"] = signed("office", change = true)
        says["attendance/password"] = signed("own")
        says["attendance/day"] = 200 to day
        val vm = vm()
        vm.turnTo(Role.Staff)
        assertEquals(Screen.OfficeEntry(), vm.screen.value)
        vm.onOffice { it.copy(email = " p@example.com ", password = "office-pass") }
        vm.officeLogin()
        until { (vm.screen.value as? Screen.OfficeEntry)?.first == true }
        // Not signed in yet: closed now, the phone knows nobody.
        assertNull(session.load())
        vm.onOffice { it.copy(new = "office-pass", again = "office-pass") }
        vm.officeLogin()
        assertTrue((vm.screen.value as Screen.OfficeEntry).error != null)
        vm.onOffice { it.copy(new = "my-own-pass", again = "my-own-pass") }
        vm.officeLogin()
        until { vm.screen.value == Screen.Head }
        assertEquals("own", session.load()?.accessToken)
        assertEquals("p@example.com", entries.entry.names[Name.Staff])
        // The password was typed just now: no lock.
        val desk = vm.head!!
        assertFalse(desk.locked.value)
        desk.load(askDay(null))
        until { desk.got.value["day:"]?.data != null }
        val today = desk.got.value["day:"]!!.data as HeadDay
        assertEquals(listOf(2, 1, 1, 4), listOf(today.here.size, today.missing.size, today.away.size, today.due.size))
        assertEquals(HeadRules(Hours("09:00", 10, "17:00", listOf(5)), Tell("10:15", true)), rules.single())
        // The report of the app's use says nothing of it.
        assertNull(pageOf(Screen.Head, emptyList(), emptyList()))
    }

    @Test fun `one of the staff gets their own pages, also the next time`() = runBlocking {
        says["attendance/login"] = signed("t").let { it.first to it.second.dropLast(1) + ""","kind":"staff"}""" }
        says["attendance/my-day"] = 200 to """{"data":{"today":"2026-12-29","person":{"id":"a","name":"Sample One"},"day":{"status":"on_time","came":"08:56"},"answers":[{"id":4,"kind":"casual","from":"2027-01-07","to":"2027-01-07","answer":"refused","answer_why":"Exam"}]}}"""
        val vm = vm()
        vm.turnTo(Role.Staff)
        vm.onOffice { it.copy(email = "01700000001", password = "my-own-pass") }
        vm.officeLogin()
        until { vm.screen.value == Screen.Head }
        val desk = vm.head!!
        assertEquals(listOf<HeadPage>(HeadPage.Mine), desk.open.value)
        desk.turnTo(HeadPage.MyLeave())
        assertEquals(listOf(HeadPage.Mine, HeadPage.MyLeave()), desk.open.value)
        desk.load(ASK_MINE)
        until { desk.got.value["mine"]?.data != null }
        val news = mineNews(desk.got.value["mine"]!!.data as HeadMine).single()
        assertEquals("Your leave is not allowed" to "Thu 7 Jan. Exam", news.title to news.text)
        assertEquals(listOf<HeadPage>(HeadPage.Mine), vm().head!!.open.value)
        // The principal after them on the same phone has the principal's.
        vm.leaveStaff()
        until { session.load() == null }
        says["attendance/login"] = signed("p")
        vm.turnTo(Role.Staff)
        vm.onOffice { it.copy(email = "p@example.com", password = "my-own-pass") }
        vm.officeLogin()
        until { vm.screen.value == Screen.Head }
        assertEquals(listOf<HeadPage>(HeadPage.Today), desk.open.value)
        Unit
    }

    @Test fun `a sign-in given to one of the staff comes back once`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val desk = vm().head!!
        says["attendance/give-sign-in"] = 409 to """{"error":{"code":"phone_needed","message":"x"}}"""
        var wrong: String? = null
        var given: HeadSignIn? = null
        desk.sendFor("give-sign-in", body("person" to "a"), HeadSignIn.serializer(), { wrong = it }) { given = it }
        until { wrong != null }
        assertEquals("Write their mobile number first. They sign in with it.", wrong)
        says["attendance/give-sign-in"] = 200 to """{"data":{"login":"01700000001","password":"ABCD-2345"}}"""
        desk.sendFor("give-sign-in", body("person" to "a"), HeadSignIn.serializer(), { wrong = it }) { given = it }
        until { given != null }
        assertEquals(HeadSignIn("01700000001", "ABCD-2345"), given)
        assertTrue(desk.got.value.values.none { it.data is HeadSignIn })
    }

    @Test fun `leave that waits is told of, on a holiday too`() {
        val day = HeadDay("2026-12-25", "2026-12-25", offWhy = "Weekly holiday", asks = listOf(LeaveAsk(1, "medical", "2026-12-30", "2026-12-31", "Doctor", name = "Sample Two")))
        val news = askNews(day).single()
        assertEquals("Sample Two asks for leave" to "Medical, Wed 30 Dec to Thu 31 Dec, Doctor", news.title to news.text)
    }

    @Test fun `who went out is asked why, and the principal sees who is late back`() = runBlocking {
        val rules = OutRules()
        fun one(needs: String? = null, reason: String? = null, back: String? = null, late: Int? = null) = Outing(id = 1, person = "a", name = "Sample One", out = "11:20", back = back, reason = reason, until = reason?.let { "12:20" }, lateMin = late, needs = needs)
        fun mine(o: Outing) = HeadMine("2026-12-29", Person("a", "Sample One"), now = "11:25", outings = listOf(o), outRules = rules)
        assertEquals("Write why, and when you will be back.", mineNews(mine(one("why"))).single().text)
        assertEquals("Write why it took longer.", mineNews(mine(one("late", "Bank", "12:45", 25))).single().text)
        assertTrue(mineNews(mine(one(null, "Bank"))).isEmpty())
        assertEquals("12:10", later("11:20", 50))
        assertNull(later("23:30", 45))
        assertEquals("the page has just come", "11:20", clockAfter("11:20", 0))
        assertEquals("12:10", clockAfter("11:20", 50))
        assertEquals("23:59", clockAfter("23:30", 45))
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        says["attendance/out-month"] = 200 to """{"data":{"month":"2026-12-01","today":"2026-12-29","to":"2026-12-29","reasons":[{"reason":"Bank","times":2,"min":95}],"people":[{"id":"a","name":"Sample One","times":2,"min":95,"late":1,"none":0}],"outings":[
            {"id":1,"person":"a","name":"Sample One","day":"2026-12-28","out":"11:20","back":"12:45","min":85,"reason":"Bank","note":"Salary","until":"12:20","late_min":25,"late_reason":"Traffic"}]}}"""
        val desk = vm().head!!
        desk.load(askOutMonth("2026-12-01"))
        until { desk.got.value.values.any { it.data is HeadOutMonth } }
        val month = desk.got.value.values.firstNotNullOf { it.data as? HeadOutMonth }
        assertEquals("Bank: Salary", month.outings.single().let { whyOf(it.reason, it.note) })
        val book = ZipInputStream(outsSheet(month).inputStream()).use { zip -> generateSequence { zip.nextEntry }.joinToString("") { zip.readBytes().decodeToString() } }
        assertTrue(listOf("Sample One", "Traffic", "Salary").all { it in book })
    }

    @Test fun `ticks go one after the other, and before the task is sent`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val desk = vm().head!!
        says["attendance/my-tick"] = 200 to """{"data":null}"""
        says["attendance/my-send-task"] = 409 to """{"error":{"code":"photo_needed","message":"x"}}"""
        var wrong: String? = null
        desk.tick(1, true) { wrong = it }
        desk.tick(2, true) { wrong = it }
        desk.send("my-send-task", body("comment" to "x"), { wrong = it }) {}
        until { wrong != null }
        assertEquals("Add a photo to send it.", wrong)
        assertFalse(desk.busy.value)
        Unit
    }

    @Test fun `a tick shows on every page until the server's answer has it`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val desk = vm().head!!
        val ask = askMyTask(7)
        fun task(first: Boolean) = """{"data":{"id":7,"today":"2026-12-29","title":"Exam hall","due":"2026-12-30","list":[{"id":1,"text":"Lights","done":$first},{"id":2,"text":"Chairs","done":false}]}}"""
        says["attendance/my-tick"] = 200 to """{"data":null}"""
        says["attendance/my-task"] = 200 to task(true)
        desk.tick(1, true) {}
        assertEquals(true, desk.ticks.value[1]?.on)
        desk.load(ask)
        // Pressed after the question went out: the answer does not know of it.
        desk.tick(2, true) {}
        until { desk.got.value[ask.key]?.data != null }
        // The ticks it knows of go a moment after the answer is there.
        until { 1L !in desk.ticks.value }
        assertEquals(setOf(2L), desk.ticks.value.keys)
        // One that is refused is taken back, and says why.
        says["attendance/my-tick"] = 409 to """{"error":{"code":"photo_needed","message":"x"}}"""
        var wrong: String? = null
        desk.tick(1, false) { wrong = it }
        until { wrong != null }
        assertNull(desk.ticks.value[1])
        desk.forget()
        assertTrue(desk.ticks.value.isEmpty())
    }

    @Test fun `tasks are told of once for each turn they take`() {
        fun task(state: String, backs: Int = 0, answer: String = "") = HeadTask(7, "Exam hall", "2026-12-30", state, name = "Sample Two", backs = backs, answer = answer)
        fun mine(vararg tasks: HeadTask) = mineNews(HeadMine("2026-12-29", Person("a", "Sample Two"), tasks = tasks.toList()))
        val new = mine(task("open")).single()
        assertEquals("A new task for you" to "Exam hall, due Wed 30 Dec", new.title to new.text)
        val back = mine(task("back", 1, "A light is off")).single()
        assertEquals("A task came back to you" to "Exam hall. A light is off", back.title to back.text)
        assertTrue(mine(task("sent")).isEmpty())
        assertEquals("Your task is approved", mine(task("done", 1)).single().title)
        assertEquals(3, setOf(new.key, back.key, mine(task("back", 2)).single().key).size)
        val sent = taskNews(HeadDay("2026-12-29", "2026-12-29", tasks = listOf(task("sent")))).single()
        assertEquals("Sample Two finished a task" to "Exam hall", sent.title to sent.text)
    }

    @Test fun `it opens locked, and locks again after a while away`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val vm = vm()
        assertEquals(Screen.Head, vm.screen.value)
        val desk = vm.head!!
        assertTrue(desk.locked.value)
        desk.unlock()
        vm.onPaused()
        time += 60_000
        vm.onResumed()
        assertFalse(desk.locked.value)
        vm.onPaused()
        time += 4 * 60_000
        vm.onResumed()
        assertTrue(desk.locked.value)
        // A phone without a lock of its own opens it.
        secure = false
        assertFalse(vm().head!!.locked.value)
    }

    @Test fun `signing out, and a sign-in the panel took back, leave nothing`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        entries.entry = entries.entry.copy(role = Role.Principal, names = mapOf(Name.Principal to "p@example.com"))
        says["attendance/day"] = 200 to day
        val vm = vm()
        val desk = vm.head!!
        desk.unlock()
        desk.load(askDay(null))
        until { desk.got.value["day:"]?.data != null }
        says["attendance/day"] = 403 to """{"error":{"code":"not_principal","message":"x"}}"""
        desk.load(askDay(null))
        until { vm.screen.value is Screen.OfficeEntry }
        assertEquals("p@example.com", (vm.screen.value as Screen.OfficeEntry).email)
        assertTrue((vm.screen.value as Screen.OfficeEntry).error != null)
        until { session.load() == null }
        assertTrue(desk.got.value.isEmpty())
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val next = vm()
        next.leaveStaff()
        until { next.screen.value is Screen.OfficeEntry }
        assertNull(session.load())
        until { asked.any { it.startsWith("auth/logout") } }
    }

    @Test fun `what is wrong with a correction stays on its page`() = runBlocking {
        session.save(kotlinx.serialization.json.Json.decodeFromString("""{"access_token":"t","refresh_token":"r","expires_at":9999999999}"""))
        val desk = vm().head!!
        says["attendance/mark"] = 400 to """{"error":{"code":"no_working_day","message":"x"}}"""
        var wrong: String? = null
        var done = 0
        desk.go(HeadPage.Correct("a", "Sample One", "2026-12-25"))
        desk.send("mark", body("person" to "a", "went" to null), { wrong = it }, { done++ })
        until { wrong != null }
        assertEquals("There is no working day among these.", wrong)
        assertEquals(0, done)
        assertTrue(asked.last { it.startsWith("attendance/mark") }.endsWith("""{"person":"a","went":null}"""))
        says["attendance/mark"] = 200 to """{"data":null}"""
        desk.send("mark", body("person" to "a"), { wrong = it }, { done++ })
        until { done == 1 }
        assertFalse(desk.busy.value)
    }

    @Test fun `the phone asks only when there may be something to tell`() {
        val rules = HeadRules(Hours("09:00", 10, "17:00", listOf(5)), Tell("10:15", false))
        fun at(text: String, told: String? = null, by: HeadRules? = rules) = worthAsking(by, LocalDateTime.parse(text), told)
        assertFalse(at("2026-12-29T10:14"))
        assertTrue(at("2026-12-29T10:15"))
        assertFalse(at("2026-12-29T10:30", told = "2026-12-29"))
        assertTrue(at("2026-12-29T10:30", told = "2026-12-28"))
        assertFalse(at("2026-12-29T17:01"))
        // A Friday.
        assertFalse(at("2027-01-01T11:00"))
        val device = rules.copy(tell = Tell(null, true))
        assertTrue(at("2026-12-29T09:00", told = "2026-12-29", by = device))
        assertFalse(at("2026-12-29T08:59", by = device))
        assertFalse(at("2026-12-29T11:00", by = rules.copy(tell = Tell(null, false))))
        assertFalse(at("2026-12-29T03:00", by = null))
        assertTrue(at("2026-12-29T09:00", by = null))
    }

    @Test fun `each day of the week has its own time`() {
        val usual = Hours.Day("09:00", "17:00")
        val all = Hours("09:00", 10, "17:00", listOf(2))
        assertEquals(listOf(listOf(6, 0, 1) to usual, listOf(3, 4, 5) to usual), all.runs())
        val short = all.with(5, Hours.Day("14:00", "18:00"), true, setOf(6))
        assertEquals(listOf(listOf(6) to short.of(5), listOf(0, 1) to usual, listOf(3, 4) to usual, listOf(5) to short.of(5)), short.runs())
        assertEquals(listOf(2, 5), short.with(5, short.of(5), false, emptySet()).weeklyOff)
        assertEquals(emptyList<Int>(), short.with(2, usual, true, emptySet()).weeklyOff)
        // A Friday: nobody is missed in the morning, and the day is over after six.
        val rules = HeadRules(short, Tell("10:15", summary = true))
        assertEquals(listOf(false, false, true, false, true), listOf("10:30", "14:09", "14:10", "17:30", "18:10").map { worthAsking(rules, LocalDateTime.parse("2027-01-01T$it"), if (it > "17") "2027-01-01" else null) })
        assertTrue(worthAsking(rules, LocalDateTime.parse("2026-12-30T10:15"), null))
        val day = HeadDay("2027-01-01", "2027-01-01", hours = short.on(5), tell = Tell("10:15"), people = listOf(HeadDay.Row("a", "Sample One", status = "waiting")))
        assertTrue(missingNews(day, "14:09").isEmpty())
        assertEquals(listOf("Sample One"), missingNews(day, "14:10").map { it.name })
    }

    @Test fun `who is missing is told by name, but not early nor on a holiday`() {
        val all = HeadDay("2026-12-29", "2026-12-29", tell = Tell("10:15"), people = listOf(HeadDay.Row("a", "Sample One", status = "waiting"), HeadDay.Row("b", "Sample Two", status = "on_time")))
        assertEquals(listOf("Sample One"), missingNews(all, "10:20").map { it.name })
        assertTrue(missingNews(all, "10:00").isEmpty())
        assertTrue(missingNews(all.copy(offWhy = "Weekly holiday"), "10:20").isEmpty())
        assertTrue(missingNews(all.copy(tell = Tell(null)), "10:20").isEmpty())
        assertTrue(missingNews(all.copy(people = all.people.drop(1)), "10:20").isEmpty())
    }

    @Test fun `who has a time of their own is missed by it`() {
        val json = Json { ignoreUnknownKeys = true }
        val all = json.decodeFromString(HeadDay.serializer(), """{"day":"2026-12-29","today":"2026-12-29","now":"10:30","hours":{"starts":"09:00","late_after":10,"ends":"17:00"},"reach":{"starts":"07:00","late_after":10,"ends":"20:00","weekly_off":[]},"tell":{"absent_at":"10:15","out_min":30,"summary":true},
            "people":[{"id":"a","name":"Sample One","status":"waiting","starts":"09:00","ends":"17:00"},{"id":"b","name":"Sample Two","status":"waiting","starts":"14:00","ends":"20:00"},{"id":"c","name":"Sample Three","status":"on_time","came":"06:58","state":"out","out_since":"14:00","starts":"07:00","ends":"15:00"}]}""")
        assertEquals(listOf(listOf("a"), listOf("a"), listOf("a", "b")), listOf("10:15", "14:09", "14:10").map { at -> missingNews(all, at).map { it.id } })
        assertEquals(listOf(false, true), listOf(allMissed(all, "14:09"), allMissed(all, "14:10")))
        assertEquals(listOf(false, true, false), all.people.map { all.early(it) })
        assertEquals(listOf("out c 14:00"), inOutNews(all, "14:40").map { it.key })
        assertTrue(inOutNews(all, "15:10").isEmpty())
        assertNull(summaryNews(all, "17:30"))
        assertEquals("1 of 3 came today", summaryNews(all, "20:10")!!.title)
        val rules = HeadRules(all.reach!!, all.tell!!)
        assertEquals(listOf(false, true, true), listOf("06:50", "10:20", "19:50").map { worthAsking(rules, LocalDateTime.parse("2026-12-29T$it"), null) })
    }

    @Test fun `who is out too long, who left early and who had no leaving are told`() {
        val all = HeadDay(
            "2026-12-29", "2026-12-29", tell = Tell(outMin = 45, early = true, noOut = true), noOut = HeadDay.Forgot("2026-12-28", listOf("Sample Four")),
            people = listOf(
                HeadDay.Row("a", "Sample One", status = "on_time", came = "09:00", state = "out", outSince = "11:10"),
                HeadDay.Row("b", "Sample Two", status = "late", came = "09:30", went = "16:20", state = "left", earlyMin = 40),
                HeadDay.Row("c", "Sample Three", status = "on_time", came = "09:00", state = "in"),
            ),
        )
        assertEquals(listOf("out a 11:10", "early b 16:20", "no_out 2026-12-28"), inOutNews(all, "11:55").map { it.key })
        assertEquals("Sample One is out for 45 min", inOutNews(all, "11:55").first().title)
        assertEquals(listOf("early b 16:20", "no_out 2026-12-28"), inOutNews(all, "11:54").map { it.key })
        assertEquals(emptyList<News>(), inOutNews(all.copy(tell = Tell()), "12:30"))
        assertEquals(emptyList<News>(), inOutNews(all.copy(offWhy = "Weekly holiday"), "12:30"))
        assertEquals(listOf(listOf("c"), listOf("a"), listOf("b")), listOf(all.inside, all.out, all.gone).map { g -> g.map { it.id } })
        val rules = HeadRules(Hours("09:00", 10, "17:00", listOf(5)), all.tell!!)
        assertTrue(worthAsking(rules, LocalDateTime.parse("2026-12-29T17:15"), null))
        assertFalse(worthAsking(rules, LocalDateTime.parse("2026-12-29T17:21"), null))
        assertFalse(worthAsking(rules, LocalDateTime.parse("2026-12-29T08:59"), null))
    }

    @Test fun `the principal is asked why they went out, and not told of themselves`() {
        val json = Json { ignoreUnknownKeys = true }
        val all = json.decodeFromString(HeadDay.serializer(), """{"day":"2026-12-29","today":"2026-12-29","me":"a","now":"12:00","tell":{"absent_at":"10:15","out_min":45,"early":true,"summary":true},"out_rules":{"ask":true,"tell":true},
            "people":[{"id":"a","name":"Sample Principal","status":"on_time","came":"08:50","state":"out","out_since":"11:00"},{"id":"b","name":"Sample Two","status":"on_time","came":"08:55","state":"out","out_since":"11:00"},{"id":"c","name":"Sample Three","status":"waiting"}],
            "outings":[{"person":"a","out":"11:00","min":60,"needs":"why"},{"person":"a","out":"10:00","back":"10:40","until":"10:20","reason":"Bank","late_min":20,"needs":"late"},{"person":"b","out":"11:00","min":60,"needs":"why"}]}""")
        assertEquals("Sample Principal", all.own?.name)
        assertEquals(listOf("out b 11:00"), inOutNews(all, "12:00").map { it.key })
        assertEquals(listOf("out 2026-12-29 11:00", "late 2026-12-29 10:00"), outingNews(all.today, all.myOutings).map { it.key })
        assertEquals("You went out at 11:00 AM", outingNews(all.today, all.myOutings).first().title)
        assertEquals(listOf("Sample Three"), missingNews(all, "12:00").map { it.name })
        val waiting = all.copy(people = all.people.map { it.copy(status = "waiting", state = null, came = null) })
        assertTrue(missingNews(waiting.copy(people = waiting.people.take(1)), "12:00").isEmpty())
        assertEquals("2 of 3 came today" to "Not here: Sample Three\nNot left yet: Sample Two", summaryNews(all, "17:10")!!.let { it.title to it.text })
        assertEquals(all.copy(me = null), all.copy(me = null).others())
        val rules = HeadRules(Hours("09:00", 10, "17:00", listOf(5)), Tell(), self = true)
        assertTrue(worthAsking(rules, LocalDateTime.parse("2026-12-29T12:00"), null))
        assertFalse(worthAsking(rules, LocalDateTime.parse("2026-12-29T18:00"), null))
        assertFalse(worthAsking(rules.copy(self = false), LocalDateTime.parse("2026-12-29T12:00"), null))
    }

    @Test fun `what the principal set for themselves is in the report`() {
        val json = Json { ignoreUnknownKeys = true }
        val month = json.decodeFromString(HeadMonth.serializer(), """{"month":"2026-12-01","to":"2026-12-29","today":"2026-12-29","people":[{"id":"a","name":"Sample Principal"}],"self":[
            {"name":"Sample Principal","from":"2026-12-07","to":"2026-12-09","what":"leave","leave_kind":"medical","at":null,"button":null,"why":"Fever"},{"name":"Sample Principal","from":"2026-12-10","to":"2026-12-10","what":"time","at":"17:10","button":"out","why":"Forgot"},
            {"name":"Sample Principal","from":"2026-12-11","to":"2026-12-11","what":"not_out","at":"11:20","why":"Only looked"},{"name":"Sample Principal","from":"2026-12-12","to":"2026-12-12","what":"present","why":"Device off"}]}""")
        assertEquals(listOf("Medical leave", "A time added: 5:10 PM, Check Out", "Did not go out at 11:20 AM", "The times of the day"), month.self.map { ownWhat(it) })
        assertEquals("By themselves", madeName("principal", "out", self = true))
        fun texts(of: HeadMonth) = ZipInputStream(monthSheet(of, HeadTimes("2026-12-01"), HeadLeaves(2026, "2026-12-29")).inputStream()).use { zip -> generateSequence { zip.nextEntry }.map { zip.readBytes().decodeToString() }.toList().joinToString("") }
        assertTrue("By themselves" in texts(month) && "2026-12-07 to 2026-12-09" in texts(month) && "Only looked" in texts(month))
        assertFalse("By themselves" in texts(month.copy(self = emptyList())))
    }

    @Test fun `the day in short, once and only after the office`() {
        val all = HeadDay(
            "2026-12-29", "2026-12-29", tell = Tell(summary = true),
            people = listOf(
                HeadDay.Row("a", "Sample One", status = "late", came = "09:30", went = "16:20", state = "left", earlyMin = 40),
                HeadDay.Row("b", "Sample Two", status = "on_time", came = "09:00", state = "in"),
                HeadDay.Row("c", "Sample Three", status = "absent"), HeadDay.Row("d", "Sample Four", status = "leave"),
            ),
        )
        assertNull(summaryNews(all, "17:09"))
        val news = summaryNews(all, "17:10")!!
        assertEquals("2 of 4 came today", news.title)
        assertEquals("Late: Sample One\nNot here: Sample Three\nLeft early: Sample One\nOn leave: Sample Four\nNot left yet: Sample Two", news.text)
        assertNull(summaryNews(all.copy(offWhy = "Weekly holiday"), "17:10"))
        assertNull(summaryNews(all.copy(tell = Tell()), "17:10"))
        assertEquals("Everyone came and left on time.", summaryNews(all.copy(people = listOf(HeadDay.Row("b", "Sample Two", status = "on_time", came = "09:00", went = "17:01", state = "left"))), "17:10")!!.text)
        val rules = HeadRules(Hours("09:00", 10, "17:00", listOf(5)), all.tell!!)
        fun at(time: String, summed: Boolean = false) = worthAsking(rules, LocalDateTime.parse("2026-12-29T$time"), null, summed)
        assertEquals(listOf(false, true, true, false, false), listOf(at("17:09"), at("17:10"), at("19:30"), at("20:01"), at("17:30", summed = true)))
    }

    @Test fun `what stands out is in words, and a kind to come is left out`() {
        val json = Json { ignoreUnknownKeys = true }
        val all = json.decodeFromString(HeadInsight.serializer(), """{"month":"2026-12-01","to":"2026-12-29","today":"2026-12-29","now":{"days":20,"on_time":18,"late":2,"absent":0,"came":535,"whole":0,"inside":null,"outside":null},"before":{"days":0,"came":null},"weekdays":[{"dow":0,"here":8,"late":5,"days":9,"absent":1}],"people":[{"id":"a","name":"Sample One","finds":[{"kind":"weekday_late","dow":0,"n":5,"of":8},{"kind":"later","from":510,"to":535},{"kind":"odd_hour","n":2,"day":"2026-12-28","at":"22:15"},{"kind":"something_new","n":1}]}]}""")
        val finds = all.people.single().finds
        assertEquals(listOf("Sunday: late 5 times of 8", "Comes at 8:55 AM on average, 8:30 AM the month before", "Seen far outside the office's time: Mon 28 Dec at 10:15 PM (2 days in all)", null), finds.map { it.words })
        assertEquals(listOf(false, false, true, false), finds.map { it.record })
        assertEquals("comes at 8:55 AM", "comes at " + minuteClock(all.now.came!!))
    }

    @Test fun `the server's answers are read`() {
        val json = Json { ignoreUnknownKeys = true }
        val s = json.decodeFromString(HeadSettings.serializer(), """{"today":"2026-12-29","device":{"state":"none","seen":null},"hours":{"starts":"09:00","late_after":10,"ends":"17:00","weekly_off":[5]},"tell":{"absent_at":null,"cut_off":false},"holidays":[{"day":"2026-12-16","title":"Victory Day"}],"people":[{"id":"a","name":"Sample One","post":"","phone":null,"device_no":null}],"unknown":[{"device_no":"9","name":null}]}""")
        assertEquals(Device("none", null), s.device)
        assertEquals("9", s.unknown.single().deviceNo)
        val p = json.decodeFromString(HeadPerson.serializer(), """{"month":"2026-12-01","today":"2026-12-29","person":{"id":"a","name":"Sample One","post":"","phone":null,"device_no":"7","from_day":"2026-12-28","to_day":null},"days":[{"day":"2026-12-28","status":"on_time","came":"08:56","went":"17:04","late_min":null,"corrected":true,"why":"Forgot","until":"2026-12-28","off_why":null}]}""")
        assertEquals("Forgot", p.days.single().why)
        val d = json.decodeFromString(HeadPerson.Day.serializer(), """{"day":"2026-12-28","status":"on_time","came":"08:55","went":null,"inside_min":null,"outside_min":null,"outs":1,"early_min":null,"no_out":true,"marked":false,"state":null,"times":[{"at":"08:55","kind":"came","button":"in","made":"button","why":null,"added":null},{"at":"13:00","kind":"out","button":null,"made":"guess","why":null,"added":3}]}""")
        assertTrue(d.noOut)
        assertEquals(listOf(null, 3L), d.times.map { it.added })
    }

    @Test fun `leave is counted by kind, and an older server says none`() {
        val json = Json { ignoreUnknownKeys = true }
        val all = json.decodeFromString<HeadLeaves>(
            """{"year":2027,"today":"2026-12-29","casual":10,"medical":null,"people":[{"id":"a","name":"A","post":"","to_day":null,"casual":{"due":10,"own":null,"before":2,"taken":12},"medical":{"due":null,"own":null,"before":0,"taken":1}}]}""",
        )
        assertEquals(-2, all.people[0].casual.left)
        assertNull(all.people[0].medical.left)
        assertEquals("Medical leave", onLeave("medical"))
        assertEquals("On leave", onLeave(null))
        val ask = askCount("a", "2027-01-07", "2027-01-10", "casual")
        assertEquals("""{"person":"a","from":"2027-01-07","to":"2027-01-10","leave_kind":"casual"}""", ask.body.toString())
        assertEquals("""{"person":"a","year":2027}""", askLeave("a", 2027).body.toString())
        val month = HeadMonth("2027-01-01", "2027-01-31", "2027-02-01", listOf(HeadMonth.Row("a", "A", absent = 2, leave = 3)))
        val names = mutableListOf<String>()
        var sheet = ""
        ZipInputStream(monthSheet(month, HeadTimes("2027-01-01"), all).inputStream()).use { zip ->
            generateSequence { zip.nextEntry }.forEach {
                names += it.name
                if (it.name.endsWith("sheet3.xml")) sheet = zip.readBytes().decodeToString()
            }
        }
        assertTrue("xl/worksheets/sheet3.xml" in names)
        assertTrue("<v>10</v></c><c><v>12</v></c><c><v>-2</v></c>" in sheet)
    }

    @Test fun `days and times are in words`() {
        assertEquals("Tuesday, 29 December", longDay("2026-12-29", false))
        assertEquals("মঙ্গলবার, ২৯ ডিসেম্বর", longDay("2026-12-29", true))
        assertEquals("Tue 29 Dec", briefDay("2026-12-29", false))
        assertEquals("December 2026", monthName("2026-12-01", false))
        assertEquals(listOf("9:24 AM", "12:05 PM", "12:00 AM", ""), listOf("09:24", "12:05", "00:00", null).map { clock(it) })
    }

    @Test fun `the Excel file holds the names as they are`() {
        val files = mutableMapOf<String, String>()
        ZipInputStream(excel(listOf("One" to listOf(listOf("Name", "Late"), listOf("A & <B>\u0001 \"C\"", 3)), "Two" to listOf(listOf("Day")))).inputStream()).use { zip ->
            while (true) files[zip.nextEntry?.name ?: break] = zip.readBytes().decodeToString()
        }
        assertEquals(7, files.size)
        assertTrue("xl/worksheets/sheet2.xml" in files)
        val sheet = files.getValue("xl/worksheets/sheet1.xml")
        assertTrue(sheet, """<t xml:space="preserve">A &amp; &lt;B&gt; "C"</t></is></c><c><v>3</v></c></row>""" in sheet)
        val parser = javax.xml.parsers.DocumentBuilderFactory.newInstance().newDocumentBuilder()
        files.values.forEach { parser.parse(it.byteInputStream()) }
    }

    @Test
    fun aTasksDayThatDoesNotSuit() {
        val ahead = HeadAhead(
            listOf(HeadAhead.Off("2027-01-01", "Weekly holiday")),
            listOf(HeadAhead.Away("a", "2026-12-31", "leave"), HeadAhead.Away("b", "2027-01-02", "duty")),
        )
        assertEquals(listOf("a"), ahead.awayOn(listOf("a", "b"), "2026-12-31").map { it.person })
        assertEquals("Weekly holiday", ahead.closed("2027-01-01"))
        assertEquals("2027-01-02", ahead.free(listOf("a"), "2026-12-31"))
        assertEquals("2027-01-03", ahead.free(listOf("a", "b"), "2026-12-31"))
        assertEquals("2026-12-30", ahead.free(listOf("a"), "2026-12-30"))
    }

    @Test
    fun aDraftIsGivenOnlyWhenNothingIsMissing() {
        val one = Draft(title = " Files ", people = listOf("a"), due = "2026-12-31", things = listOf("One", " "))
        assertTrue(one.whole)
        assertFalse(one.copy(due = "").whole)
        assertFalse(one.copy(people = emptyList()).whole)
        assertEquals(one, one.asOf("2026-12-31", setOf("a", "b")))
        assertEquals(one.copy(people = emptyList(), due = ""), one.asOf("2027-01-01", setOf("b")))
        assertEquals("""{"people":["a"],"title":"Files","things":["One"],"due":"2026-12-31","at":"","photo":false,"weekly":false,"said":""}""", one.toJson().toString())
    }

    @Test
    fun theDayInShortSaysOnlyWhatIsInTheRecords() {
        fun row(name: String, status: String, came: String? = null) = HeadDay.Row(id = name, name = name, status = status, came = came)
        val people = listOf(row("ক", "on_time", "08:50"), row("খ", "late", "09:24"), row("গ", "absent"), row("ঘ", "leave"))
        val tasks = listOf(
            HeadTask(1, "A", "2026-12-29", state = "done", sentAt = "2026-12-29T13:40"), HeadTask(2, "B", "2026-12-28", state = "done", sentAt = "2026-12-28T13:40"),
            HeadTask(3, "C", "2026-12-27", state = "open", late = 2),
        )
        val day = HeadDay("2026-12-29", "2026-12-29", people = people)
        assertEquals("আজ ৪ জনের ২ জন এসেছেন। দেরিতে এসেছেন খ। আসেননি গ। ছুটিতে আছেন ঘ। আজ ১টা কাজ শেষ হয়েছে। একটা কাজে ২ দিন দেরি হয়েছে।", dayShort(day, tasks))
        assertEquals("আজ ১ জনের সবাই এসেছেন।", dayShort(day.copy(people = people.take(1)), emptyList()))
        assertEquals("আজ ছুটির দিন।", dayShort(day.copy(offWhy = "Weekly holiday", people = listOf(row("ক", "off"))), emptyList()))
    }

    @Test
    fun aQuestionIsAnsweredWithTheRecordsBesideIt() = runBlocking {
        says["attendance/ask"] = 200 to """{"data":{"answer":"Two","people":[{"id":"a","name":"Sample One","month":{"days":20,"on_time":18,"late":2,"late_min":30}},{"id":"b","name":"Sample Two","month":null}]}}"""
        val got = ApiClient(server.url("/api").toString()).headAsk("t", "Who was late?")
        assertEquals("Two" to listOf(2, null), got.answer to got.people.map { it.month?.late })
        assertTrue(asked.last(), asked.last().startsWith("attendance/ask") && "\"q\":\"Who was late?\"" in asked.last())
    }

    @Test
    fun moreTimeIsToldOfToBoth() {
        fun task(state: String) = HeadTask(7, "Exam hall", "2026-12-30", name = "Sample Two", more = MoreTime(state, "2027-01-02", "Books came late", if (state == "asked") "" else "Fine", "2026-12-29T10:00"))
        val asked = timeNews(HeadDay("2026-12-29", "2026-12-29", times = listOf(task("asked")))).single()
        assertEquals("Sample Two asks for more time" to "Exam hall. Books came late", asked.title to asked.text)
        fun told(state: String) = mineNews(HeadMine("2026-12-29", Person("a", "Sample Two"), tasks = listOf(task(state)))).map { it.title }
        assertEquals(listOf("A new task for you"), told("asked"))
        assertTrue("You have more time" in told("given"))
        assertTrue("No more time for this task" in told("refused"))
    }

    @Test
    fun theWordsWrittenAnewAreFoundAgain() {
        fun w(t: String, sure: Boolean = true) = HeadVoice.Word(t, sure = sure)
        val heard = listOf(w("The "), w("hal ", false), w("must "), w("be "), w("redy", false), w(". "), w("Tel ", false), w("him"))
        assertEquals(emptyMap<Int, String>(), fixesIn(heard, "The hal must be redy. Tel him"))
        assertEquals(mapOf(1 to "hall "), fixesIn(heard, "The hall must be redy. Tel him"))
        // One word may have become more, and a full stop stays out of it.
        assertEquals(mapOf(1 to "exam hall ", 4 to "ready"), fixesIn(heard, "The exam hall must be ready. Tel him"))
        // Saved again with one more, the others are still there.
        val fixed = fixesIn(heard, "The hall must be ready. Tel him")!! + (6 to "Tell ")
        assertEquals("The hall must be ready. Tell him", heard.mapIndexed { i, one -> fixed[i] ?: one.t }.joinToString("").trim())
        // Written by hand: a clear word is another, or something is gone.
        assertNull(fixesIn(heard, "The hall should be ready. Tell him"))
        assertNull(fixesIn(heard, "Hall ready"))
        assertNull(fixesIn(heard, "The hall must be ready. Tell him today"))
        assertEquals(mapOf(0 to "Yes"), fixesIn(listOf(w("Yas", false)), "Yes"))
        // Five minutes of it do not keep the phone waiting.
        val long = List(900) { w("so$it ", it % 2 == 0) }
        assertEquals(450, fixesIn(long, long.joinToString("") { if (it.sure) it.t else "a b " })?.size)
    }
}
