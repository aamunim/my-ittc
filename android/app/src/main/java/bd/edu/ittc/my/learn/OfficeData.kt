package bd.edu.ittc.my.learn

import android.content.Context
import bd.edu.ittc.my.session.Sealer
import bd.edu.ittc.my.util.Tongue
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.io.File

/** The first page of the office's part: the staff panel's work, as the website gives it (OfficeController). */
const val OFFICE = "staff/app"

@Serializable
data class OfficeHome(val name: String = "", val todo: List<Board.Row> = emptyList(), val groups: List<Group> = emptyList()) {
    @Serializable
    data class Group(val title: String = "", val tiles: List<Tile> = emptyList())

    @Serializable
    data class Tile(val icon: String = "", val name: String = "", val to: String = "")
}

/** A list of the office's. [add]: what begins a new one. [large]: the pictures are what it is about. [order]: takes the rows as they were put. */
@Serializable
data class Board(val title: String = "", val sub: String? = null, val add: Way? = null, val none: String? = null, val large: Boolean = false, val order: String? = null, val rows: List<Row> = emptyList()) {
    /** [group] stands over the first row that has it. [tel] and [email]: how to reach them. */
    @Serializable
    data class Row(
        val id: Long = 0,
        val icon: String = "",
        val title: String = "",
        val sub: String = "",
        val tag: String? = null,
        val tone: String = "",
        val to: String? = null,
        val group: String? = null,
        val tel: String? = null,
        val email: String? = null,
        /** Its address on the website. */
        val picture: String? = null,
    )
}

/** An album: its photos, the newest first. [send] takes new ones, [edit] is the form of its name. */
@Serializable
data class Photos(val title: String = "", val sub: String = "", val edit: String = "", val send: String = "", val rows: List<Photo> = emptyList()) {
    @Serializable
    data class Photo(val id: Long = 0, val url: String = "", val title: String = "", val drop: String = "")
}

/** What somebody wrote from the website's contact page. */
@Serializable
data class Letter(val title: String = "", val sub: String = "", val contact: String = "", val text: String = "", val done: Boolean = false, val by: String? = null, val send: String = "", val tel: String? = null, val email: String? = null)

/** Whether staff have signed in on this phone. */
interface OfficeStore {
    val on: Boolean

    /** The code was right, or the password opened another part of theirs: from now on the phone remembers them. */
    fun keep()

    fun clear()
}

/** For tests. */
class MemoryOfficeStore(override var on: Boolean = false) : OfficeStore {
    override fun keep() {
        on = true
    }

    override fun clear() {
        on = false
    }
}

/**
 * The cookies of the staff's sign-in, sealed with the phone's key. Apart from the browser's, which hold a
 * teacher's. The website ends the sign-in after a time without work, as on the panel. Until [keep] they
 * are only in memory: half a sign-in is none.
 */
class SealedCookies(context: Context) : CookieJar, OfficeStore {
    @Serializable
    private data class Kept(val url: String, val cookie: String)

    private val file = File(context.filesDir, "office.bin")
    private var all: List<Pair<HttpUrl, Cookie>>? = null
    private var kept = file.isFile

    @Synchronized
    private fun read(): List<Pair<HttpUrl, Cookie>> = all ?: runCatching {
        LearnJson.decodeFromString(ListSerializer(Kept.serializer()), Sealer.open(file.readBytes()).decodeToString()).mapNotNull { kept -> kept.url.toHttpUrlOrNull()?.let { url -> Cookie.parse(url, kept.cookie)?.let { url to it } } }
    }.getOrDefault(emptyList()).also { all = it }

    override val on: Boolean get() = file.isFile && read().any { it.second.expiresAt > System.currentTimeMillis() }

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val now = read().filter { (_, old) -> cookies.none { it.name == old.name && it.path == old.path && it.domain == old.domain } } + cookies.map { url to it }
        all = now
        if (kept) write(now)
    }

    @Synchronized
    override fun keep() {
        kept = true
        write(read())
    }

    private fun write(now: List<Pair<HttpUrl, Cookie>>) {
        runCatching { file.writeBytes(Sealer.seal(LearnJson.encodeToString(ListSerializer(Kept.serializer()), now.map { Kept(it.first.toString(), it.second.toString()) }).encodeToByteArray())) }
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> =
        read().map { it.second }.filter { it.expiresAt > System.currentTimeMillis() && it.matches(url) } + inTongue(url)

    @Synchronized
    override fun clear() {
        all = emptyList()
        kept = false
        file.delete()
    }

    /** The panel speaks the language of this cookie. */
    private fun inTongue(url: HttpUrl) = Cookie.Builder().name("staff_language").value(if (Tongue.bangla) "bn" else "en").domain(url.host).build()
}
