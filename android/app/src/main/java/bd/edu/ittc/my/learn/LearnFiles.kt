package bd.edu.ittc.my.learn

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.WebStorage
import androidx.core.content.FileProvider
import androidx.core.content.edit
import bd.edu.ittc.my.session.Sealer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

/** What the app itself remembers of the LMS. */
interface LearnStore {
    /** A teacher uses this phone: the app opens on the LMS. */
    var teacher: Boolean

    /** It is open to this one: ask for its news from now on. Or not any more. */
    fun watch(open: Boolean)

    /** A page as it last came, and when (epoch milliseconds). */
    fun page(path: String): Pair<Sheet, Long>? = null

    fun keep(path: String, sheet: Sheet) = Unit

    /** On signing out: nothing of the LMS stays on the phone. */
    fun clear()
}

/** For tests. */
class MemoryLearnStore(override var teacher: Boolean = false) : LearnStore {
    var cleared = 0
    var watching = false
    val pages = java.util.concurrent.ConcurrentHashMap<String, Pair<Sheet, Long>>()
    override fun watch(open: Boolean) {
        watching = open
    }
    override fun page(path: String) = pages[path]
    override fun keep(path: String, sheet: Sheet) {
        pages[path] = sheet to 1L
    }
    override fun clear() {
        teacher = false
        pages.clear()
        cleared++
    }
}

/**
 * The files brought from the LMS, kept in the app's own folder so that they open without a network.
 * Other apps see one only when the student opens it with them.
 */
class LearnFiles(private val context: Context, private val news: () -> NewsWatch) : LearnStore {
    private val dir = File(context.filesDir, "learn")
    private val shots = File(context.cacheDir, "shots")
    private val prefs = context.getSharedPreferences("learn", Context.MODE_PRIVATE)
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).followRedirects(false).build()

    override var teacher: Boolean
        get() = prefs.getBoolean("teacher", false)
        set(value) = prefs.edit { putBoolean("teacher", value) }

    override fun watch(open: Boolean) = if (open) news().start() else news().stop()

    private val leaves = File(context.filesDir, "learn-pages")

    private fun leaf(path: String) = File(leaves, path.map { if (it.isLetterOrDigit()) it else '-' }.joinToString("").take(80) + "." + Integer.toHexString(path.hashCode()))

    override fun page(path: String): Pair<Sheet, Long>? = runCatching {
        val file = leaf(path)
        Sheet(Sealer.open(file.readBytes()).decodeToString()) to file.lastModified()
    }.getOrNull()

    /** Sealed with the phone's own key, as the fees are. The oldest go when there are many. */
    override fun keep(path: String, sheet: Sheet) {
        runCatching {
            leaves.mkdirs()
            val file = leaf(path)
            val part = File(file.path + PART)
            part.writeBytes(Sealer.seal(sheet.text.encodeToByteArray()))
            if (!part.renameTo(file)) part.delete()
            leaves.listFiles()?.takeIf { it.size > KEPT }?.sortedBy { it.lastModified() }?.take(KEPT / 4)?.forEach { it.delete() }
        }
    }

    /** The newest first. */
    fun all(): List<File> = dir.listFiles { f -> f.isFile && !f.name.endsWith(PART) }.orEmpty().sortedByDescending { it.lastModified() }

    private val reading = File(context.cacheDir, "learn-read")

    /** Where a file is kept to be read inside the app. The phone may take the room back. */
    fun toRead(file: Attached) = File(reading, Integer.toHexString((file.url + file.size + file.name).hashCode()) + "." + file.name.substringAfterLast('.', "").take(5))

    /** Where a downloaded file is kept until the student removes it: many files are called "Notes.pdf", so its [title] names it. */
    fun toKeep(file: Attached, title: String): File {
        val end = file.name.substringAfterLast('.', "")
        return File(dir, fileName("filename=\"${title.replace('"', ' ').take(60).trim()}${if (end.isEmpty()) "" else ".$end"}\"", file.url, null))
    }

    /** Brings a file with the page's own sign-in. */
    suspend fun fetch(url: String, agent: String, disposition: String?, mime: String?): File = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(url).header("User-Agent", agent)
        CookieManager.getInstance().getCookie(url)?.let { request.header("Cookie", it) }
        http.newCall(request.build()).execute().use { answer ->
            if (!answer.isSuccessful) throw IOException("${answer.code}")
            dir.mkdirs()
            val type = (mime ?: answer.header("Content-Type"))?.substringBefore(';')?.trim()
            val file = File(dir, fileName(disposition ?: answer.header("Content-Disposition"), url, MimeTypeMap.getSingleton().getExtensionFromMimeType(type)))
            val part = File(dir, file.name + PART)
            try {
                part.outputStream().use { answer.body.byteStream().copyTo(it) }
                if (!part.renameTo(file)) throw IOException("rename")
            } finally {
                part.delete()
            }
            file
        }
    }

    /** False when no app on the phone opens it. */
    fun open(file: File): Boolean {
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()) ?: "*/*"
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(address(file), type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(view)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    /** A new, empty place for the camera's picture. */
    fun newShot(): File {
        shots.mkdirs()
        // Yesterday's pictures were sent long ago.
        shots.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 24 * 3600_000L }?.forEach { it.delete() }
        return File.createTempFile("page", ".jpg", shots)
    }

    fun address(file: File) = FileProvider.getUriForFile(context, "${context.packageName}.files", file)

    override fun clear() {
        teacher = false
        news().stop()
        dir.deleteRecursively()
        shots.deleteRecursively()
        leaves.deleteRecursively()
        reading.deleteRecursively()
        CookieManager.getInstance().run {
            removeAllCookies(null)
            flush()
        }
        WebStorage.getInstance().deleteAllData()
    }

    private companion object {
        const val PART = ".part"
        const val KEPT = 200
    }
}
