package bd.edu.ittc.my

import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.SignedOut
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class ApiTest {
    private lateinit var server: MockWebServer
    private lateinit var api: ApiClient

    @Before fun setUp() {
        server = MockWebServer()
        server.start()
        api = ApiClient(server.url("/functions/v1/app-api").toString().trimEnd('/'))
    }

    @After fun tearDown() = server.close()

    private fun answer(status: Int, body: String) =
        server.enqueue(MockResponse.Builder().code(status).body(body).addHeader("Content-Type", "application/json").build())

    @Test fun readsAnswersAndIgnoresNewFields() = runTest {
        answer(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"expires_at":99,"token_type":"bearer","new":1},
            "students":[{"id":"s1","student_code":"ST-1","full_name":"Test Student","later":"x"}]}""")
        val signed = api.verifyCode("01711000001", "123456")
        assertEquals("a1", signed.session.accessToken)
        assertEquals("ST-1", signed.students[0].studentCode)
        val sent = server.takeRequest()
        assertEquals("/functions/v1/app-api/v1/auth/otp/verify", sent.url.encodedPath)
        assertTrue(sent.body!!.utf8().contains("\"code\":\"123456\""))
    }

    @Test fun passwordLoginAndConfig() = runTest {
        answer(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"expires_at":99},
            "must_change_password":true,"students":[]}""")
        val signed = api.passwordLogin("ITTC-1", "Abcd-2345")
        assertTrue(signed.mustChangePassword)
        val sent = server.takeRequest()
        assertEquals("/functions/v1/app-api/v1/auth/password/login", sent.url.encodedPath)
        assertTrue(sent.body!!.utf8().contains("\"roll\":\"ITTC-1\""))

        answer(200, """{"session":{"access_token":"a2","refresh_token":"r2","expires_in":3600,"expires_at":99},"students":[]}""")
        assertEquals("a2", api.changePassword("a1", "Abcd-2345", "my-own-pass").session.accessToken)
        val change = server.takeRequest()
        assertEquals("/functions/v1/app-api/v1/auth/password/change", change.url.encodedPath)
        assertEquals("Bearer a1", change.headers["Authorization"])
        assertTrue(change.body!!.utf8().contains("\"new_password\":\"my-own-pass\""))

        answer(200, """{"login":{"password":true,"otp":false}}""")
        val config = api.config()
        assertTrue(config.login.password)
        assertEquals(false, config.login.otp)
        answer(200, """{}""")
        val old = api.config()
        assertEquals(false, old.login.password)
        assertTrue(old.login.otp)
    }

    @Test fun errorsCarryTheApisBanglaMessage() = runTest {
        answer(429, """{"error":{"code":"too_many_requests","message":"অনেকবার চেষ্টা হয়েছে।","retry_after":60}}""")
        try {
            api.requestCode("01711000001")
            fail()
        } catch (e: ApiException) {
            assertEquals("too_many_requests", e.code)
            assertEquals("Too many tries. Try again in 60 seconds.", e.message)
            assertEquals(60, e.retryAfter)
        }
    }

    @Test fun anUnreadableErrorStillHasAMessage() = runTest {
        answer(502, "<html>bad gateway</html>")
        try {
            api.config()
            fail()
        } catch (e: ApiException) {
            assertEquals("failed", e.code)
            assertTrue(e.message.isNotBlank())
        }
    }

    @Test fun noNetwork() = runTest {
        server.close()
        try {
            api.config()
            fail()
        } catch (e: ApiException) {
            assertEquals(NO_NETWORK, e.code)
        }
    }

    @Test fun unauthorizedRefreshesOnceAndRetries() = runTest {
        val store = MemorySessionStore(Session("old", "r1", expiresAt = 10_000))
        val auth = Auth(api, store, now = { 0 })
        answer(401, """{"error":{"code":"unauthorized","message":"আবার লগইন করুন।"}}""")
        answer(200, """{"session":{"access_token":"new","refresh_token":"r2","expires_at":20000}}""")
        answer(200, """{"students":[]}""")
        auth.call { api.me(it) }
        assertEquals("Bearer old", server.takeRequest().headers["Authorization"])
        assertTrue(server.takeRequest().body!!.utf8().contains("r1"))
        assertEquals("Bearer new", server.takeRequest().headers["Authorization"])
        assertEquals("r2", store.load()!!.refreshToken)
    }

    @Test fun anExpiringTokenIsRefreshedFirst() = runTest {
        val store = MemorySessionStore(Session("old", "r1", expiresAt = 30))
        val auth = Auth(api, store, now = { 0 })
        answer(200, """{"session":{"access_token":"new","refresh_token":"r2","expires_at":20000}}""")
        answer(200, """{"students":[]}""")
        auth.call { api.me(it) }
        assertTrue(server.takeRequest().url.encodedPath.endsWith("/v1/auth/refresh"))
        assertEquals("Bearer new", server.takeRequest().headers["Authorization"])
    }

    @Test fun aDeadRefreshTokenSignsOut() = runTest {
        val store = MemorySessionStore(Session("old", "r1", expiresAt = 30))
        val auth = Auth(api, store, now = { 0 })
        answer(401, """{"error":{"code":"unauthorized","message":"আবার লগইন করুন।"}}""")
        try {
            auth.call { api.me(it) }
            fail()
        } catch (_: SignedOut) {
            assertNull(store.load())
        }
    }
}
