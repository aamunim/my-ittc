package bd.edu.ittc.my.api

import bd.edu.ittc.my.head.Drafts
import bd.edu.ittc.my.head.HeadAnswer
import bd.edu.ittc.my.head.HeadVoice
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import bd.edu.ittc.my.head.HeadSignedIn
import java.io.IOException
import java.util.concurrent.TimeUnit

/** An error from the API (or no network), with its English text for the screen (Errors.kt). */
/** [words]: what the website itself said is wrong. */
class ApiException(val code: String, val retryAfter: Int? = null, words: String? = null) : Exception(words ?: errorText(code, retryAfter)) {
    override val message: String get() = super.message ?: ""
}

const val NO_NETWORK = "network"

/**
 * The only way the app talks to anything: the MY ITTC API (docs/app-api.md). It never reaches a
 * database. [baseUrl] is BuildConfig.API_URL, e.g. https://<ref>.supabase.co/functions/v1/app-api.
 */
class ApiClient(
    private val baseUrl: String,
    private val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build(),
) {
    val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    suspend fun config(): AppConfig = get("/v1/config", null)

    suspend fun institution(): InstitutionProfile = get<InstitutionAnswer>("/v1/institution", null).institution

    suspend fun requestCode(phone: String): OtpSent =
        post("/v1/auth/otp/request", null, obj("phone" to phone))

    suspend fun verifyCode(phone: String, code: String): SignedIn =
        post("/v1/auth/otp/verify", null, obj("phone" to phone, "code" to code))

    suspend fun passwordLogin(roll: String, password: String): PasswordSignedIn =
        post("/v1/auth/password/login", null, obj("roll" to roll, "password" to password))

    /** A new session comes back: keep it, the old one is ended. */
    suspend fun changePassword(token: String, current: String, new: String): SignedIn =
        post("/v1/auth/password/change", token, obj("current_password" to current, "new_password" to new))

    suspend fun refresh(refreshToken: String): Refreshed =
        post("/v1/auth/refresh", null, obj("refresh_token" to refreshToken))

    suspend fun logout(token: String) {
        runCatching { post<JsonObject>("/v1/auth/logout", token, JsonObject(emptyMap())) }
    }

    suspend fun me(token: String): Me = get("/v1/me", token)

    /** [studentId] is the student shown last, if any. */
    suspend fun home(token: String, studentId: String?): HomeData =
        get("/v1/home" + if (studentId == null) "" else "?student=${java.net.URLEncoder.encode(studentId, "UTF-8")}", token)

    suspend fun helplines(token: String): List<Helpline> = get<Helplines>("/v1/helplines", token).helplines

    suspend fun fees(token: String, studentId: String): Fees = get("/v1/students/$studentId/fees", token)

    suspend fun receipts(token: String, studentId: String): Receipts = get("/v1/students/$studentId/receipts", token)

    suspend fun payments(token: String, studentId: String): Payments = get("/v1/students/$studentId/payments", token)

    suspend fun profile(token: String, studentId: String): Profile =
        get<ProfileAnswer>("/v1/students/$studentId/profile", token).profile

    suspend fun idCard(token: String, studentId: String): IdCardInfo =
        get<CardAnswer>("/v1/students/$studentId/id-card", token).card

    suspend fun statement(token: String, studentId: String): Statement = get("/v1/students/$studentId/statement", token)

    suspend fun exams(token: String, studentId: String): List<Exam> = get<Exams>("/v1/students/$studentId/exams", token).exams

    /** not_found unless the card is open. */
    suspend fun examCard(token: String, studentId: String, exam: String): ExamCard =
        get<ExamCardAnswer>("/v1/students/$studentId/exam-card?exam=$exam", token).card

    /** The student's photo (JPEG), or null when there is none. */
    suspend fun photo(token: String, studentId: String): ByteArray? = picture(token, "/v1/students/$studentId/photo")

    /** A photo of a task (JPEG), or null when it is gone. */
    suspend fun taskPhoto(token: String, id: String): ByteArray? = picture(token, "/v1/attendance/photo/$id")

    /** Adds a JPEG to one's own task. */
    suspend fun addTaskPhoto(token: String, task: Long, jpeg: ByteArray): JsonObject =
        call(Request.Builder().url("$baseUrl/v1/attendance/my-photo?task=$task").post(jpeg.toRequestBody("image/jpeg".toMediaType())), token)

    /** Writing down a few minutes of speech takes longer than anything else here. */
    private val patient by lazy { http.newBuilder().readTimeout(150, TimeUnit.SECONDS).writeTimeout(60, TimeUnit.SECONDS).build() }

    /** Sends the principal's recording (MP4) and gets it word for word. */
    suspend fun newVoice(token: String, sound: ByteArray): HeadVoice =
        dataOf(call(Request.Builder().url("$baseUrl/v1/attendance/new-voice").post(sound.toRequestBody("audio/mp4".toMediaType())), token, patient), HeadVoice.serializer())

    /** Sends one's own recording as the answer to a task. */
    suspend fun taskAnswer(token: String, task: Long, sound: ByteArray): HeadVoice =
        dataOf(call(Request.Builder().url("$baseUrl/v1/attendance/my-voice?task=$task").post(sound.toRequestBody("audio/mp4".toMediaType())), token, patient), HeadVoice.serializer())

    suspend fun voiceAgain(token: String, id: String): HeadVoice = slow(token, "voice-again", id, HeadVoice.serializer())

    /** Tasks proposed out of a recording's words. */
    suspend fun voiceTasks(token: String, id: String): Drafts = slow(token, "voice-tasks", id, Drafts.serializer())

    /** A question about the office, answered from its records. */
    suspend fun headAsk(token: String, question: String): HeadAnswer = slow(token, "ask", question, HeadAnswer.serializer(), "q")

    /** The words of a recording (MP4) that is not kept. */
    suspend fun dictate(token: String, sound: ByteArray): String =
        dataOf(call(Request.Builder().url("$baseUrl/v1/attendance/dictate").post(sound.toRequestBody("audio/mp4".toMediaType())), token, patient), Dictated.serializer()).text

    @Serializable
    private class Dictated(val text: String = "")

    private suspend fun <T : Any> slow(token: String, action: String, id: String, kind: KSerializer<T>, field: String = "id"): T =
        dataOf(call(Request.Builder().url("$baseUrl/v1/attendance/$action").post(obj(field to id).toString().toRequestBody(jsonType)), token, patient), kind)

    /** A recording's sound, or null when it is gone. */
    suspend fun voiceSound(token: String, id: String): ByteArray? = picture(token, "/v1/attendance/voice/$id")

    private suspend fun picture(token: String, path: String): ByteArray? {
        val builder = Request.Builder().url(baseUrl + path).get().header("Authorization", "Bearer $token")
        val (status, bytes) = withContext(Dispatchers.IO) {
            try {
                http.newCall(builder.build()).execute().use { it.code to it.body.bytes() }
            } catch (_: IOException) {
                throw ApiException(NO_NETWORK)
            }
        }
        if (status in 200..299) return bytes
        val e = runCatching { json.decodeFromString<ErrorBody>(bytes.decodeToString()).error }.getOrNull()
        if (e?.code == "not_found" && status == 404) return null
        throw ApiException(e?.code ?: "failed", e?.retryAfter)
    }

    /** [amount] in taka (whole paisa); [installmentId] is the installment paid first, if any. */
    suspend fun pay(token: String, studentId: String, amount: Double, installmentId: String?): PayStarted {
        val body = buildMap {
            put("amount", JsonPrimitive(amount))
            if (installmentId != null) put("installment_id", JsonPrimitive(installmentId))
        }
        return post("/v1/students/$studentId/pay", token, JsonObject(body))
    }

    suspend fun payment(token: String, tranId: String): Payment =
        get<PaymentAnswer>("/v1/payments/${java.net.URLEncoder.encode(tranId, "UTF-8")}", token).payment

    // The principal's staff attendance (head/HeadData.kt).

    suspend fun headLogin(email: String, password: String): HeadSignedIn =
        post("/v1/attendance/login", null, obj("email" to email, "password" to password))

    /** A new session comes back: keep it, the old one is ended. */
    suspend fun headPassword(token: String, current: String, new: String): HeadSignedIn =
        post("/v1/attendance/password", token, obj("current_password" to current, "new_password" to new))

    suspend fun <T : Any> head(token: String, action: String, body: JsonObject, kind: KSerializer<T>): T = dataOf(headSend(token, action, body), kind)

    private fun <T : Any> dataOf(answer: JsonObject, kind: KSerializer<T>): T {
        val data = answer["data"]
        return try {
            json.decodeFromJsonElement(kind, data ?: throw ApiException("unreadable"))
        } catch (_: IllegalArgumentException) {
            throw ApiException("unreadable")
        }
    }

    suspend fun headSend(token: String, action: String, body: JsonObject): JsonObject = post("/v1/attendance/$action", token, body)

    private fun obj(vararg pairs: Pair<String, String>) = JsonObject(pairs.associate { it.first to JsonPrimitive(it.second) })

    private suspend inline fun <reified T> get(path: String, token: String?): T =
        call(Request.Builder().url(baseUrl + path).get(), token)

    private suspend inline fun <reified T> post(path: String, token: String?, body: JsonObject): T =
        call(Request.Builder().url(baseUrl + path).post(json.encodeToString(JsonObject.serializer(), body).toRequestBody(jsonType)), token)

    private suspend inline fun <reified T> call(builder: Request.Builder, token: String?, by: OkHttpClient = http): T {
        if (token != null) builder.header("Authorization", "Bearer $token")
        builder.header("Accept", "application/json")
        // This app can cover the fee amounts: the server leaves the totals out while the office asks for it.
        builder.header("X-Covers-Fees", "1")
        val (status, text) = withContext(Dispatchers.IO) {
            try {
                by.newCall(builder.build()).execute().use { it.code to it.body.string() }
            } catch (_: IOException) {
                throw ApiException(NO_NETWORK)
            }
        }
        if (status in 200..299) {
            return try {
                json.decodeFromString<T>(text)
            } catch (_: Exception) {
                throw ApiException("unreadable")
            }
        }
        val e = runCatching { json.decodeFromString<ErrorBody>(text).error }.getOrNull()
        throw ApiException(e?.code ?: "failed", e?.retryAfter)
    }
}
