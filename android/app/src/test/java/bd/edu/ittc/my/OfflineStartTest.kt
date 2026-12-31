package bd.edu.ittc.my

import androidx.lifecycle.viewModelScope
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.api.Totals
import bd.edu.ittc.my.brand.dialLink
import bd.edu.ittc.my.brand.webLink
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.MemorySnapshotStore
import bd.edu.ittc.my.session.Snapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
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

/** Starting from the copy kept on the phone. */
@OptIn(ExperimentalCoroutinesApi::class)
class OfflineStartTest {
    private val server = MockWebServer()
    private val student = Student(id = "s1", studentCode = "R-1", fullName = "Test Student")
    private val kept = Snapshot(students = listOf(student), studentId = "s1", fees = Fees(student, Totals(payable = 500.0)), feesAt = 1000)
    private val started = mutableListOf<AppViewModel>()
    private val session = Session("access", "refresh", Long.MAX_VALUE / 2)

    @Before fun setUp() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        server.start()
    }

    @After fun tearDown() {
        // Nothing may still be on Main when it is put back.
        runBlocking { started.forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } }
        server.close()
        Dispatchers.resetMain()
    }

    private fun vm(sessions: MemorySessionStore, offline: MemorySnapshotStore): AppViewModel {
        val api = ApiClient(server.url("/app-api").toString().trimEnd('/'))
        return AppViewModel(api, Auth(api, sessions), versionCode = 1, offline = offline).also { started += it }
    }

    private fun serve(answers: (String) -> Pair<Int, String>) {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val (code, body) = answers(request.url.encodedPath.removePrefix("/app-api"))
                return MockResponse.Builder().code(code).body(body).build()
            }
        }
    }

    /** The copy is saved just after the screen changes, on another thread here: wait for it. */
    private suspend fun savedPayable(offline: MemorySnapshotStore, want: Double) = withTimeout(5000) {
        while (offline.load()?.fees?.totals?.payable != want) delay(10)
    }

    private val down: (String) -> Pair<Int, String> = { 503 to """{"error":{"code":"unavailable"}}""" }

    @Test fun showsTheKeptCopyAtOnceAndDoesNotPayFromIt() = runBlocking {
        serve(down)
        val vm = vm(MemorySessionStore(session), MemorySnapshotStore(kept))

        val home = withTimeout(5000) { vm.screen.first { it is Screen.Home && !it.loading } as Screen.Home }
        assertEquals(500.0, home.fees!!.totals.payable, 0.0)
        assertTrue(home.stale)
        vm.openPay()
        assertTrue(vm.screen.value is Screen.Home)
    }

    @Test fun oneRequestReplacesTheCopy() = runBlocking {
        val asked = java.util.concurrent.CopyOnWriteArrayList<String>()
        serve { path ->
            asked += path
            when (path) {
                "/v1/home" -> 200 to """{"config":{"min_version":1,"login":{"password":true,"otp":false}},"students":[{"id":"s1","student_code":"R-1","full_name":"Test Student"}],"student_id":"s1","fees":{"student":{"id":"s1","student_code":"R-1","full_name":"Test Student"},"totals":{"payable":0}},"profile":null,"card":{"status":"valid"},"helplines":[{"title":"Principal","phone":"01700000000"}]}"""
                else -> 503 to """{"error":{"code":"unavailable"}}"""
            }
        }
        val offline = MemorySnapshotStore(kept)
        val vm = vm(MemorySessionStore(session), offline)

        val home = withTimeout(5000) { vm.screen.first { it is Screen.Home && !it.stale && !it.loading } as Screen.Home }
        assertEquals("valid", home.card!!.status)
        assertEquals("Principal", home.helplines.single().title)
        savedPayable(offline, 0.0)
        assertEquals("01700000000", offline.load()!!.helplines.single().phone)
        // Nothing else was asked: not the config, the students or the fees on their own.
        assertEquals(listOf("/v1/home"), asked.filter { it != "/v1/institution" })
    }

    @Test fun aServerWithoutHomeIsAskedPartByPart() = runBlocking {
        serve { path ->
            when (path) {
                "/v1/config" -> 200 to """{"min_version":1,"login":{"password":true,"otp":false}}"""
                "/v1/me" -> 200 to """{"students":[{"id":"s1","student_code":"R-1","full_name":"Test Student"}]}"""
                "/v1/students/s1/fees" -> 200 to """{"student":{"id":"s1","student_code":"R-1","full_name":"Test Student"},"totals":{"payable":0}}"""
                "/v1/home" -> 404 to """{"error":{"code":"not_found"}}"""
                else -> 503 to """{"error":{"code":"unavailable"}}"""
            }
        }
        val offline = MemorySnapshotStore(kept)
        val vm = vm(MemorySessionStore(session), offline)

        withTimeout(5000) { vm.screen.first { it is Screen.Home && !it.stale && !it.loading } }
        savedPayable(offline, 0.0)
    }

    @Test fun aCopyWithoutFeesStopsWaitingWhenTheServerIsDown() = runBlocking {
        serve(down)
        val vm = vm(MemorySessionStore(session), MemorySnapshotStore(kept.copy(fees = null)))

        val home = withTimeout(5000) { vm.screen.first { it is Screen.Home && !it.loading } as Screen.Home }
        assertNull(home.fees)
        assertTrue(home.error != null)
    }

    @Test fun signingOutRemovesTheCopy() = runBlocking {
        serve(down)
        val offline = MemorySnapshotStore(kept)
        val vm = vm(MemorySessionStore(session), offline)

        vm.signOut()
        withTimeout(5000) { vm.screen.first { it is Screen.Phone || it is Screen.Password } }
        assertNull(offline.load())
    }

    @Test fun signingOutDoesNotWaitForASlowServer() = runBlocking {
        val told = java.util.concurrent.CountDownLatch(1)
        serve { path ->
            if (path == "/v1/auth/logout") {
                told.countDown()
                Thread.sleep(3000)
            }
            down(path)
        }
        val sessions = MemorySessionStore(session)
        val vm = vm(sessions, MemorySnapshotStore(kept))
        withTimeout(5000) { vm.screen.first { it is Screen.Home && !it.loading } }

        vm.signOut()
        assertTrue(vm.screen.value !is Screen.Home)
        assertNull(sessions.load())
        assertTrue(told.await(5, java.util.concurrent.TimeUnit.SECONDS))
    }

    @Test fun aCopyWithoutASessionIsDropped() = runBlocking {
        serve { path -> if (path == "/v1/config") 200 to """{"min_version":1}""" else 503 to "" }
        val offline = MemorySnapshotStore(kept)
        val vm = vm(MemorySessionStore(), offline)

        withTimeout(5000) { vm.screen.first { it is Screen.Phone || it is Screen.Password } }
        assertNull(offline.load())
    }

    @Test fun theOfficesLinks() {
        assertEquals("https://www.example.edu", webLink(" http://www.example.edu/ "))
        assertNull(webLink("not a web address"))
        assertEquals("tel:01700000000", dialLink("01700-000000, 01800-000000"))
        assertEquals("tel:+8801700000000", dialLink("+880 ১৭০০ ০০০০০০"))
        assertNull(dialLink("n/a"))
    }
}
