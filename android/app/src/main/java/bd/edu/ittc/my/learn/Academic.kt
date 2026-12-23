package bd.edu.ittc.my.learn

import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.Tongue
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject

/** The LMS's first page. */
const val TODAY = "learn"

/** The pages the app draws itself. The others are still shown as the website's own (ui/Learn.kt). */
private val DRAWN = listOf(
    Regex("learn"),
    Regex("learn/routine"),
    Regex("learn/subjects"),
    Regex("learn/subjects/\\d+"),
    Regex("learn/subjects/lesson/\\d+"),
    Regex("learn/materials"),
    Regex("learn/materials/\\d+"),
    Regex("learn/work"),
    Regex("learn/work/\\d+"),
    Regex("learn/quizzes"),
    Regex("learn/quizzes/\\d+"),
    Regex("learn/quizzes/practice/\\d+"),
    Regex("learn/questions"),
    Regex("learn/questions/\\d+"),
    Regex("learn/questions/ask"),
    Regex("learn/marks"),
    Regex("learn/attendance"),
    Regex("learn/teaching"),
    Regex("learn/teaching/\\d+"),
    Regex("learn/teaching/edit(/\\d+)?"),
    Regex("learn/notices"),
)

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

    /** Opens [path] in place of the page seen: the next lesson after this one. Back goes to the page below both. */
    fun follow(path: String) {
        _open.update { list -> if (list.size < 2) list + path else list.dropLast(1).let { below -> below.indexOf(path).let { at -> if (at >= 0) below.take(at + 1) else below + path } } }
        load(path)
    }

    /** The same after the form on [from] is sent, unless that page was left meanwhile. */
    fun follow(path: String?, from: String) {
        if (path != null && _open.value.last() == from) follow(path)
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
                if (path == TODAY && !sheet.frame.shut) ahead(bangla)
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                put(path) { it.copy(loading = false, error = e.message) }
            }
        }
    }

    private var ahead: Job? = null

    /**
     * Keeps the pages a student needs most, a little after the first one, so that they open without internet
     * too: also those not opened yet. Twice a day at the most, one at a time. Never the notices: seeing them
     * marks them as read.
     */
    private fun ahead(bangla: Boolean) {
        if (ahead?.isActive == true) return
        ahead = scope.launch {
            delay(AHEAD_AFTER)
            val pages = AHEAD.toMutableList()
            var at = 0
            try {
                while (at < pages.size) {
                    val path = pages[at++]
                    val key = keyOf(path, bangla)
                    val had = withContext(Dispatchers.IO) { store.page(key) }?.takeIf { now() - it.second < HALF_DAY }?.first
                    val sheet = had ?: try {
                        bring(path, bangla)
                    } catch (e: ApiException) {
                        // One that is gone does not keep the others back.
                        if (e.code == "not_found") continue else throw e
                    }
                    if (had == null) withContext(Dispatchers.IO) { store.keep(key, sheet) }
                    if (path == SUBJECTS) runCatching { sheet.read(Courses.serializer()) }.getOrNull()?.subjects?.take(MOST_SUBJECTS)?.forEach { pages += "$SUBJECTS/${it.id}" }
                }
            } catch (_: SignedOut) {
                // The page that is seen says it.
            } catch (_: ApiException) {
                // Next time.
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

    private val _busy = MutableStateFlow<Set<String>>(emptySet())

    /** The forms being sent, by their address. */
    val busy: StateFlow<Set<String>> = _busy.asStateFlow()

    /**
     * Sends a form to [path] once, however often it is pressed. [done] gets the website's answer; what it
     * says is shown. Without [failed] what went wrong is shown too.
     */
    fun send(path: String, fields: JsonObject = JsonObject(emptyMap()), method: String = "POST", files: List<Pair<String, File>> = emptyList(), failed: ((String) -> Unit)? = null, done: (Done) -> Unit = {}) {
        if (path in _busy.value) return
        _busy.update { it + path }
        val bangla = Tongue.bangla
        sending += scope.launch {
            try {
                val answer = post(path, bangla, fields, method, files)
                (answer.ok ?: answer.notice)?.let { _said.value = it }
                done(answer)
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                if (failed != null) failed(e.message) else _said.value = e.message
            } finally {
                _busy.update { it - path }
            }
        }
        sending.removeAll { it.isCompleted }
    }

    private suspend fun post(path: String, bangla: Boolean, fields: JsonObject, method: String = "POST", files: List<Pair<String, File>> = emptyList()): Done = inside {
        val key = csrf ?: client.page(inTongue(TODAY, bangla)!!).frame.csrf.orEmpty().also { csrf = it }
        client.send(method, inTongue(path, bangla)!!, key, fields, files)
    }

    private val sending = mutableListOf<Job>()

    private val quizzes = mutableMapOf<Long, Answering>()

    /** The quiz on [path] being answered. It goes on while other pages are open. [leaf] is that page. */
    fun answering(path: String, sheet: Exam, leaf: Leaf): Answering = quizzes.getOrPut(sheet.attempt) {
        val bangla = leaf.bangla
        Answering(
            scope,
            sheet.questions.withIndex().mapNotNull { (i, q) -> q.mine?.let { i to it } }.toMap(),
            // It was so long when the page came.
            sheet.left?.let { leaf.at + it * 1000L },
            now,
            send = {
                try {
                    post("learn/quizzes/answers/${sheet.attempt}", bangla, it)
                } catch (_: SignedOut) {
                    signedOut()
                }
            },
            ended = {
                // Its page is the result now. The quiz stays here until that has come.
                load(path)
            },
        )
    }

    /** Brings a file of the LMS to [place]. */
    suspend fun bring(url: String, place: File, came: (Float) -> Unit = {}) = inside { client.file(url, place, came) }

    /** The same, also when its page is left meanwhile. */
    fun download(url: String, place: File, done: (File) -> Unit) {
        if (url in _busy.value) return
        _busy.update { it + url }
        sending += scope.launch {
            try {
                bring(url, place)
                done(place)
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                _said.value = e.message
            } finally {
                _busy.update { it - url }
            }
        }
    }

    /** What was typed and could not be saved yet, by its form's address. */
    val drafts = mutableMapOf<String, String>()

    private val written = mutableMapOf<String, Pair<String, Long>>()

    /** [text] is saved by the form at [form]: what the phone has of its page is older now. */
    fun wrote(form: String, text: String) {
        written[form] = text to now()
    }

    /** What the form at [form] has: [saved] of [leaf], or what was saved after that came. */
    fun textOf(form: String, saved: String, leaf: Leaf): String = written[form]?.takeIf { it.second >= leaf.at }?.first ?: saved

    /** Another student, or signed out: nothing stays. */
    fun forget() {
        jobs.values.forEach { it.cancel() }
        jobs.clear()
        ahead?.cancel()
        sending.forEach { it.cancel() }
        sending.clear()
        drafts.clear()
        written.clear()
        quizzes.values.forEach { it.stop() }
        quizzes.clear()
        client.leave()
        visit = 0
        csrf = null
        _open.value = listOf(TODAY)
        _leaves.value = emptyMap()
        _said.value = null
    }

    private companion object {
        const val FRESH = 30 * 60_000L
        const val HALF_DAY = 12 * 3600_000L
        const val AHEAD_AFTER = 2000L
        const val MOST_SUBJECTS = 8
        const val SUBJECTS = "learn/subjects"
        val AHEAD = listOf("learn/routine", "learn/work", SUBJECTS, "learn/materials", "learn/marks", "learn/attendance")
    }
}

/** No network, as the pages say it. */
fun isOffline(message: String?): Boolean = message != null && message == bd.edu.ittc.my.api.errorText(NO_NETWORK)
