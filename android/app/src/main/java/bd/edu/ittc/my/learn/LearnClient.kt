package bd.edu.ittc.my.learn

import android.webkit.CookieManager
import bd.edu.ittc.my.Crash
import bd.edu.ittc.my.Sending
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import bd.edu.ittc.my.session.Role
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.contentOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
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
 * The LMS is part of the college's website ([site], e.g. https://ittc.edu.bd). The app shows
 * its pages, and opens them with the student's sign-in to the app.
 */
class LearnClient(
    val site: String,
    /** Names the app to the website: only it is let in with a ticket. */
    private val agent: String = "MyIttcApp/0",
    private val http: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build(),
    /** A teacher's sign-in is kept on the phone ([PhoneCookies]); a student's only in memory. */
    private val jar: () -> CookieJar = ::Cookies,
    /** Takes away what [jar] kept, before another sign-in. */
    private val clean: suspend () -> Unit = {},
    /** Where the website can have this phone woken, once Firebase has said it. */
    private val phone: () -> String? = { null },
) {
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val json = Json { ignoreUnknownKeys = true }

    /** Told whose sign-in answered, sealed (see bd.edu.ittc.my.Usage). */
    var onPass: (String) -> Unit = {}

    /** For the pages the app draws: signed in by [start], with cookies of their own. */
    @Volatile
    private var pages = visitor()

    private fun visitor() = http.newBuilder().cookieJar(jar()).followRedirects(false).build()

    /** Signs in with an address from [enter]. */
    suspend fun start(address: String) {
        val (status, _, to) = ask(Request.Builder().url(address).get())
        if (status !in 300..399 || to == null || "/learn/login" in to) throw ApiException("failed")
    }

    /**
     * Signs a teacher in with their mobile number or ID. True: the password is the office's, and one of
     * their own comes first ([password]).
     */
    suspend fun login(who: String, password: String, bangla: Boolean): Boolean {
        val answer = knock(LOGIN, inTongue(LOGIN, bangla)!!, JsonObject(mapOf("who" to JsonPrimitive(who), "password" to JsonPrimitive(password))))
        return (answer.to ?: throw ApiException("failed")).startsWith(LOGIN)
    }

    /** While somebody writes their name and password: what the sign-in needs is brought, so it is one request then. */
    suspend fun warm(role: Role) {
        try {
            csrf(if (role == Role.Staff) "$OFFICE/door" else LOGIN)
        } catch (_: ApiException) {
            // Signing in asks again, and says why.
        }
    }

    private val asking = Mutex()

    /** The CSRF token of a sign-in form that has come and is not used yet. */
    @Volatile
    private var ready: String? = null

    private suspend fun csrf(door: String): String = asking.withLock {
        ready ?: run {
            // Half a sign-in may be left, with the first password only.
            clean()
            val form = page(door)
            if (door == LOGIN && form.frame.page != "login") throw ApiException("failed")
            if (!form.read(Door.serializer()).open) throw ApiException(if (door == LOGIN) "learn_closed" else "unavailable")
            form.frame.csrf.orEmpty().also { ready = it }
        }
    }

    /** Sends a sign-in form. One that waited too long is no longer taken: then once more with a new one. */
    private suspend fun knock(door: String, to: String, fields: JsonObject): Done {
        val waited = ready != null
        val done = try {
            send("POST", to, csrf(door), fields)
        } catch (e: ApiException) {
            if (!waited || e.code != "unauthorized") throw e
            ready = null
            send("POST", to, csrf(door), fields)
        }
        ready = null
        return done
    }

    /** The first step of the staff's sign-in; the code of their 2FA app comes after it. */
    suspend fun staff(email: String, password: String) {
        val answer = knock("$OFFICE/door", "staff/login", JsonObject(mapOf("email" to JsonPrimitive(email), "password" to JsonPrimitive(password))))
        if (answer.to != "staff/login/code") throw ApiException("failed", words = answer.notice)
    }

    suspend fun staffCode(code: String) {
        val answer = send("POST", "staff/login/code", page("$OFFICE/door").frame.csrf.orEmpty(), JsonObject(mapOf("code" to JsonPrimitive(code))))
        // Back at the beginning: the time was up, or the account is not active.
        if (answer.to.orEmpty().startsWith("staff/login")) throw ApiException("unauthorized", words = answer.notice)
    }

    /** Their own password in place of the office's: signed in after it. */
    suspend fun password(current: String, new: String, bangla: Boolean) {
        val door = page(inTongue("$LOGIN/password", bangla)!!)
        if (door.frame.page != "password") throw ApiException("unauthorized")
        val answer = send("POST", inTongue("$LOGIN/password", bangla)!!, door.frame.csrf.orEmpty(), JsonObject(mapOf("current" to JsonPrimitive(current), "new" to JsonPrimitive(new), "new_confirmation" to JsonPrimitive(new))))
        if (answer.to.orEmpty().startsWith(LOGIN)) throw ApiException("unauthorized")
    }

    /** A page of the LMS, "learn/work/3", as data. */
    suspend fun page(path: String): Sheet {
        val (status, text) = ask(Request.Builder().url("$site/$path").get())
        if (status !in 200..299) throw ApiException(problem(status))
        return withContext(Dispatchers.Default) { runCatching { Sheet(text) } }.getOrElse { throw ApiException("unreadable") }
    }

    /** Fills in a form of the LMS at [path]: [method] is POST, PUT or DELETE, [files] go with their fields' names. */
    suspend fun send(method: String, path: String, csrf: String, fields: JsonObject, files: List<Pair<String, File>> = emptyList()): Done {
        val body = if (files.isEmpty()) {
            fields.toString().toRequestBody(jsonType)
        } else {
            MultipartBody.Builder().setType(MultipartBody.FORM).apply {
                flat(fields).forEach { (name, value) -> addFormDataPart(name, value) }
                files.forEach { (name, file) -> addFormDataPart(name, file.name, file.asRequestBody(typeOf(file).toMediaType())) }
            }.build()
        }
        val (status, text) = ask(Request.Builder().url("$site/$path").header("X-CSRF-TOKEN", csrf).method(method, body), if (files.isEmpty()) pages else pages.newBuilder().writeTimeout(120, TimeUnit.SECONDS).readTimeout(120, TimeUnit.SECONDS).build())
        if (status == 422) {
            val wrong = runCatching { LearnJson.decodeFromString(Wrong.serializer(), text) }.getOrNull()
            throw ApiException("wrong", words = wrong?.errors?.values?.firstOrNull()?.firstOrNull() ?: wrong?.message)
        }
        if (status !in 200..299) throw ApiException(when (status) {
            410 -> Answering.OVER
            413 -> "too_large"
            else -> problem(status)
        })
        return runCatching { LearnJson.decodeFromString(Done.serializer(), text) }.getOrDefault(Done())
    }

    private fun typeOf(file: File) = when (file.extension.lowercase()) {
        "jpg", "jpeg" -> "image/jpeg"
        "png" -> "image/png"
        "webp" -> "image/webp"
        "pdf" -> "application/pdf"
        "m4a", "mp4" -> "audio/mp4"
        else -> "application/octet-stream"
    }

    /** Brings a file of the LMS to [place], telling how much of it is here (0 to 1). */
    suspend fun file(url: String, place: File, came: (Float) -> Unit = {}) = withContext(Dispatchers.IO) {
        if (!url.startsWith("$site/")) throw ApiException("not_found")
        place.parentFile?.mkdirs()
        // Its own name: the same file may be asked for twice at a time.
        val part = try {
            File.createTempFile("in-", ".part", place.parentFile)
        } catch (_: IOException) {
            throw ApiException("no_room")
        }
        try {
            pages.newCall(Request.Builder().url(url).header("User-Agent", agent).build()).execute().use { answer ->
                // Signed out, the website leads to its sign-in page.
                if (answer.code in 300..399) throw ApiException("unauthorized")
                if (!answer.isSuccessful) throw ApiException(problem(answer.code))
                val all = answer.body.contentLength()
                part.outputStream().use { out ->
                    val from = answer.body.byteStream()
                    val some = ByteArray(64 * 1024)
                    var sum = 0L
                    while (true) {
                        ensureActive()
                        val n = from.read(some)
                        if (n < 0) break
                        out.write(some, 0, n)
                        sum += n
                        if (all > 0) came(sum.toFloat() / all)
                    }
                }
            }
            if (!part.renameTo(place)) throw ApiException("no_room")
        } catch (e: IOException) {
            throw ApiException(if (e.message.orEmpty().contains("ENOSPC")) "no_room" else NO_NETWORK)
        } finally {
            part.delete()
        }
    }

    /** Signed out of the LMS. An answer still on its way cannot sign in the next one. */
    fun leave() {
        ready = null
        pages = visitor()
    }

    private fun problem(status: Int) = when (status) {
        // 419: the page the form came from was of an older sign-in.
        401, 419 -> "unauthorized"
        403 -> "learn_not_now"
        404 -> "not_found"
        429 -> "too_many_requests"
        503 -> "unavailable"
        else -> "failed"
    }

    private suspend fun ask(request: Request.Builder, by: OkHttpClient = pages): Triple<Int, String, String?> = withContext(Dispatchers.IO) {
        try {
            by.newCall(request.header("Accept", "application/json").header("User-Agent", agent).build()).execute().use {
                it.header("X-Usage")?.let(onPass)
                Triple(it.code, it.body.string(), it.header("Location"))
            }
        } catch (_: IOException) {
            throw ApiException(NO_NETWORK)
        }
    }

    /** Only in memory: the app signs in again by itself. */
    internal class Cookies : CookieJar {
        private var all = emptyList<Cookie>()

        @Synchronized
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            all = all.filter { old -> cookies.none { it.name == old.name && it.path == old.path && it.domain == old.domain } } + cookies
        }

        @Synchronized
        override fun loadForRequest(url: HttpUrl): List<Cookie> = all.filter { it.expiresAt > System.currentTimeMillis() && it.matches(url) }
    }

    /** Tells how the app was used. True: the website has it, or will never take it. */
    suspend fun count(what: Sending): Boolean = withContext(Dispatchers.IO) {
        val body = LearnJson.encodeToString(Sending.serializer(), what).toRequestBody(jsonType)
        http.newCall(Request.Builder().url("$site/count/app").header("Accept", "application/json").header("User-Agent", agent).post(body).build()).execute().use { it.isSuccessful || it.code == 422 }
    }

    /** Tells of a crash. True: the website has it, or will never take it. */
    suspend fun crashed(what: Crash): Boolean = withContext(Dispatchers.IO) {
        val body = LearnJson.encodeToString(Crash.serializer(), what).toRequestBody(jsonType)
        http.newCall(Request.Builder().url("$site/count/crash").header("Accept", "application/json").header("User-Agent", agent).post(body).build()).execute().use { it.isSuccessful || it.code == 422 }
    }

    private companion object {
        const val LOGIN = "learn/login"
    }

    /** [after]: the last news told already. */
    suspend fun enter(token: String, studentId: String, after: Long? = null, bangla: Boolean = false): Door {
        val body = JsonObject(mapOf("student" to JsonPrimitive(studentId), "after" to JsonPrimitive(after ?: 0), "bangla" to JsonPrimitive(bangla))).toString()
        return call(
            Request.Builder().url("$site/learn/app").header("Authorization", "Bearer $token").known()
                .post(body.toRequestBody("application/json; charset=utf-8".toMediaType())),
        )
    }

    /** The teacher's part of whoever is signed in to staff attendance with [token]: open when the office joined the two. */
    suspend fun teacher(token: String): Door =
        call(Request.Builder().url("$site/learn/app/teacher").header("Authorization", "Bearer $token").post("{}".toRequestBody("application/json; charset=utf-8".toMediaType())))

    /** The same with the sign-in to the panel, which this client has. */
    suspend fun teacherOfStaff(): Door = page("$OFFICE/teacher").read(Door.serializer())

    /** A teacher's news, with the sign-in of the LMS's own pages. */
    suspend fun news(cookie: String, after: Long?, bangla: Boolean, agent: String): Door =
        call(Request.Builder().url("$site/${if (bangla) "bn/" else ""}learn/news?after=${after ?: 0}").header("Cookie", cookie).header("User-Agent", agent).known().get())

    /** The website is told where to wake this phone. */
    private fun Request.Builder.known() = apply { phone()?.let { header("X-Phone", it) } }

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

/** {"a": {"b": [1]}} as a form has it: a[b][0] is 1. */
internal fun flat(fields: JsonObject): List<Pair<String, String>> {
    fun of(name: String, value: JsonElement): List<Pair<String, String>> = when (value) {
        is JsonObject -> value.flatMap { (key, one) -> of("$name[$key]", one) }
        is JsonArray -> value.flatMapIndexed { i, one -> of("$name[$i]", one) }
        is JsonPrimitive -> listOfNotNull(value.contentOrNull?.let { name to it })
    }
    return fields.flatMap { (name, value) -> of(name, value) }
}

/** The cookies of the phone's own browser: they stay when the app is closed, and [NewsWorker] uses them too. */
class PhoneCookies : CookieJar {
    suspend fun clear() = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { done ->
            runCatching { CookieManager.getInstance().removeAllCookies { if (done.isActive) done.resume(Unit) } }.onFailure { done.resume(Unit) }
        }
    }

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        runCatching {
            val all = CookieManager.getInstance()
            cookies.forEach { all.setCookie(url.toString(), it.toString()) }
            all.flush()
        }
    }

    // A phone may have its browser taken out: then nobody is signed in.
    override fun loadForRequest(url: HttpUrl): List<Cookie> = runCatching {
        CookieManager.getInstance().getCookie(url.toString()).orEmpty().split("; ").mapNotNull { Cookie.parse(url, it) }
    }.getOrDefault(emptyList())
}
