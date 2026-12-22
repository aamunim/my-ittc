package bd.edu.ittc.my.learn

import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Whether the LMS is open to this one, and the address that opens it once, for two minutes. */
@Serializable
data class Door(val open: Boolean = false, val start: String? = null)

/**
 * The LMS is part of the college's website ([site], e.g. https://ittc.edu.bd/ittc-web). The app shows
 * its pages, and opens them with the student's sign-in to the app.
 */
class LearnClient(
    val site: String,
    private val http: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build(),
) {
    private val json = Json { ignoreUnknownKeys = true }

    /** Is it open at all? For the teachers' way in. */
    suspend fun state(): Door = call(Request.Builder().url("$site/learn/app").get())

    suspend fun enter(token: String, studentId: String): Door {
        val body = JsonObject(mapOf("student" to JsonPrimitive(studentId))).toString()
        return call(
            Request.Builder().url("$site/learn/app").header("Authorization", "Bearer $token")
                .post(body.toRequestBody("application/json; charset=utf-8".toMediaType())),
        )
    }

    private suspend fun call(request: Request.Builder): Door = withContext(Dispatchers.IO) {
        val (status, text) = try {
            http.newCall(request.header("Accept", "application/json").build()).execute().use { it.code to it.body.string() }
        } catch (_: IOException) {
            throw ApiException(NO_NETWORK)
        }
        when (status) {
            in 200..299 -> runCatching { json.decodeFromString(Door.serializer(), text) }.getOrElse { throw ApiException("unreadable") }
            401 -> throw ApiException("unauthorized")
            // A website from before the LMS.
            404, 405 -> Door()
            else -> throw ApiException("failed")
        }
    }
}
