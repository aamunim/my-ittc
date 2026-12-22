package bd.edu.ittc.my.learn

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.WebStorage
import androidx.core.content.FileProvider
import androidx.core.content.edit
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

    /** On signing out: nothing of the LMS stays on the phone. */
    fun clear()
}

/** For tests. */
class MemoryLearnStore(override var teacher: Boolean = false) : LearnStore {
    var cleared = 0
    var watching = false
    override fun watch(open: Boolean) {
        watching = open
    }
    override fun clear() {
        teacher = false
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

    /** The newest first. */
    fun all(): List<File> = dir.listFiles { f -> f.isFile && !f.name.endsWith(PART) }.orEmpty().sortedByDescending { it.lastModified() }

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
        CookieManager.getInstance().run {
            removeAllCookies(null)
            flush()
        }
        WebStorage.getInstance().deleteAllData()
    }

    private companion object {
        const val PART = ".part"
    }
}
