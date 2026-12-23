package bd.edu.ittc.my

import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Totals
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.learn.Few
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Lecture
import bd.edu.ittc.my.learn.Sheet
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.Today
import bd.edu.ittc.my.learn.pathOf
import bd.edu.ittc.my.ui.clock
import bd.edu.ittc.my.ui.filmPage
import bd.edu.ittc.my.ui.proseOf
import bd.edu.ittc.my.learn.Answering
import kotlinx.serialization.json.JsonObject
import bd.edu.ittc.my.ui.DoorSign
import bd.edu.ittc.my.ui.academicDoor
import bd.edu.ittc.my.ui.feesDoor
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.Headers
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.LinkTo
import bd.edu.ittc.my.learn.MemoryLearnStore
import bd.edu.ittc.my.learn.News
import bd.edu.ittc.my.learn.fileName
import bd.edu.ittc.my.learn.isNight
import bd.edu.ittc.my.learn.toTell
import bd.edu.ittc.my.learn.learnPage
import bd.edu.ittc.my.learn.linkTo
import bd.edu.ittc.my.learn.startAt
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.MemorySnapshotStore
import bd.edu.ittc.my.session.Snapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LearnTest {
    private val site = "https://college.test/web"
    private val server = MockWebServer()
    private val started = mutableListOf<AppViewModel>()

    @Before fun setUp() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        server.start()
    }

    @After fun tearDown() {
        runBlocking { started.forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } }
        server.close()
        Dispatchers.resetMain()
    }

    @Test fun `only pages of the LMS stay in the app`() {
        for (page in listOf("learn", "learn/materials?kind=pdf", "bn/learn/work/3")) assertEquals(LinkTo.Here, linkTo("$site/$page", site))
        assertEquals(LinkTo.Print, linkTo("myittc://print", site))
        assertEquals(LinkTo.SignIn, linkTo("$site/learn/login", site))
        assertEquals(LinkTo.SignIn, linkTo("$site/bn/learn/login?x=1", site))
        assertEquals(LinkTo.Fees, linkTo("myittc://fees", site))
        assertEquals(LinkTo.Files, linkTo("myittc://files", site))
        assertEquals(LinkTo.Leave, linkTo("myittc://signin", site))
        for (out in listOf(
            site, "$site/learners", "$site/staff", "$site/learn/../staff", "https://college.test/learn", "https://college.test.evil.test/web/learn",
            "https://user@college.test/web/learn", "https://college.test:444/web/learn", "https://pay.test/x", "tel:+880170", "https://pay.test/a b",
        )) assertEquals(out, LinkTo.Outside(out), linkTo(out, site))
        for (bad in listOf("http://college.test/web/learn", "javascript:alert(1)", "file:///data/x", "intent://x", "myittc://payment?tran=1", "content://x", "")) {
            assertEquals(bad, LinkTo.Nothing, linkTo(bad, site))
        }
    }

    @Test fun `it opens at the page last seen`() {
        assertEquals("bn/learn/work?a=1", learnPage("$site/bn/learn/work?a=1", site))
        assertNull(learnPage("$site/", site))
        assertEquals("s", startAt("s", null))
        assertEquals("s", startAt("s", "learn/app/abc"))
        assertEquals("s", startAt("s", "bn/learn/login"))
        assertEquals("s?to=learn%2Fmaterials%3Fkind%3Dpdf", startAt("s", "learn/materials?kind=pdf"))
    }

    @Test fun `downloaded files get a safe name`() {
        assertEquals("বিকাশের ধাপ.pdf", fileName("attachment; filename=\"x.pdf\"; filename*=utf-8''%E0%A6%AC%E0%A6%BF%E0%A6%95%E0%A6%BE%E0%A6%B6%E0%A7%87%E0%A6%B0%20%E0%A6%A7%E0%A6%BE%E0%A6%AA.pdf", "u", null))
        assertEquals("Notes.docx", fileName("attachment; filename=Notes.docx", "u", null))
        assertEquals("file.pdf", fileName(null, "$site/learn/materials/3/file?download=1", "pdf"))
        assertEquals("etc passwd.txt", fileName("attachment; filename=\"../../etc/passwd.txt\"", "u", null).trimStart('.', ' '))
        assertTrue('/' !in fileName("attachment; filename=\"../a/b.txt\"", "u", null))
        assertEquals(84, fileName("attachment; filename=\"${"a".repeat(300)}.pdf\"", "u", null).length)
    }

    @Test fun `news is told once, and not the old at first`() {
        val news = (1L..8L).map { News(it, "n$it", "u") }.shuffled()
        assertEquals(emptyList<News>(), toTell(null, news))
        assertEquals(listOf(7L, 8L), toTell(6, news).map { it.id })
        assertEquals(listOf(4L, 5L, 6L, 7L, 8L), toTell(0, news).map { it.id })
        assertEquals(listOf(true, true, false, false, true), listOf(0, 6, 7, 21, 22).map(::isNight))
    }

    private fun open(start: String = "https://college.test/t") = MockResponse(body = """{"open":true,"start":"$start"}""")

    @Test fun `a pressed notification opens its page`() = runBlocking {
        answers { open() }
        val store = MemoryLearnStore()
        val vm = vm(signedIn = true, store)
        // The app has just been started by it: the LMS is not known to be open yet.
        vm.openNews("bn/learn/work/3")
        val home = withTimeout(5000) { vm.screen.first { it is Screen.Home && it.page == Page.Learn } } as Screen.Home
        assertTrue(home.learn)
        assertEquals(listOf("learn", "learn/work/3"), vm.academic!!.open.value)
        assertTrue(store.watching)
        vm.openNews("learn/routine")
        assertEquals(listOf("learn", "learn/routine"), vm.academic!!.open.value)
    }

    @Test fun `back goes to the page below, and the first page to the dashboard`() = runBlocking {
        answers { open() }
        val lms = vm(signedIn = true).academic!!
        lms.begin("learn/work")
        lms.go("learn/work/3")
        lms.go("learn/questions/1")
        // A page that is open already is gone back to.
        lms.go("learn/work/3")
        assertEquals(listOf("learn", "learn/work", "learn/work/3"), lms.open.value)
        assertTrue(lms.back() && lms.back())
        assertEquals(listOf("learn"), lms.open.value)
        assertEquals(false, lms.back())
    }

    /** The LMS on the website: signed in by the ticket, until [out] says otherwise. */
    private fun lms(tickets: MutableList<String>, page: (RecordedRequest) -> MockResponse) {
        answers { open(server.url("/web/learn/app/ticket").toString()) }
        val rest = server.dispatcher
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/web/")
                return when {
                    path == "learn/app/ticket" -> {
                        tickets += request.headers["User-Agent"].orEmpty()
                        MockResponse(code = 302, headers = Headers.headersOf("Location", server.url("/web/learn").toString(), "Set-Cookie", "s=${tickets.size}; path=/; httponly"))
                    }
                    path == "learn/app" || !(path.startsWith("learn") || path.startsWith("bn/learn")) -> rest.dispatch(request)
                    request.headers["Cookie"] == null -> MockResponse(code = 401, body = "{}")
                    else -> page(request)
                }
            }
        }
    }

    private suspend fun Academic.leaf(path: String, done: (Leaf) -> Boolean = { !it.loading }): Leaf =
        withTimeout(5000) { leaves.first { l -> l[path]?.let(done) == true } }.getValue(path)

    @Test fun `the app signs in to the LMS once, and again when that has run out`() = runBlocking {
        val tickets = mutableListOf<String>()
        var out = false
        lms(tickets) { r -> if (out && r.headers["Cookie"] == "s=1") MockResponse(code = 401) else MockResponse(body = """{"page":"today","csrf":"c","unread":2,"name":"Sample","tasks":{"count":1,"rows":[{"go":["task",7],"title":"Case","new_field":1}]}}""") }
        val store = MemoryLearnStore()
        val lms = vm(signedIn = true, store).academic!!
        val leaf = lms.leaf(TODAY)
        assertEquals(2, leaf.sheet!!.frame.unread)
        assertEquals("learn/work/7", leaf.sheet!!.read(Today.serializer()).tasks.rows.single().path)
        assertEquals(1, tickets.size)
        assertTrue(tickets[0].startsWith("MyIttcApp/"))
        out = true
        lms.load(TODAY)
        lms.leaf(TODAY) { !it.loading && tickets.size == 2 }
        assertEquals(null, lms.leaves.value.getValue(TODAY).error)
        assertTrue(store.pages.containsKey("s1/learn"))
    }

    @Test fun `the sign-in is a new one after half an hour, and another student's cookies are not used`() = runBlocking {
        val tickets = mutableListOf<String>()
        lms(tickets) { MockResponse(body = "{\"page\":\"today\"}") }
        var at = 1_000_000L
        val client = LearnClient(server.url("/web").toString())
        val lms = Academic(this, client, MemoryLearnStore(), { "s1" }, { client.enter("t", "s1") }, {}, { at })
        lms.load(TODAY)
        lms.leaf(TODAY) { !it.loading && it.at == at }
        at += 10 * 60_000
        lms.load(TODAY)
        lms.leaf(TODAY) { !it.loading && it.at == at }
        assertEquals(1, tickets.size)
        at += 25 * 60_000
        lms.load(TODAY)
        lms.leaf(TODAY) { !it.loading && it.at == at }
        assertEquals(2, tickets.size)
        lms.forget()
        assertEquals("unauthorized", runCatching { client.page("learn") }.exceptionOrNull().let { (it as ApiException).code })
    }

    @Test fun `without a network the kept page shows, and says so`() = runBlocking {
        lms(mutableListOf()) { MockResponse(code = 503) }
        val store = MemoryLearnStore().apply { keep("s1/learn", Sheet("""{"page":"today","name":"Kept"}""")) }
        val vm = vm(signedIn = true, store)
        val leaf = vm.academic!!.leaf(TODAY)
        assertTrue(leaf.kept)
        assertEquals("Kept", leaf.sheet!!.read(Today.serializer()).name)
        assertEquals(errorText("unavailable"), leaf.error)
        vm.signOut()
        assertEquals(emptyMap<String, Leaf>(), vm.academic!!.leaves.value)
        assertTrue(store.pages.isEmpty())
    }

    @Test fun `a form goes with the page's key, signs in again when that is old, and says what is wrong`() = runBlocking {
        val tickets = mutableListOf<String>()
        val sent = java.util.concurrent.CopyOnWriteArrayList<String>()
        lms(tickets) { r ->
            val session = r.headers["Cookie"]
            when {
                r.method == "GET" -> MockResponse(body = "{\"page\":\"lesson\",\"csrf\":\"$session\"}")
                // The first sign-in has run out.
                session == "s=1" || r.headers["X-CSRF-TOKEN"] != session -> MockResponse(code = 419)
                r.url.encodedPath.endsWith("note") -> MockResponse(code = 422, body = "{\"message\":\"m\",\"errors\":{\"note\":[\"Too long.\"]}}")
                else -> MockResponse(body = "{\"ok\":\"Saved.\",\"notice\":null,\"to\":\"learn\"}").also { sent += r.method + " " + r.body?.utf8() }
            }
        }
        val lms = vm(signedIn = true).academic!!
        lms.leaf(TODAY)
        var to: String? = null
        lms.send("learn/subjects/lesson/1/done", JsonObject(mapOf("done" to JsonPrimitive(1)))) { to = it.to }
        // Pressed twice, it goes once.
        lms.send("learn/subjects/lesson/1/done", JsonObject(mapOf("done" to JsonPrimitive(1))))
        assertEquals("Saved.", withTimeout(5000) { lms.said.first { it != null } })
        withTimeout(5000) { lms.busy.first { it.isEmpty() } }
        assertEquals("learn", to)
        assertEquals(listOf("POST {\"done\":1}"), sent)
        assertEquals(2, tickets.size)
        var wrong: String? = null
        lms.send("learn/subjects/lesson/1/note", method = "PUT", failed = { wrong = it })
        withTimeout(5000) { lms.busy.first { it.isEmpty() } }
        assertEquals("Too long.", wrong)
    }

    @Test fun `a file comes whole or not at all, and only from the LMS`() = runBlocking {
        lms(mutableListOf()) { r -> if (r.url.encodedPath.endsWith("1/file")) MockResponse(body = "%PDF") else MockResponse(code = 404) }
        val lms = vm(signedIn = true).academic!!
        val place = java.io.File(java.nio.file.Files.createTempDirectory("lms").toFile(), "a/b.pdf")
        lms.bring(server.url("/web/learn/materials/1/file").toString(), place)
        assertEquals("%PDF", place.readText())
        val other = java.io.File(place.parentFile, "c.pdf")
        assertEquals("not_found", (runCatching { lms.bring(server.url("/web/learn/materials/2/file").toString(), other) }.exceptionOrNull() as ApiException).code)
        assertEquals("not_found", (runCatching { lms.bring("https://elsewhere.test/x.pdf", other) }.exceptionOrNull() as ApiException).code)
        assertEquals(listOf("b.pdf"), place.parentFile!!.list()!!.toList())
    }

    @Test fun `the next lesson takes the place of this one`() = runBlocking {
        answers { open() }
        val lms = vm(signedIn = true).academic!!
        lms.go("learn/subjects/1")
        lms.go("learn/subjects/lesson/1")
        lms.follow("learn/subjects/lesson/2")
        assertEquals(listOf("learn", "learn/subjects/1", "learn/subjects/lesson/2"), lms.open.value)
        // A form's answer opens its page only if the form is still open.
        lms.follow("learn/questions/9", from = "learn/questions/ask")
        assertEquals("learn/subjects/lesson/2", lms.open.value.last())
        lms.go("learn/questions/ask")
        lms.follow("learn/questions/9", from = "learn/questions/ask")
        assertEquals(listOf("learn", "learn/subjects/1", "learn/subjects/lesson/2", "learn/questions/9"), lms.open.value)
    }

    @Test fun `the pages needed most are kept for later, but never the notices`() = runBlocking {
        val asked = java.util.concurrent.CopyOnWriteArrayList<String>()
        lms(mutableListOf()) { r ->
            asked += r.url.encodedPath
            if (r.url.encodedPath.endsWith("/work")) MockResponse(code = 404) else MockResponse(body = if (r.url.encodedPath.endsWith("/subjects")) """{"page":"subjects","subjects":[{"id":7,"name":"A"}]}""" else """{"page":"today"}""")
        }
        vm(signedIn = true)
        withTimeout(20_000) { while (asked.none { it.endsWith("learn/subjects/7") }) delay(50) }
        for (page in listOf("routine", "work", "subjects", "materials", "marks", "attendance", "subjects/7")) assertEquals(page, 1, asked.count { it.endsWith("learn/$page") })
        assertTrue(asked.none { "notices" in it })
    }

    @Test fun `a note saved after its page came is the one shown`() = runBlocking {
        answers { open() }
        val lms = vm(signedIn = true).academic!!
        val old = bd.edu.ittc.my.learn.Leaf(at = 1)
        assertEquals("old", lms.textOf("n", "old", old))
        lms.wrote("n", "new")
        assertEquals("new", lms.textOf("n", "old", old))
        assertEquals("newer", lms.textOf("n", "newer", old.copy(at = Long.MAX_VALUE)))
    }

    private fun JsonObject.said() = getValue("a").toString() + if ("save" in this) "" else "!"

    @Test fun `each answer is sent, again when it did not arrive, and finishing sends them all`() = runBlocking {
        val sent = mutableListOf<String>()
        var broken = true
        var ended = 0
        val quiz = Answering(this, mapOf(0 to 1), null, System::currentTimeMillis, send = {
            if (broken) throw ApiException("network").also { broken = false }
            sent += it.said()
        }, ended = { ended++ })
        quiz.choose(1, 2)
        withTimeout(5000) { quiz.trouble.first { it != null } }
        withTimeout(5000) { quiz.trouble.first { it == null } }
        assertEquals(listOf("""{"0":1,"1":2}"""), sent)
        quiz.choose(1, 2)
        quiz.choose(2, 0)
        quiz.finish()
        quiz.finish()
        quiz.choose(0, 3)
        withTimeout(5000) { while (ended == 0) kotlinx.coroutines.delay(10) }
        assertEquals("""{"0":1,"1":2,"2":0}!""", sent.last())
        assertEquals(1, ended)
    }

    @Test fun `a quiz ends when its time is up, or when the website says so`() = runBlocking {
        var ended = 0
        val sent = mutableListOf<String>()
        Answering(this, emptyMap(), System.currentTimeMillis() + 100, System::currentTimeMillis, { sent += it.said() }, { ended++ })
        withTimeout(5000) { while (ended == 0) kotlinx.coroutines.delay(10) }
        assertEquals(listOf("{}!"), sent)
        val other = Answering(this, emptyMap(), System.currentTimeMillis() + 60_000, System::currentTimeMillis, { throw ApiException(Answering.OVER) }, { ended++ })
        other.choose(0, 0)
        withTimeout(5000) { while (ended == 1) kotlinx.coroutines.delay(10) }
        assertTrue(other.ending.value)
    }

    @Test fun `pages are handed in as files`() = runBlocking {
        var sent = ""
        lms(mutableListOf()) { r -> if (r.method == "GET") MockResponse(body = "{\"csrf\":\"k\"}") else MockResponse(body = "{\"ok\":\"Yes\"}").also { sent = r.body!!.utf8() } }
        val lms = vm(signedIn = true).academic!!
        val page = java.io.File.createTempFile("page-", ".jpg").apply { writeText("PHOTO") }
        lms.send("learn/work/1", files = listOf("pages[]" to page, "pages[]" to page))
        assertEquals("Yes", withTimeout(5000) { lms.said.first { it != null } })
        assertEquals(2, Regex("name=\"pages\\[]\"; filename=\"page-\\d+.jpg\"\r\nContent-Type: image/jpeg").findAll(sent).count())
        assertTrue("PHOTO" in sent)
    }

    @Test fun `words of a lesson are paragraphs and lists`() {
        assertEquals(listOf(false to listOf("One", "two"), true to listOf("a", "b"), false to listOf("- a", "b")), proseOf("One\r\ntwo\n\n- a\n• b\n\n\n- a\nb\n"))
        assertEquals("1:01", clock(61_000))
        assertTrue("embed/abc?" in filmPage("a\"b<c"))
    }

    @Test fun `a long list grows, and names lead to pages`() {
        val list = Sheet("""{"rows":[{"title":"a"}],"next":2}""")
        assertEquals(2, list.more)
        val whole = list.with(Sheet("""{"rows":[{"title":"b"}],"next":null}"""))
        assertEquals(null, whole.more)
        assertEquals(listOf("a", "b"), whole.read(Few.serializer()).rows.map { it.title })
        val go = { kind: String, id: Int? -> pathOf(listOf(JsonPrimitive(kind), JsonPrimitive(id))) }
        assertEquals(listOf("learn/subjects/lesson/4", "learn/marks", null, null), listOf(go("lesson", 4), go("marks", null), go("task", null), go("new", 1)))
    }

    private fun fees(payable: Double) = Fees(Student(id = "s1", studentCode = "R-1", fullName = "Test Student"), totals = Totals(payable = payable))

    @Test fun `the doors of the dashboard say how it stands`() {
        assertEquals("Opening soon", academicDoor(false, false, null).big)
        assertEquals("Locked", academicDoor(true, true, null).big)
        val today = Today(classes = listOf(Lecture(title = "Old", past = true), Lecture(title = "Off", off = true), Lecture(title = "Art", from = "2:00 PM")), tasks = Few(2), quizzes = Few(1))
        assertEquals(DoorSign("3 waiting", "Next class 2:00 PM"), academicDoor(true, false, today))
        assertEquals("No more classes today", academicDoor(true, false, today.copy(classes = emptyList())).small)
        assertEquals(DoorSign("All paid", "Thank you!"), feesDoor(fees(0.0), false))
        assertTrue(feesDoor(fees(500.0), false).alarm)
    }

    private fun answers(door: () -> MockResponse) {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when {
                request.url.encodedPath == "/web/learn/app" -> door()
                request.url.encodedPath == "/app-api/v1/config" -> MockResponse(body = """{"login":{"password":true}}""")
                request.url.encodedPath == "/app-api/v1/auth/refresh" ->
                    MockResponse(body = """{"session":{"access_token":"fresh","refresh_token":"r2","expires_at":99999999999}}""")
                else -> MockResponse(code = 500, body = "{}")
            }
        }
    }

    private fun vm(signedIn: Boolean, store: MemoryLearnStore = MemoryLearnStore()): AppViewModel {
        val api = ApiClient(server.url("/app-api").toString().trimEnd('/'))
        val session = if (signedIn) Session("access", "refresh", Long.MAX_VALUE / 2) else null
        val student = Student(id = "s1", studentCode = "R-1", fullName = "Test Student")
        val kept = if (signedIn) Snapshot(students = listOf(student), studentId = "s1") else null
        return AppViewModel(
            api, Auth(api, MemorySessionStore(session)), versionCode = 1, offline = MemorySnapshotStore(kept),
            learn = LearnClient(server.url("/web").toString()), learnStore = store,
        ).also { started += it }
    }

    @Test fun `a student's sign-in opens it, renewed when it has run out`() = runBlocking {
        val tokens = java.util.concurrent.CopyOnWriteArrayList<String?>()
        answers { MockResponse(body = """{"open":true,"start":"https://college.test/t"}""") }
        val normal = server.dispatcher
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (request.url.encodedPath == "/web/learn/app") {
                    tokens += request.headers["Authorization"]
                    if (tokens.size == 1) return MockResponse(code = 401)
                }
                return normal.dispatch(request)
            }
        }
        val vm = vm(signedIn = true)
        assertEquals("https://college.test/t?to=learn%2Fwork" to null, withTimeout(5000) { vm.learnDoor("learn/work") })
        assertEquals("Bearer access", tokens.first())
        // The dashboard asks too, at the same time: whichever was refused asks again.
        withTimeout(5000) { while ("Bearer fresh" !in tokens) delay(20) }
        assertTrue((vm.screen.value as Screen.Home).learn)
        vm.showPage(Page.Learn)
        vm.showFees()
        assertEquals(Page.Fees, (vm.screen.value as Screen.Home).page)
    }

    @Test fun `a closed LMS is not in the menu`() = runBlocking {
        answers { MockResponse(body = """{"open":false}""") }
        val vm = vm(signedIn = true)
        assertNull(withTimeout(5000) { vm.learnDoor(TODAY) }.first)
        assertEquals(false, (vm.screen.value as Screen.Home).learn)
    }

    @Test fun `teachers have their own way in, and it is remembered`() = runBlocking {
        answers { MockResponse(body = """{"open":true}""") }
        val store = MemoryLearnStore()
        val vm = vm(signedIn = false, store)
        withTimeout(5000) { vm.learnOpen.first { it } }
        vm.openTeacher()
        assertEquals(Screen.Teacher, vm.screen.value)
        assertEquals(Screen.Teacher, vm(signedIn = false, store).screen.value)
        vm.leaveTeacher()
        withTimeout(5000) { vm.screen.first { it is Screen.Password } }
        assertEquals(false, store.teacher)
    }
}
