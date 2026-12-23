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
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Whether the LMS is open to this one, and the address that opens it once, for two minutes. */
@Serializable
data class Door(
    val open: Boolean = false,
    val start: String? = null,
    val news: List<News> = emptyList(),
    /** The newest of all, read or not. */
    val newest: Long? = null,
)

/** Something new in the LMS, not read yet. [page] is [url] as [learnPage] gives it. */
@Serializable
data class News(val id: Long, val text: String, val url: String, val page: String = "")

/**
 * The LMS is part of the college's website ([site], e.g. https://ittc.edu.bd/ittc-web). The app shows
 * its pages, and opens them with the student's sign-in to the app.
 */
class LearnClient(
    val site: String,
    /** Names the app to the website: only it is let in with a ticket. */
    private val agent: String = "MyIttcApp/0",
    private val http: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build(),
) {
    private val json = Json { ignoreUnknownKeys = true }

    /** For the pages the app draws: signed in by [start], with cookies of their own. */
    @Volatile
    private var pages = visitor()

    private fun visitor() = http.newBuilder().cookieJar(Cookies()).followRedirects(false).build()

    /** Signs in with an address from [enter]. */
    suspend fun start(address: String) {
        val (status, _, to) = ask(Request.Builder().url(address).get())
        if (status !in 300..399 || to == null || "/learn/login" in to) throw ApiException("failed")
    }

    /** A page of the LMS, "learn/work/3", as data. */
    suspend fun page(path: String): Sheet {
        val (status, text) = ask(Request.Builder().url("$site/$path").get())
        if (status !in 200..299) throw ApiException(problem(status))
        return withContext(Dispatchers.Default) { runCatching { Sheet(text) } }.getOrElse { throw ApiException("unreadable") }
    }

    /** Signed out of the LMS. An answer still on its way cannot sign in the next one. */
    fun leave() {
        pages = visitor()
    }

    private fun problem(status: Int) = when (status) {
        401 -> "unauthorized"
        403 -> "learn_not_now"
        404 -> "not_found"
        429 -> "too_many_requests"
        503 -> "unavailable"
        else -> "failed"
    }

    private suspend fun ask(request: Request.Builder): Triple<Int, String, String?> = withContext(Dispatchers.IO) {
        try {
            pages.newCall(request.header("Accept", "application/json").header("User-Agent", agent).build()).execute().use { Triple(it.code, it.body.string(), it.header("Location")) }
        } catch (_: IOException) {
            throw ApiException(NO_NETWORK)
        }
    }

    /** Only in memory: the app signs in again by itself. */
    private class Cookies : CookieJar {
        private var all = emptyList<Cookie>()

        @Synchronized
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            all = all.filter { old -> cookies.none { it.name == old.name && it.path == old.path && it.domain == old.domain } } + cookies
        }

        @Synchronized
        override fun loadForRequest(url: HttpUrl): List<Cookie> = all.filter { it.expiresAt > System.currentTimeMillis() && it.matches(url) }
    }

    /** Is it open at all? For the teachers' way in. */
    suspend fun state(): Door = call(Request.Builder().url("$site/learn/app").get())

    /** [after]: the last news told already. */
    suspend fun enter(token: String, studentId: String, after: Long? = null, bangla: Boolean = false): Door {
        val body = JsonObject(mapOf("student" to JsonPrimitive(studentId), "after" to JsonPrimitive(after ?: 0), "bangla" to JsonPrimitive(bangla))).toString()
        return call(
            Request.Builder().url("$site/learn/app").header("Authorization", "Bearer $token")
                .post(body.toRequestBody("application/json; charset=utf-8".toMediaType())),
        )
    }

    /** A teacher's news, with the sign-in of the LMS's own pages. */
    suspend fun news(cookie: String, after: Long?, bangla: Boolean, agent: String): Door =
        call(Request.Builder().url("$site/${if (bangla) "bn/" else ""}learn/news?after=${after ?: 0}").header("Cookie", cookie).header("User-Agent", agent).get())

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
