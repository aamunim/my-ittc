package bd.edu.ittc.my.learn

import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.Tongue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** The LMS's first page. */
const val TODAY = "learn"

/** The pages the app draws itself. The others are still shown as the website's own (ui/Learn.kt). */
private val DRAWN = listOf(Regex("learn"))

fun isDrawn(path: String): Boolean = path.substringBefore('?').let { p -> DRAWN.any { it.matches(p) } }

/** What the app has of a page. [sheet] stays while a newer one is [loading], and when that fails ([error]). */
data class Leaf(
    val sheet: Sheet? = null,
    val loading: Boolean = false,
    val error: String? = null,
    /** [sheet] is the copy kept on the phone: it came at [at] (epoch milliseconds). */
    val kept: Boolean = false,
    val at: Long = 0,
    val bangla: Boolean = false,
)

/**
 * The trainee's LMS: which of its pages are open, one over the other, and what is on them. Back goes
 * to the page below, whatever was done on the one above.
 *
 * [enter] signs in to the LMS with the app's own sign-in, and gives null when it is not open to this one.
 */
class Academic(
    private val scope: CoroutineScope,
    private val client: LearnClient,
    private val store: LearnStore,
    /** Whose LMS it is: a phone may serve two of a family. */
    private val who: () -> String?,
    private val enter: suspend () -> Door?,
    private val signedOut: () -> Unit,
    private val now: () -> Long,
) {
    private val _open = MutableStateFlow(listOf(TODAY))

    /** The open pages: the last one is seen. */
    val open: StateFlow<List<String>> = _open.asStateFlow()

    private val _leaves = MutableStateFlow<Map<String, Leaf>>(emptyMap())
    val leaves: StateFlow<Map<String, Leaf>> = _leaves.asStateFlow()

    private val _said = MutableStateFlow<String?>(null)

    /** Words to show for a moment: "Your work is submitted." */
    val said: StateFlow<String?> = _said.asStateFlow()

    private val door = Mutex()
    private var visit = 0
    private var entered = 0L
    private var csrf: String? = null
    private val jobs = mutableMapOf<String, Job>()

    /** Opens [path] over what is open. A page that is open below is gone back to. */
    fun go(path: String) {
        _open.update { list ->
            val at = list.indexOf(path)
            if (at >= 0) list.take(at + 1) else list + path
        }
        load(path)
    }

    /** False when only the first page is open. */
    fun back(): Boolean {
        if (_open.value.size < 2) return false
        _open.update { it.dropLast(1) }
        // Something may have been done on the page above.
        load(_open.value.last())
        return true
    }

    /** The first page, with [path] over it if one is asked for. */
    fun begin(path: String? = null) {
        _open.value = listOfNotNull(TODAY, path?.takeIf { it != TODAY })
        load(_open.value.last())
    }

    fun again() = load(_open.value.last())

    fun saidIt() {
        _said.value = null
    }

    fun say(words: String?) {
        _said.value = words
    }

    /** Brings the page. What the phone has of it shows at once. */
    fun load(path: String) {
        if (!isDrawn(path)) return
        val bangla = Tongue.bangla
        if (jobs[path]?.isActive == true && _leaves.value[path]?.let { it.loading && it.bangla == bangla } == true) return
        jobs[path]?.cancel()
        put(path) { (if (it.bangla == bangla) it else Leaf(bangla = bangla)).copy(loading = true, error = null) }
        jobs[path] = scope.launch {
            try {
                if (_leaves.value[path]?.sheet == null) {
                    withContext(Dispatchers.IO) { store.page(keyOf(path, bangla)) }?.let { (sheet, at) -> put(path) { if (it.sheet == null) it.copy(sheet = sheet, kept = true, at = at) else it } }
                }
                val sheet = bring(path, bangla)
                put(path) { Leaf(sheet, at = now(), bangla = bangla) }
                withContext(Dispatchers.IO) { store.keep(keyOf(path, bangla), sheet) }
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                put(path) { it.copy(loading = false, error = e.message) }
            }
        }
    }

    /** The next part of a long list. */
    fun more(path: String) {
        val leaf = _leaves.value[path] ?: return
        val part = leaf.sheet?.more ?: return
        if (leaf.loading) return
        put(path) { it.copy(loading = true, error = null) }
        jobs[path] = scope.launch {
            try {
                val next = bring(path + (if ('?' in path) "&" else "?") + "page=$part", leaf.bangla)
                put(path) { it.copy(sheet = it.sheet?.with(next), loading = false) }
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                put(path) { it.copy(loading = false, error = e.message) }
            }
        }
    }

    private fun keyOf(path: String, bangla: Boolean) = "${who()}/${inTongue(path, bangla)}"

    private fun put(path: String, change: (Leaf) -> Leaf) = _leaves.update { it + (path to change(it[path] ?: Leaf(bangla = Tongue.bangla))) }

    private suspend fun bring(path: String, bangla: Boolean): Sheet {
        val sheet = inside { client.page(inTongue(path, bangla)!!) }
        csrf = sheet.frame.csrf ?: csrf
        return sheet
    }

    /** [ask], signed in to the LMS. */
    private suspend fun <T> inside(ask: suspend () -> T): T {
        val mine = visit
        // The website asks about the fees with the app's own sign-in, which lasts an hour.
        if (mine > 0 && now() - entered < FRESH) {
            try {
                return ask()
            } catch (e: ApiException) {
                if (e.code != "unauthorized") throw e
            }
        }
        door.withLock {
            // Another page may have signed in meanwhile.
            if (visit == mine) {
                val start = enter()?.start ?: throw ApiException("learn_closed")
                client.start(start)
                csrf = null
                entered = now()
                visit++
            }
        }
        return ask()
    }

    /** Another student, or signed out: nothing stays. */
    fun forget() {
        jobs.values.forEach { it.cancel() }
        jobs.clear()
        client.leave()
        visit = 0
        csrf = null
        _open.value = listOf(TODAY)
        _leaves.value = emptyMap()
        _said.value = null
    }

    private companion object {
        const val FRESH = 30 * 60_000L
    }
}

/** No network, as the pages say it. */
fun isOffline(message: String?): Boolean = message != null && message == bd.edu.ittc.my.api.errorText(NO_NETWORK)
