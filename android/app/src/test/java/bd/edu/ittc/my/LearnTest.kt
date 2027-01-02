package bd.edu.ittc.my

import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.api.Totals
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Blocks
import bd.edu.ittc.my.learn.Done
import bd.edu.ittc.my.learn.LearnJson
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.learn.Few
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Line
import bd.edu.ittc.my.learn.Sheet
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.Today
import bd.edu.ittc.my.learn.pathOf
import bd.edu.ittc.my.ui.clock
import bd.edu.ittc.my.ui.filmPage
import bd.edu.ittc.my.ui.proseOf
import bd.edu.ittc.my.learn.Answering
import kotlinx.serialization.json.JsonObject
import bd.edu.ittc.my.ui.dials
import bd.edu.ittc.my.ui.waiting
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.Headers
import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.learn.Form
import bd.edu.ittc.my.learn.Later
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.LinkTo
import bd.edu.ittc.my.learn.MemoryLearnStore
import bd.edu.ittc.my.learn.Pin
import bd.edu.ittc.my.learn.flat
import bd.edu.ittc.my.learn.News
import bd.edu.ittc.my.learn.fileName
import bd.edu.ittc.my.learn.ownName
import bd.edu.ittc.my.learn.isDrawn
import bd.edu.ittc.my.learn.isNight
import bd.edu.ittc.my.learn.MemoryOfficeStore
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.learn.toTell
import bd.edu.ittc.my.learn.learnPage
import bd.edu.ittc.my.learn.linkTo
import bd.edu.ittc.my.learn.startAt
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.MemorySnapshotStore
import bd.edu.ittc.my.session.Role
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
    // The phone keeps a teacher's cookies.
    private val phone = LearnClient.Cookies()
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

    @Test fun `two files of one title do not take each other's place`() {
        val has = mutableMapOf<String, String>()
        fun keep(from: String) = ownName("Notes.pdf", from, has::get).also { has[it] = from }
        assertEquals("Notes.pdf", keep("learn/materials/1/file"))
        assertEquals("Notes (2).pdf", keep("learn/materials/2/file"))
        // Downloaded again: in its own place.
        assertEquals("Notes.pdf", keep("learn/materials/1/file"))
        assertEquals("Notes (2).pdf", keep("learn/materials/2/file"))
        assertEquals("Notes (3)", ownName("Notes", "x") { if (it == "Notes (3)") null else "" })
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

    @Test fun `a page that brings nothing new is not drawn again, and what went wrong stays until the next answer`() = runBlocking {
        var name = "A"
        var key = 0
        var down = false
        lms(mutableListOf()) { if (down) MockResponse(code = 503) else MockResponse(body = """{"page":"today","csrf":"${key++}","name":"$name"}""") }
        var at = 1000L
        val client = LearnClient(server.url("/web").toString())
        val lms = Academic(this, client, MemoryLearnStore(), { "s1" }, { client.enter("t", "s1") }, {}, { at })
        suspend fun again(): Leaf {
            at += 1000
            lms.load(TODAY)
            return lms.leaf(TODAY)
        }
        val first = again().sheet
        assertTrue(first === again().sheet)
        name = "B"
        val second = again().sheet
        assertTrue(first !== second)
        assertEquals("B", second!!.read(Today.serializer()).name)
        down = true
        assertEquals(errorText("unavailable"), again().error)
        down = false
        lms.load(TODAY)
        lms.leaves.value.getValue(TODAY).let { assertTrue(it.loading && it.error != null) }
        assertEquals(null, lms.leaf(TODAY).error)
        lms.forget()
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
            null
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
        Answering(this, emptyMap(), System.currentTimeMillis() + 100, System::currentTimeMillis, { sent += it.said(); 0 }, { ended++ })
        withTimeout(5000) { while (ended == 0) kotlinx.coroutines.delay(10) }
        // It asks once more before it ends: there may be more time.
        assertEquals(listOf("{}", "{}!"), sent)
        val other = Answering(this, emptyMap(), System.currentTimeMillis() + 60_000, System::currentTimeMillis, { throw ApiException(Answering.OVER) }, { ended++ })
        other.choose(0, 0)
        withTimeout(5000) { while (ended == 1) kotlinx.coroutines.delay(10) }
        assertTrue(other.ending.value)
    }

    @Test fun `a quiz goes on when the teacher gives more time meanwhile`() = runBlocking {
        var ended = 0
        val sent = mutableListOf<String>()
        val quiz = Answering(this, emptyMap(), System.currentTimeMillis() + 100, System::currentTimeMillis, { sent += it.said(); 60 }, { ended++ })
        val until = quiz.ends.value!!
        withTimeout(5000) { quiz.ends.first { it!! > until + 50_000 } }
        assertEquals(false, quiz.ending.value)
        assertEquals(listOf("{}"), sent)
        // Another answer a moment later does not make the clock jump.
        val now = quiz.ends.value
        quiz.choose(0, 1)
        withTimeout(5000) { while (sent.size < 2) delay(10) }
        assertEquals(now, quiz.ends.value)
        quiz.finish()
        withTimeout(5000) { while (ended == 0) delay(10) }
        assertEquals("{\"0\":1}!", sent.last())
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
        assertTrue("autoplay=1" !in filmPage("abc"))
        assertTrue("&start=750&autoplay=1" in filmPage("abc", 750))
        assertTrue("drive.google.com/file/d/abc/preview\"" in filmPage("a\"bc", drive = true))
        assertTrue(isDrawn(pathOf(listOf(JsonPrimitive("recording"), JsonPrimitive(7)))!!))
        assertTrue(isDrawn("learn/subjects/3/edit-recording?class=5&day=2027-01-05"))
    }

    @Test fun `classes on Google Meet`() {
        listOf("learn/online", "learn/attendance/online/3", "learn/attendance/guest/7", "learn/routine/2/2027-02-01/live", "learn/move/5/2027-02-01", "learn/held/3").forEach { assertTrue(it, isDrawn(it)) }
        listOf("learn/online/go", "learn/google").forEach { assertTrue(it, !isDrawn(it)) }
        val page = LearnJson.decodeFromString(Blocks.serializer(), """{"page":"blocks","title":"Who is in","sub":null,"again":60,"blocks":[
            {"kind":"counts","items":[{"n":"4","name":"In now"}]},{"kind":"sum","title":"40 of 50 min","tag":"Here","tone":"g","parts":[[0,50.5],[60,40]],"from":"10:05 AM","till":"10:55 AM"},
            {"kind":"press","text":"End the class","send":"learn/routine/2/2027-02-01/live","sure":"Everyone leaves."},{"kind":"new one"}]}""")
        assertEquals(listOf(60, "4", 50.5, "Everyone leaves."), listOf(page.again, page.blocks[0].items[0].n, page.blocks[1].parts[0][1], page.blocks[2].sure))
        assertEquals("https://accounts.google.com/x", LearnJson.decodeFromString(Done.serializer(), """{"open":"https://accounts.google.com/x"}""").open)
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

    private fun fees(payable: Double) = Fees(Student(id = "s1", studentCode = "R-1", fullName = "Test Student"), totals = Totals(payable = payable), hideFees = false)

    @Test fun `the rings of the dashboard say how it stands`() {
        fun said(fees: Fees?, today: Today?, lms: Boolean = true) = dials(fees, today, lms).map { Triple(it.big, it.sub, it.low) }
        val paid = fees(0.0).copy(totals = Totals(charged = 18000.0, discounted = 1000.0, paid = 8500.0, balance = 8500.0))
        val today = Today(attendance = Today.Came(70, 75), finished = Today.Finished(3, 40))
        assertEquals(listOf(Triple("70%", "75% needed", true), Triple("7%", "3 of 40", false), Triple("50%", "Tk 8,500", false)), said(paid, today))
        assertEquals(listOf(Triple("50%", "Tk 8,500 of Tk 17,000 paid", false)), said(paid, null, lms = false))
        val later = paid.copy(installments = listOf(Installment("b", "2", "2027-02-10", balance = 100.0), Installment("a", "1", "2027-01-10", balance = 100.0)))
        assertEquals("Next: 10 Jan", dials(later, today, true).last().sub)
        assertEquals("Tk 8,500", dials(later.copy(totals = later.totals.copy(payable = 100.0)), today, true).last().sub)
        // Nothing known, nothing taught yet, and a fee that is nearly but not wholly paid.
        assertEquals(listOf("–", "–", "–"), dials(null, Today(), true).map { it.big })
        assertEquals(listOf("No roll call yet", "None yet"), dials(null, Today(attendance = Today.Came(null, 75), finished = Today.Finished()), true).map { it.sub }.take(2))
        // Covered: how many of the installments, and no amount.
        val secret = Fees(Student(id = "s1", studentCode = "R-1", fullName = "Test Student"), totals = Totals(payable = 2500.0), installments = List(12) { Installment("$it", "Installment", "2027-01-05", status = if (it < 3) "paid" else "due") })
        assertEquals("25%" to "3 of 12 installments", dials(secret, today, true).last().let { it.big to it.sub })
        assertEquals("3 of 12 installments paid", dials(secret, null, false).single().sub)
        assertEquals("99%", dials(paid.copy(totals = Totals(charged = 1000.0, paid = 999.0, balance = 1.0)), null, false).single().big)
        assertEquals("100%", dials(paid.copy(totals = Totals(charged = 1000.0, discounted = 1000.0)), null, false).single().big)
    }

    @Test fun `late work comes first`() {
        val today = Today(tasks = Few(2, listOf(Line(title = "a"), Line(title = "b", late = true))), quizzes = Few(1, listOf(Line(title = "q"))))
        assertEquals(listOf("b" to false, "q" to true, "a" to false), waiting(today).map { it.first.title to it.second })
        assertTrue(waiting(null).isEmpty())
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
            learn = LearnClient(server.url("/web").toString()), learnStore = store, staffLearn = LearnClient(server.url("/web").toString(), jar = { phone }),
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

    @Test fun `the website is told where to wake this phone, once it is known`() = runBlocking {
        val told = java.util.concurrent.CopyOnWriteArrayList<String?>()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                told += request.headers["X-Phone"]
                return MockResponse(body = """{"open":false}""")
            }
        }
        var phone: String? = null
        val client = LearnClient(server.url("/web").toString(), phone = { phone })
        client.enter("t", "s1")
        phone = "token"
        client.enter("t", "s1")
        client.news("s=1", null, false, "MyIttcApp/0")
        assertEquals(listOf(null, "token", "token"), told.toList())
    }

    @Test fun `a closed LMS is not in the menu`() = runBlocking {
        answers { MockResponse(body = """{"open":false}""") }
        val vm = vm(signedIn = true)
        assertNull(withTimeout(5000) { vm.learnDoor(TODAY) }.first)
        assertEquals(false, (vm.screen.value as Screen.Home).learn)
    }

    /** The LMS for a teacher: [password] signs in, "office" only as far as a password of their own. */
    private fun staffRoom(sent: MutableList<String>, page: (String, RecordedRequest) -> MockResponse) {
        var password = "office"
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/web/")
                val body = request.body?.utf8().orEmpty()
                val cookie = request.headers["Cookie"]
                fun json(text: String, vararg headers: String) = MockResponse(body = text, headers = Headers.headersOf(*headers))
                if (request.method != "GET") sent += "$path $body"
                return when {
                    path == "app-api/v1/config" || path.startsWith("/app-api") -> MockResponse(body = """{"login":{"password":true}}""")
                    path == "learn/app" -> MockResponse(body = """{"open":true}""")
                    path == "learn/login" && request.method == "GET" -> json("""{"page":"login","open":true,"csrf":"in"}""")
                    path == "learn/login" -> when {
                        !body.contains(password) -> MockResponse(code = 422, body = """{"message":"m","errors":{"who":["Not right."]}}""")
                        password == "office" -> json("""{"to":"learn/login/password"}""", "Set-Cookie", "t=first; path=/")
                        else -> json("""{"to":"learn"}""", "Set-Cookie", "t=in; path=/")
                    }
                    path == "learn/login/password" && request.method == "GET" -> json("""{"page":"password","csrf":"$cookie"}""")
                    path == "learn/login/password" -> json("""{"to":"learn"}""", "Set-Cookie", "t=in; path=/").also { password = "my own words" }
                    cookie != "t=in" -> MockResponse(code = 401, body = "{}")
                    path == "learn/logout" -> json("""{"to":"learn/login"}""")
                    else -> page(path, request)
                }
            }
        }
    }

    @Test fun `teachers have their own way in, and it is remembered`() = runBlocking {
        val sent = java.util.concurrent.CopyOnWriteArrayList<String>()
        staffRoom(sent) { path, _ -> MockResponse(body = """{"page":"${if (path == TODAY) "teacher.today" else "x"}","csrf":"c","name":"Sample"}""") }
        val store = MemoryLearnStore()
        val vm = vm(signedIn = false, store)
        withTimeout(5000) { vm.screen.first { it is Screen.Password } }
        vm.turnTo(Role.Teacher)
        suspend fun entry(done: (Screen.TeacherEntry) -> Boolean) = withTimeout(5000) { vm.screen.first { it is Screen.TeacherEntry && done(it) } }
        vm.teacherLogin()
        entry { it.error != null }
        assertEquals(false, store.teacher)
        vm.onTeacher { it.copy(who = "০১৭00000000", password = "wrong") }
        vm.teacherLogin()
        entry { it.error == "Not right." }
        vm.onTeacher { it.copy(password = "office") }
        vm.teacherLogin()
        entry { it.first }
        // Not in before the office's password is changed.
        assertEquals(false, store.teacher)
        vm.onTeacher { it.copy(new = "my own words", again = "my own word") }
        vm.teacherLogin()
        entry { it.error != null }
        vm.onTeacher { it.copy(again = "my own words") }
        vm.teacherLogin()
        withTimeout(5000) { vm.screen.first { it == Screen.Teacher } }
        assertEquals("teacher.today", vm.staff!!.leaf(TODAY).sheet!!.frame.page)
        assertTrue(store.teacher)
        assertEquals("01700000000", store.owner)
        assertEquals("""learn/login {"who":"01700000000","password":"office"}""", sent[1])
        assertEquals(Screen.Teacher, vm(signedIn = false, store).screen.value)
        vm.leaveAll()
        // The app opens on their tab from now on, and knows their number.
        entry { it.who == "01700000000" && it.password.isEmpty() }
        assertEquals(false, store.teacher)
        assertEquals("learn/logout {}", sent.last())
    }

    @Test fun `a teacher whose sign-in ran out signs in again, and another one sees nothing of theirs`() = runBlocking {
        staffRoom(mutableListOf()) { _, _ -> MockResponse(code = 401) }
        val store = MemoryLearnStore().apply {
            teacher = true
            owner = "01700000000"
            keep("teacher/learn", Sheet("""{"page":"teacher.today","name":"Kept"}"""))
        }
        val vm = vm(signedIn = false, store)
        val s = withTimeout(5000) { vm.screen.first { it is Screen.TeacherEntry } } as Screen.TeacherEntry
        assertEquals("01700000000", s.who)
        assertTrue(s.error != null)
        vm.onTeacher { it.copy(who = "T-2", password = "office") }
        vm.teacherLogin()
        withTimeout(5000) { vm.screen.first { (it as? Screen.TeacherEntry)?.first == true } }
        vm.onTeacher { it.copy(new = "my own words", again = "my own words") }
        vm.teacherLogin()
        withTimeout(5000) { while (store.owner != "T-2") delay(20) }
        assertEquals(emptyMap<String, Sheet>(), store.pages)
    }

    @Test fun `staff sign in with a password and a code, and are out when the website says so`() = runBlocking<Unit> {
        val sent = java.util.concurrent.CopyOnWriteArrayList<String>()
        var out = false
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/web/")
                val body = request.body?.utf8().orEmpty()
                val cookie = request.headers["Cookie"]
                if (request.method != "GET") sent += "$path $body ${request.headers["X-CSRF-TOKEN"]}"
                fun to(page: String, cookie: String) = MockResponse(body = """{"to":"$page"}""", headers = Headers.headersOf("Set-Cookie", "s=$cookie; path=/"))
                return when {
                    path.startsWith("app-api") -> MockResponse(body = """{"login":{"password":true}}""")
                    path == "staff/app/door" -> MockResponse(body = """{"page":"office.door","open":true,"csrf":"d$cookie"}""")
                    path == "staff/login" -> if ("good" in body) to("staff/login/code", "half") else MockResponse(code = 422, body = """{"errors":{"email":["Not right."]}}""")
                    path == "staff/login/code" -> if ("123456" in body) to("staff", "in") else MockResponse(code = 422, body = """{"errors":{"code":["Wrong code."]}}""")
                    cookie != "s=in" || out -> MockResponse(code = 401, body = "{}")
                    path == "staff/app" -> MockResponse(body = """{"page":"office.home","name":"Sample","csrf":"h"}""")
                    path == "staff/app/notice/new" && request.method == "GET" -> MockResponse(body = """{"page":"office.form","csrf":"h"}""")
                    else -> MockResponse(body = """{"ok":"Saved.","to":"staff/app/notice"}""")
                }
            }
        }
        val api = ApiClient(server.url("/web/app-api").toString())
        val kept = MemoryOfficeStore()
        val client = LearnClient(server.url("/web").toString().trimEnd('/'), jar = { phone })
        val vm = AppViewModel(api, Auth(api, MemorySessionStore(null)), 1, officeLearn = client, officeStore = kept).also { started += it }
        suspend fun entry(done: (Screen.OfficeEntry) -> Boolean) = withTimeout(5000) { vm.screen.first { it is Screen.OfficeEntry && done(it) } }
        withTimeout(5000) { vm.screen.first { it is Screen.Password || it is Screen.Phone } }
        vm.turnTo(Role.Staff)
        vm.onOffice { it.copy(email = " staff@example.com ", password = "bad") }
        vm.officeLogin()
        entry { it.error == "Not right." && !it.busy }
        vm.onOffice { it.copy(password = "good") }
        vm.officeLogin()
        entry { it.codeToo && it.password.isEmpty() }
        vm.onOffice { it.copy(code = "000000") }
        vm.officeLogin()
        entry { it.error == "Wrong code." && it.codeToo && it.code.isEmpty() }
        vm.onOffice { it.copy(code = "১২৩৪৫৬") }
        vm.officeLogin()
        withTimeout(5000) { vm.screen.first { it == Screen.Office } }
        assertEquals("""staff/login {"email":"staff@example.com","password":"good"} dnull""", sent[1])
        val office = vm.office!!
        assertEquals("office.home", office.leaf("staff/app").sheet!!.frame.page)
        // Its addresses have no other language.
        Tongue.turn(true)
        try {
            office.go("staff/app/notice/new")
            office.leaf("staff/app/notice/new")
            office.send("staff/app/notice/new")
            withTimeout(5000) { office.said.first { it == "Saved." } }
        } finally {
            Tongue.turn(false)
        }
        assertEquals("staff/app/notice/new {} h", sent.last())
        out = true
        office.go("staff/app/notice")
        entry { it.error != null && !it.codeToo && it.email == "staff@example.com" }
    }

    /** A teacher's pages, signed in already. [answer]: to what is sent. */
    private fun staff(scope: kotlinx.coroutines.CoroutineScope, store: MemoryLearnStore, there: () -> Boolean = { true }, answer: (RecordedRequest) -> MockResponse): Academic {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = if (request.method == "GET") MockResponse(body = """{"page":"teacher.observe","csrf":"c"}""") else answer(request)
        }
        val http = okhttp3.OkHttpClient.Builder().addInterceptor { if (there() || it.request().method == "GET") it.proceed(it.request()) else throw java.io.IOException("away") }.build()
        return Academic(scope, LearnClient(server.url("/web").toString(), http = http), store, { "teacher" }, null, {}, { 1L })
    }

    @Test fun `points given without internet wait on the phone and go when it is back`() = runBlocking {
        val sent = java.util.concurrent.CopyOnWriteArrayList<String>()
        var there = false
        val store = MemoryLearnStore()
        val scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default + kotlinx.coroutines.Job())
        val lms = staff(scope, store, { there }) { r ->
            sent += r.url.encodedPath.substringAfter("observe/") + " " + r.body!!.utf8()
            MockResponse(code = 204)
        }
        fun points(n: Int) = JsonObject(mapOf("points" to JsonPrimitive(n)))
        suspend fun give(path: String, n: Int) {
            var done = false
            lms.give(path, points(n)) { done = true }
            withTimeout(5000) { while (!done || path in lms.busy.value) delay(10) }
        }
        give("learn/teaching/observe/3/9", 1)
        // The same class again: only the newer points stay. Classes not written by the trainee are each their own.
        give("learn/teaching/observe/3/9", 2)
        give("learn/teaching/observe/3", 3)
        give("learn/teaching/observe/3", 4)
        assertEquals(listOf(2, 3, 4), store.later.map { it.fields.getValue("points").toString().toInt() })
        lms.forget()
        there = true
        lms.giveLater()
        withTimeout(5000) { lms.later.first { it != null && it.isEmpty() } }
        assertEquals(listOf("3/9 {\"points\":2}", "3 {\"points\":3}", "3 {\"points\":4}"), sent)
        // It is written down a moment after it is said.
        withTimeout(5000) { while (store.later.isNotEmpty()) delay(10) }
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test fun `a quiz taken once more begins anew`() = runBlocking {
        val scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default + kotlinx.coroutines.Job())
        val lms = staff(scope, MemoryLearnStore()) { MockResponse(code = 204) }
        val exam = bd.edu.ittc.my.learn.Exam(attempt = 7)
        val first = lms.answering("learn/quizzes/3", exam, bd.edu.ittc.my.learn.Leaf(at = 0))
        first.finish()
        // The clock here always says 1.
        withTimeout(5000) { while (lms.answering("learn/quizzes/3", exam, bd.edu.ittc.my.learn.Leaf(at = 2)) === first) delay(10) }
        val again = lms.answering("learn/quizzes/3", exam, bd.edu.ittc.my.learn.Leaf(at = 2))
        assertEquals(false, again.ending.value)
        assertTrue(again === lms.answering("learn/quizzes/3", exam, bd.edu.ittc.my.learn.Leaf(at = 2)))
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test fun `points the website refuses do not wait for ever`() = runBlocking {
        val store = MemoryLearnStore().apply { later = listOf(Later(1, "learn/teaching/observe/3/9", JsonObject(emptyMap()))) }
        val scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default + kotlinx.coroutines.Job())
        val lms = staff(scope, store) { MockResponse(code = 422, body = """{"message":"m","errors":{"points":["Points are missing."]}}""") }
        lms.giveLater()
        withTimeout(5000) { lms.later.first { it != null && it.isEmpty() } }
        assertTrue(withTimeout(5000) { lms.said.first { it != null } }!!.endsWith("Points are missing."))
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test fun `a class of the repository is a part of its subject's page`() = runBlocking {
        listOf("teachers", "teachers?q=memory", "teachers/5", "teachers/5?class=3", "teachers/edit/files/3").forEach { assertTrue(it, bd.edu.ittc.my.learn.isDrawn(it)) }
        listOf("teachers/login", "teachers/file/3", "teachers/class/3", "teachers/5/../x").forEach { assertEquals(it, false, bd.edu.ittc.my.learn.isDrawn(it)) }
        val store = MemoryLearnStore()
        val asked = java.util.concurrent.CopyOnWriteArrayList<String>()
        val scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default + kotlinx.coroutines.Job())
        val lms = staff(scope, store) { MockResponse() }
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                asked += request.url.toString().substringAfter("/web/")
                return MockResponse(body = """{"page":"repo.subject","id":5,"classes":[{"id":3,"n":"1","items":[{"id":7,"file":{"id":9,"url":"u"}}]}]}""")
            }
        }
        lms.go("teachers/5?class=3")
        assertEquals("teachers/5?class=3", lms.open.value.last())
        val leaf = withTimeout(5000) { lms.leaves.first { it["teachers/5"]?.sheet != null } }.getValue("teachers/5")
        assertEquals(9, leaf.sheet!!.read(bd.edu.ittc.my.learn.Classes.serializer()).classes.single().items.single().file!!.id)
        assertEquals(listOf("teachers/5"), asked)
        // Its classes open without internet from the one page kept.
        withTimeout(5000) { while (store.pages.isEmpty()) delay(10) }
        assertEquals(setOf("teacher/teachers/5"), store.pages.keys.toSet())
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test fun `many files go one by one and those that went are told`() = runBlocking {
        val bodies = java.util.concurrent.CopyOnWriteArrayList<String>()
        val scope = kotlinx.coroutines.CoroutineScope(Dispatchers.Default + kotlinx.coroutines.Job())
        val lms = staff(scope, MemoryLearnStore()) { r ->
            bodies += r.body!!.utf8()
            if (bodies.size == 3) MockResponse(code = 422, body = """{"message":"m","errors":{"files":["Too large."]}}""") else MockResponse(body = """{"ok":"3 files added.","to":"teachers/5?class=3"}""")
        }
        val files = List(3) { i -> "files[$i]" to java.io.File.createTempFile("file$i", ".pdf").apply { writeText("%PDF-$i"); deleteOnExit() } }
        val went = java.util.concurrent.CopyOnWriteArrayList<java.io.File>()
        var problem: String? = null
        lms.send("teachers/class/3/files", JsonObject(mapOf("count" to JsonPrimitive(3))), files = files, sent = { went += it }, failed = { problem = it })
        withTimeout(5000) { while (problem == null) delay(10) }
        assertEquals("Too large.", problem)
        assertEquals(files.take(2).map { it.second }, went)
        bodies.forEachIndexed { i, body -> assertTrue(body, body.contains("files[$i]") && body.contains("%PDF-$i") && !body.contains("%PDF-${(i + 1) % 3}") && body.contains("name=\"count\"")) }
        scope.coroutineContext.job.cancelAndJoin()
    }

    @Test fun `with a file a form's lists go as the website reads them`() = runBlocking {
        val fields = kotlinx.serialization.json.Json.parseToJsonElement("""{"rubric":[["Aim",5],["Method","5"]],"marks":{"7":{"mid":"8"}},"none":null}""") as JsonObject
        assertEquals(listOf("rubric[0][0]" to "Aim", "rubric[0][1]" to "5", "rubric[1][0]" to "Method", "rubric[1][1]" to "5", "marks[7][mid]" to "8"), flat(fields))
    }

    @Test fun `a form sends what is seen, in the website's words`() {
        val fields = listOf(
            Form.Field("text", "title", value = "Old"),
            Form.Field("number", "points", value = "10"),
            Form.Field("check", "hidden", value = "1"),
            Form.Field("file", "file"),
            Form.Field("points", "rubric", rows = listOf(listOf("Aim", "5"))),
            Form.Field("answers", "options", value = "1", rows = listOf(listOf("A"), listOf("B"))),
            Form.Field("pick", "questions", picked = listOf(3, 4)),
        )
        val typed = mapOf("title" to " New ", "points" to "২০", "rubric[1][0]" to "Method", "rubric[1][1]" to "৫", "rubric.count" to "2", "options" to "0", "questions" to "4,5")
        assertEquals(
            """{"title":"New","points":"20","hidden":"1","rubric":[["Aim","5"],["Method","5"]],"options":["A","B","",""],"right":"0","questions":[4,5]}""",
            bd.edu.ittc.my.ui.bodyOf(fields, typed::get).toString(),
        )
        assertEquals("""[{"f":4,"p":0,"x":0.5,"y":0.25,"k":"ok","t":""}]""", bd.edu.ittc.my.ui.pinsText(listOf(Pin(4, 0, 0.5f, 0.25f, "ok", ""))))
        // Late: 10% off, in halves.
        assertEquals(13.5, bd.edu.ittc.my.ui.sumOf(listOf(8.0, null, 7.0), 10.0), 0.0)
    }

    @Test fun `a teacher's pages are the app's own`() {
        listOf("learn/work/edit", "learn/work/edit/4", "learn/work/paper/9", "learn/quizzes/edit?subject=2", "learn/quizzes/bank", "learn/quizzes/bank/2", "learn/quizzes/bank/2/7", "learn/subjects/2/edit-lesson", "learn/subjects/2/edit-material/8?lesson=1", "learn/attendance/5/2026-12-23", "learn/routine/5/2026-12-23", "learn/teaching/portfolio", "learn/teaching/portfolio/3", "learn/teaching/observe/3", "learn/teaching/observe/3/9").forEach { assertTrue(it, isDrawn(it)) }
    }

    @Test fun `common questions, a whole notice and the result sheet`() {
        listOf("learn/questions/common", "learn/notices/5", "learn/marks/sheet").forEach { assertTrue(it, isDrawn(it)) }
        assertTrue(!isDrawn("learn/notices/5/file"))
        val all = bd.edu.ittc.my.learn.Sheet("""{"page":"faqs","groups":[{"title":"All","rows":[{"id":1,"title":"Where is the Routine?","text":"In the notices."},{"id":2,"title":"Which book?","text":"The list."}]},{"title":"Skills","rows":[{"id":3,"title":"When?","text":"See the ROUTINE."}]}]}""").read(bd.edu.ittc.my.learn.Common.serializer())
        assertEquals(listOf(1L, 3L), all.with("routine").flatMap { it.rows }.map { it.id })
        assertEquals(all.groups, all.with(""))
        assertEquals(emptyList<Any>(), all.with("nowhere"))
        // One that was taken back says so.
        val gone = bd.edu.ittc.my.learn.Sheet("""{"ok":null,"notice":"This notice is not here any more.","to":"learn/notices"}""")
        assertEquals("This notice is not here any more.", gone.read(bd.edu.ittc.my.learn.Notified.serializer()).notice)
        val sheet = bd.edu.ittc.my.learn.Sheet("""{"page":"sheet","parts":1,"head":[{"name":"Mid-term","most":"30"},{"name":"Total","most":"100"},{"name":"Grade","most":null}],"rows":[{"name":"Skills","cells":["20","75","A"],"bad":false,"wait":null},{"name":"History","cells":[],"bad":false,"wait":"Not published yet"}]}""").read(bd.edu.ittc.my.learn.ResultSheet.serializer())
        assertEquals(listOf("75", null), sheet.rows.map { it.cells.getOrNull(sheet.parts) })
    }
}
