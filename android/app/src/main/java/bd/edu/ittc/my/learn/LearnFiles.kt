package bd.edu.ittc.my.learn

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import java.io.InputStream
import java.io.DataInputStream
import bd.edu.ittc.my.ui.readPicture
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.provider.OpenableColumns
import android.webkit.WebStorage
import kotlinx.serialization.builtins.ListSerializer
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

    /** The teacher who signed in on this phone last. */
    var owner: String

    /** What waits for the internet. */
    var later: List<Later>

    /** On signing out: nothing of the LMS stays on the phone. */
    fun clear()

    /** Another one's turn on this phone: as [clear], but what a teacher gave without internet waits for them to sign in again. */
    fun leave()

    /** Another teacher signed in: nothing of the one before stays. */
    fun sweep()
}

/** For tests. */
class MemoryLearnStore(override var teacher: Boolean = false) : LearnStore {
    var cleared = 0
    override var owner = ""
    override var later = emptyList<Later>()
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
        later = emptyList()
        leave()
    }
    override fun leave() {
        teacher = false
        if (later.isEmpty()) sweep() else pages.clear()
        cleared++
    }
    override fun sweep() {
        owner = ""
        later = emptyList()
        pages.clear()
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

    override var owner: String
        get() = prefs.getString("owner", "").orEmpty()
        set(value) = prefs.edit { putString("owner", value) }

    private val queue = File(context.filesDir, "learn-later")

    override var later: List<Later>
        get() = runCatching { LearnJson.decodeFromString(ListSerializer(Later.serializer()), Sealer.open(queue.readBytes()).decodeToString()) }.getOrDefault(emptyList())
        set(value) {
            if (value.isEmpty()) queue.delete() else runCatching { queue.writeBytes(Sealer.seal(LearnJson.encodeToString(ListSerializer(Later.serializer()), value).encodeToByteArray())) }
        }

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
    fun all(): List<File> = (filesIn(dir) + repo.listFiles().orEmpty().flatMap(::filesIn)).sortedByDescending { it.lastModified() }

    private fun filesIn(folder: File): List<File> = folder.listFiles { f -> f.isFile && !f.name.endsWith(PART) }.orEmpty().toList()

    /** Files of the teachers' repository: each in a folder of its version's number, for a version never changes. */
    private val repo = File(dir, "repo")

    fun toRepo(file: Attached, title: String): File {
        val end = file.name.substringAfterLast('.', "")
        return File(File(repo, "${file.id}"), fileName("filename=\"${title.replace(Regex("[\";]"), " ").take(75).trim()}${if (end.isEmpty()) "" else ".$end"}\"", file.url, null))
    }

    /** The saved copy, when it is a file of the repository: files elsewhere have numbers of their own. */
    fun ofRepo(file: Attached): File? = if (file.id == 0L || "/teachers/file/" !in file.url) null else filesIn(File(repo, "${file.id}")).firstOrNull()

    /** The numbers of those saved. */
    fun inRepo(): Set<Long> = repo.listFiles().orEmpty().filter { filesIn(it).isNotEmpty() }.mapNotNull { it.name.toLongOrNull() }.toSet()

    fun dropRepo(id: Long) {
        File(repo, "$id").deleteRecursively()
    }

    private val going = File(context.cacheDir, "learn-send")

    /**
     * Makes a page to hand in of what the student chose: a photo is made small enough to be sent, a PDF stays
     * as it is. Null when it is neither.
     */
    suspend fun page(from: Uri): File? = withContext(Dispatchers.IO) {
        tidy()
        val raw = File.createTempFile("page-", PART, going)
        try {
            (context.contentResolver.openInputStream(from) ?: return@withContext null).use { file -> raw.outputStream().use { file.copyTo(it) } }
            if (raw.inputStream().use { String(it.readNBytesOf(5), Charsets.ISO_8859_1) } == "%PDF-") {
                return@withContext File(going, raw.name.removeSuffix(PART) + ".pdf").takeIf { raw.renameTo(it) }
            }
            val read = readPicture(raw, 2200) ?: return@withContext null
            // What is see-through would be black in a JPEG.
            val picture = if (!read.hasAlpha()) read else Bitmap.createBitmap(read.width, read.height, Bitmap.Config.ARGB_8888).also { Canvas(it).run { drawColor(Color.WHITE); drawBitmap(read, 0f, 0f, null) } }
            File(going, raw.name.removeSuffix(PART) + ".jpg").also { page -> page.outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 85, it) } }
        } catch (_: IOException) {
            null
        } catch (_: SecurityException) {
            null
        } finally {
            raw.delete()
        }
    }

    private fun InputStream.readNBytesOf(n: Int): ByteArray = ByteArray(n).also { DataInputStream(this).run { runCatching { readFully(it) } } }

    private fun tidy() {
        going.mkdirs()
        // Those of last week were sent, or forgotten.
        going.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 7 * 24 * 3600_000L }?.forEach { it.deleteRecursively() }
    }

    /** A copy of a file a teacher chose, to send as it is, with its own name. Null when it cannot be read. */
    suspend fun whole(from: Uri): File? = withContext(Dispatchers.IO) {
        tidy()
        val own = File(going, "of-" + System.nanoTime())
        try {
            val name = context.contentResolver.query(from, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            val end = MimeTypeMap.getSingleton().getExtensionFromMimeType(context.contentResolver.getType(from))
            own.mkdirs()
            val file = File(own, fileName("filename=\"${name.orEmpty().replace('"', ' ')}\"", "", end))
            (context.contentResolver.openInputStream(from) ?: return@withContext null).use { all -> file.outputStream().use { all.copyTo(it) } }
            file
        } catch (_: IOException) {
            own.deleteRecursively()
            null
        } catch (_: SecurityException) {
            null
        }
    }

    /** A new, empty place for a spoken comment. */
    fun newVoice(): File {
        tidy()
        return File.createTempFile("voice-", ".m4a", going)
    }

    private val reading = File(context.cacheDir, "learn-read")

    /** Where a file is kept to be read inside the app. The phone may take the room back. */
    fun toRead(file: Attached) = File(reading, Integer.toHexString((file.url + file.size + file.name).hashCode()) + "." + file.name.substringAfterLast('.', "").take(5))

    /** Where the principal's recording is while its page is open. */
    fun toHear(id: String): File {
        reading.mkdirs()
        return File(reading, "said-$id.m4a")
    }

    /** Where a downloaded file is kept until the student removes it: many files are called "Notes.pdf", so its [title] names it. Another file of the same title gets a number. */
    fun toKeep(file: Attached, title: String): File {
        val end = file.name.substringAfterLast('.', "")
        val name = fileName("filename=\"${title.replace('"', ' ').take(60).trim()}${if (end.isEmpty()) "" else ".$end"}\"", file.url, null)
        if (file.url.isEmpty()) return File(dir, name)
        val from = file.url.substringBefore('?').replace("/bn/", "/")
        val own = ownName(name, from) { kept.getString(it, null) ?: if (File(dir, it).exists()) "" else null }
        kept.edit { putString(own, from) }
        return File(dir, own)
    }

    /** From where each downloaded file came, by its name. */
    private val kept = context.getSharedPreferences("learn-kept", Context.MODE_PRIVATE)

    /** Keeps a PDF the app made among the downloaded files. */
    suspend fun keepPdf(title: String, make: () -> ByteArray): File = withContext(Dispatchers.IO) {
        dir.mkdirs()
        toKeep(Attached(name = "$title.pdf"), title).also { it.writeBytes(make()) }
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
        queue.delete()
        leave()
    }

    override fun leave() {
        teacher = false
        news().stop()
        if (later.isEmpty()) sweep() else wipe()
        CookieManager.getInstance().run {
            removeAllCookies(null)
            flush()
        }
        WebStorage.getInstance().deleteAllData()
    }

    override fun sweep() {
        owner = ""
        queue.delete()
        wipe()
    }

    private fun wipe() {
        kept.edit { clear() }
        dir.deleteRecursively()
        shots.deleteRecursively()
        leaves.deleteRecursively()
        reading.deleteRecursively()
        going.deleteRecursively()
    }

    private companion object {
        const val PART = ".part"
        const val KEPT = 200
    }
}
