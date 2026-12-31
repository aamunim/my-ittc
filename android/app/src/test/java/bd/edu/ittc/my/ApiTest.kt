package bd.edu.ittc.my

import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.MemorySessionStore
import bd.edu.ittc.my.session.SignedOut
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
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

    @Test fun theInstitute() = runTest {
        answer(200, """{"login":{"password":true,"otp":true},"institution":{"name_bn":"টেস্ট","name_en":"Test Institute","profile_hash":"h1"}}""")
        assertEquals("h1", api.config().institution.profileHash)
        server.takeRequest()
        answer(200, """{"institution":{"name_bn":"টেস্ট","name_en":"Test Institute","address":"Somewhere","logo":null,"new":1}}""")
        val p = api.institution()
        assertEquals("Somewhere", p.address)
        assertNull(p.logo)
        assertEquals("/functions/v1/app-api/v1/institution", server.takeRequest().url.encodedPath)
    }

    @Test fun payingAndReceipts() = runTest {
        answer(200, """{"checkout_url":"https://pay.invalid/c/1","tran_id":"ITTC1"}""")
        val started = api.pay("a1", "s1", 2000.0, "i2")
        assertEquals("ITTC1", started.tranId)
        val pay = server.takeRequest()
        assertEquals("/functions/v1/app-api/v1/students/s1/pay", pay.url.encodedPath)
        val body = pay.body!!.utf8()
        assertTrue(body.contains("\"amount\":2000"))
        assertTrue(body.contains("\"installment_id\":\"i2\""))

        answer(200, """{"checkout_url":"https://pay.invalid/c/2","tran_id":"ITTC2"}""")
        api.pay("a1", "s1", 1000.5, null)
        val second = server.takeRequest().body!!.utf8()
        assertTrue(second.contains("1000.5"))
        assertTrue(!second.contains("installment_id"))

        answer(200, """{"payment":{"tran_id":"ITTC1","amount":2000,"charge":31,"status":"paid","receipt_no":"R-1"}}""")
        val p = api.payment("a1", "ITTC1")
        assertEquals("paid", p.status)
        assertEquals("R-1", p.receiptNo)
        assertEquals("/functions/v1/app-api/v1/payments/ITTC1", server.takeRequest().url.encodedPath)

        answer(200, """{"receipts":[{"id":"r1","receipt_no":"R-1","kind":"payment","amount":2000,"method":"online",
            "received_at":"2027-02-05T10:24:00+06:00","cancelled":false,"verify_url":null,
            "lines":[{"label":"Installment 2","fee_head":"Tuition fee","amount":2000}]}]}""")
        val r = api.receipts("a1", "s1").receipts.single()
        assertEquals("R-1", r.receiptNo)
        assertNull(r.verifyUrl)
        assertEquals("Tuition fee", r.lines.single().feeHead)
        assertEquals("/functions/v1/app-api/v1/students/s1/receipts", server.takeRequest().url.encodedPath)
    }

    @Test fun errorsHaveEnglishText() = runTest {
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

    @Test fun aServerThatCannotRefreshNowDoesNotSignOut() = runTest {
        val store = MemorySessionStore(Session("old", "r1", expiresAt = 30))
        val auth = Auth(api, store, now = { 0 })
        answer(503, """{"error":{"code":"unavailable","message":"সার্ভারে সমস্যা হচ্ছে।"}}""")
        try {
            auth.call { api.me(it) }
            fail()
        } catch (e: ApiException) {
            assertEquals("unavailable", e.code)
        }
        assertEquals("r1", store.load()!!.refreshToken)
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

    @Test fun readsProfileCardStatementAndLateFees() = runTest {
        answer(200, """{"profile":{"id":"s1","student_code":"ST-1","full_name":"Test Student","session":"2026-27","photo":"abc"}}""")
        val p = api.profile("t", "s1")
        assertEquals("2026-27", p.session)
        assertEquals("abc", p.photo)
        assertEquals("/functions/v1/app-api/v1/students/s1/profile", server.takeRequest().target)

        answer(200, """{"card":{"status":"valid","serial":1,"verify_url":"https://pay.example.com/c/abc","color":"#112233"}}""")
        val c = api.idCard("t", "s1")
        assertEquals("valid", c.status)
        assertEquals("https://pay.example.com/c/abc", c.verifyUrl)
        assertEquals("/functions/v1/app-api/v1/students/s1/id-card", server.takeRequest().target)

        answer(200, """{"totals":{"charged":5000,"discounted":0,"paid":3000,"balance":2000},
            "lines":[{"date":"2027-01-01","kind":"charge","debit":5000,"credit":0,"balance":5000}]}""")
        val st = api.statement("t", "s1")
        assertEquals(2000.0, st.totals!!.balance, 0.0)
        assertEquals(1, st.lines.size)
        server.takeRequest()

        answer(200, """{"student":{"id":"s1","student_code":"ST-1","full_name":"Test Student"},"today":"2027-01-10",
            "late_fees":[{"installment_id":"i1","amount":200,"from":"2027-01-16"}]}""")
        val f = api.fees("t", "s1")
        assertEquals("2027-01-10", f.today)
        assertEquals("i1", f.lateFees.single().installmentId)
    }

    @Test fun photoIsBytesOrNull() = runTest {
        server.enqueue(MockResponse.Builder().code(200).body(okio.Buffer().write(byteArrayOf(1, 2, 3))).addHeader("Content-Type", "image/jpeg").build())
        assertEquals(3, api.photo("t", "s1")!!.size)
        answer(404, """{"error":{"code":"not_found","message":"x"}}""")
        assertNull(api.photo("t", "s1"))
        answer(401, """{"error":{"code":"unauthorized","message":"x"}}""")
        try {
            api.photo("t", "s1")
            fail("expected unauthorized")
        } catch (e: ApiException) {
            assertEquals("unauthorized", e.code)
        }
    }

    @Test fun `signing out stands although a new token comes after it`() = runBlocking {
        val asked = CompletableDeferred<Unit>()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (!request.url.encodedPath.endsWith("/refresh")) return MockResponse(body = "{}")
                asked.complete(Unit)
                Thread.sleep(300)
                return MockResponse(body = "{\"session\":{\"access_token\":\"a2\",\"refresh_token\":\"r2\",\"expires_in\":3600,\"expires_at\":99999999999}}")
            }
        }
        val auth = Auth(api, MemorySessionStore(Session("a1", "r1", 5)))
        val call = async(Dispatchers.IO) { runCatching { auth.call { it } } }
        asked.await()
        auth.signOut()
        assertTrue(call.await().exceptionOrNull() is SignedOut)
        assertEquals(false, auth.signedIn)
    }
}
