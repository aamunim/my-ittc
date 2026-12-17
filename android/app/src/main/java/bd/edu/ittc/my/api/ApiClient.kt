package bd.edu.ittc.my.api

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** An error to show: the API's own Bangla message, or ours when the API could not be reached. */
class ApiException(val code: String, override val message: String, val retryAfter: Int? = null) : Exception(message)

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

    suspend fun fees(token: String, studentId: String): Fees = get("/v1/students/$studentId/fees", token)

    private fun obj(vararg pairs: Pair<String, String>) = JsonObject(pairs.associate { it.first to JsonPrimitive(it.second) })

    private suspend inline fun <reified T> get(path: String, token: String?): T =
        call(Request.Builder().url(baseUrl + path).get(), token)

    private suspend inline fun <reified T> post(path: String, token: String?, body: JsonObject): T =
        call(Request.Builder().url(baseUrl + path).post(json.encodeToString(JsonObject.serializer(), body).toRequestBody(jsonType)), token)

    private suspend inline fun <reified T> call(builder: Request.Builder, token: String?): T {
        if (token != null) builder.header("Authorization", "Bearer $token")
        builder.header("Accept", "application/json")
        val (status, text) = withContext(Dispatchers.IO) {
            try {
                http.newCall(builder.build()).execute().use { it.code to it.body.string() }
            } catch (_: IOException) {
                throw ApiException(NO_NETWORK, "ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।")
            }
        }
        if (status in 200..299) {
            return try {
                json.decodeFromString<T>(text)
            } catch (_: Exception) {
                throw ApiException("failed", "সার্ভারের উত্তর বোঝা যায়নি। অ্যাপটা হালনাগাদ করুন।")
            }
        }
        val e = runCatching { json.decodeFromString<ErrorBody>(text).error }.getOrNull()
        throw ApiException(
            e?.code ?: "failed",
            e?.message?.takeIf { it.isNotBlank() } ?: "কিছু একটা ভুল হয়েছে। একটু পরে আবার চেষ্টা করুন।",
            e?.retryAfter,
        )
    }
}
