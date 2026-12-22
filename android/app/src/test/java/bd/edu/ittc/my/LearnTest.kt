package bd.edu.ittc.my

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

    @Test fun `a pressed notification opens its page`() = runBlocking {
        answers { MockResponse(body = "{\"open\":true,\"start\":\"https://college.test/t\",\"news\":[{\"id\":3,\"text\":\"x\",\"url\":\"y\"}],\"newest\":3}") }
        val store = MemoryLearnStore()
        val vm = vm(signedIn = true, store)
        // The app has just been started by it: the LMS is not known to be open yet.
        vm.openNews("learn/work/3")
        assertEquals("https://college.test/t?to=learn%2Fwork%2F3", withTimeout(5000) { vm.learnDoor() }.first)
        val home = vm.screen.value as Screen.Home
        assertEquals(Page.Learn, home.page)
        assertEquals("learn/work/3", vm.learnAt)
        assertEquals(1, vm.learnTurn.value)
        assertTrue(store.watching)
        vm.openNews("learn/routine")
        assertEquals("learn/routine" to 2, vm.learnAt to vm.learnTurn.value)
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
        val tokens = mutableListOf<String?>()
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
        vm.learnAt = "learn/work"
        assertEquals("https://college.test/t?to=learn%2Fwork" to null, withTimeout(5000) { vm.learnDoor() })
        assertEquals(listOf("Bearer access", "Bearer fresh"), tokens.take(2))
        assertTrue((vm.screen.value as Screen.Home).learn)
        vm.showPage(Page.Learn)
        vm.showFees()
        assertEquals(Page.Fees, (vm.screen.value as Screen.Home).page)
    }

    @Test fun `a closed LMS is not in the menu`() = runBlocking {
        answers { MockResponse(body = """{"open":false}""") }
        val vm = vm(signedIn = true)
        assertNull(withTimeout(5000) { vm.learnDoor() }.first)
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
