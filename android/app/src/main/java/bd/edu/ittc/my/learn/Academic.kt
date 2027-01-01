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
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject

/** The LMS's first page. */
const val TODAY = "learn"

/** Places of the menu that are no page of the website. */
const val ACCOUNT = "app/account"
const val OFFICE_SITE = "app/website"
const val OFFICE_LMS = "app/lms"

/** The pages the app draws itself. The others are still shown as the website's own (ui/Learn.kt). */
private val DRAWN = listOf(
    Regex("learn"),
    Regex("learn/routine"),
    Regex("learn/subjects"),
    Regex("learn/subjects/\\d+"),
    Regex("learn/subjects/lesson/\\d+"),
    Regex("learn/recordings/\\d+"),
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
    Regex("learn/questions/common"),
    Regex("learn/marks"),
    Regex("learn/marks/sheet"),
    Regex("learn/attendance"),
    Regex("learn/attendance/online/\\d+"),
    Regex("learn/online"),
    Regex("learn/teaching"),
    Regex("learn/teaching/\\d+"),
    Regex("learn/teaching/edit(/\\d+)?"),
    Regex("learn/notices(/\\d+)?"),
    Regex("learn/teaching/portfolio(/\\d+)?"),
    // A teacher's.
    Regex("learn/work/edit(/\\d+)?"),
    Regex("learn/work/paper/\\d+"),
    Regex("learn/quizzes/edit(/\\d+)?"),
    Regex("learn/quizzes/bank(/\\d+){0,2}"),
    Regex("learn/subjects/\\d+/edit-(lesson|material|recording)(/\\d+)?"),
    Regex("learn/attendance/\\d+/[\\d-]+"),
    Regex("learn/attendance/guest/\\d+"),
    Regex("learn/routine/\\d+/[\\d-]+(/live)?"),
    Regex("learn/move/\\d+/[\\d-]+"),
    Regex("learn/held/\\d+"),
    Regex("learn/teaching/observe/\\d+(/\\d+)?"),
    // The teachers' repository, beside the LMS.
    Regex("teachers"),
    Regex("teachers/\\d+"),
    Regex("teachers/edit/(class|files|item)/\\d+"),
    // The office's.
    Regex("staff/app(/[a-z\\d/-]+)?"),
)

fun isDrawn(path: String): Boolean = path.substringBefore('?').let { p -> DRAWN.any { it.matches(p) } }

/** The page of the website that [path] is a part of: a subject of the repository comes with all its classes, so that they open without internet too. */
internal fun wholeOf(path: String): String = if (path.startsWith("teachers/")) path.substringBefore('?') else path

/** What the app has of a page. [sheet] stays while a newer one is [loading], and when that fails ([error]). */
data class Leaf(
    val sheet: Sheet? = null,
    val loading: Boolean = false,
    val error: String? = null,
    /** [sheet] is the copy kept on the phone: it came at [at] (epoch milliseconds). */
    val kept: Boolean = false,
    val at: Long = 0,
    val bangla: Boolean = false,
) {
    /** It is what the website has now: a form filled in from it does not write older words over newer ones. */
    val fresh: Boolean get() = sheet != null && !kept && !loading && error == null
}

/**
 * The LMS of a trainee or a teacher: which of its pages are open, one over the other, and what is on them. Back goes
 * to the page below, whatever was done on the one above.
 *
 * [enter] signs in to the LMS with the app's own sign-in, and gives null when it is not open to this one.
 * A teacher has signed in with a password ([LearnClient.login]) and has none.
 */
class Academic(
    private val scope: CoroutineScope,
    private val client: LearnClient,
    private val store: LearnStore,
    /** Whose LMS it is: a phone may serve two of a family. */
    private val who: () -> String?,
    private val enter: (suspend () -> Door?)?,
    private val signedOut: () -> Unit,
    private val now: () -> Long,
    /** The page under all others: the LMS's, or the office's ([OFFICE]). */
    private val first: String = TODAY,
) {
    val teacher: Boolean = enter == null
    val office: Boolean = first == OFFICE

    private val _open = MutableStateFlow(listOf(first))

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

    /** Closes the page at [from], when it is still the one seen. */
    fun leave(from: String) {
        if (_open.value.last() == from) back()
    }

    /** The first page, with [path] over it if one is asked for. */
    fun begin(path: String? = null) {
        _open.value = listOfNotNull(first, path?.takeIf { it != first })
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
    fun load(page: String) {
        val path = wholeOf(page)
        if (!isDrawn(path)) return
        val bangla = Tongue.bangla
        if (jobs[path]?.isActive == true && _leaves.value[path]?.let { it.loading && it.bangla == bangla } == true) return
        jobs[path]?.cancel()
        // What went wrong before stays written over an older copy until this has ended: the page does not jump.
        put(path) { (if (it.bangla == bangla) it else Leaf(bangla = bangla)).let { had -> had.copy(loading = true, error = had.error.takeIf { had.sheet != null }) } }
        jobs[path] = scope.launch {
            try {
                if (_leaves.value[path]?.sheet == null) {
                    withContext(Dispatchers.IO) { store.page(keyOf(path, bangla)) }?.let { (sheet, at) -> put(path) { if (it.sheet == null) it.copy(sheet = sheet, kept = true, at = at) else it } }
                }
                val sheet = bring(path, bangla)
                // Nothing new: what is seen is not drawn again.
                put(path) { had -> Leaf(had.sheet?.takeIf(sheet::same) ?: sheet, at = now(), bangla = bangla) }
                withContext(Dispatchers.IO) { store.keep(keyOf(path, bangla), sheet) }
                if (path == TODAY && !sheet.frame.shut) ahead(bangla, sheet)
                // The internet is there.
                if (!office) giveLater()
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
    private fun ahead(bangla: Boolean, today: Sheet) {
        if (ahead?.isActive == true) return
        ahead = scope.launch {
            delay(AHEAD_AFTER)
            val pages = (if (teacher) STAFF_AHEAD else AHEAD).toMutableList()
            // The rolls of today are called in rooms without internet.
            if (teacher) pages += runCatching { today.read(Desk.serializer()) }.getOrNull()?.classes.orEmpty().mapNotNull { it.call }
            var at = 0
            try {
                while (at < pages.size) {
                    val path = pages[at++]
                    val key = keyOf(path, bangla)
                    val had = withContext(Dispatchers.IO) { store.page(key) }?.takeIf { now() - it.second < HALF_DAY }?.first
                    val sheet = had ?: try {
                        // Nobody has seen it yet: what it would mark as read stays new.
                        bring(if (path.startsWith("$REPO/")) "$path?ahead=1" else path, bangla)
                    } catch (e: ApiException) {
                        // One that is gone does not keep the others back.
                        if (e.code == "not_found") continue else throw e
                    }
                    if (had == null) withContext(Dispatchers.IO) { store.keep(key, sheet) }
                    if (path == SUBJECTS) runCatching { sheet.read(Courses.serializer()) }.getOrNull()?.subjects?.take(MOST_SUBJECTS)?.forEach { pages += "$SUBJECTS/${it.id}" }
                    // The files of their own classes, by name: those saved on the phone open from there.
                    if (path == REPO) runCatching { sheet.read(Repo.serializer()) }.getOrNull()?.subjects?.filter { it.mine }?.take(MOST_SUBJECTS)?.forEach { pages += "$REPO/${it.id}" }
                    // And classes are observed in schools without it.
                    if (path == TEACHING && teacher) runCatching { sheet.read(Trainees.serializer()) }.getOrNull()?.let { all -> pages += all.waiting.mapNotNull { it.to } + all.trainees.map { "$TEACHING/observe/${it.id}" } }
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
        if (enter == null) return known(ask)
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
                val start = enter.invoke()?.start ?: throw ApiException("learn_closed")
                client.start(start)
                csrf = null
                entered = now()
                visit++
            }
        }
        return ask()
    }

    /** [ask], by a teacher. The page a form came from may be of an older sign-in: it is asked twice. */
    private suspend fun <T> known(ask: suspend () -> T): T {
        repeat(2) {
            try {
                return ask()
            } catch (e: ApiException) {
                if (e.code != "unauthorized") throw e
                csrf = null
            }
        }
        throw SignedOut()
    }

    private val _later = MutableStateFlow<List<Later>?>(null)

    /** What waits for the internet, by [give]. */
    val later: StateFlow<List<Later>?> = _later.asStateFlow()

    private var giving: Job? = null
    private val wake = Channel<Unit>(Channel.CONFLATED)

    private suspend fun waits(change: (List<Later>) -> List<Later>) {
        val had = _later.value ?: withContext(Dispatchers.IO) { store.later }
        val all = change(had)
        _later.value = all
        if (all != had) withContext(Dispatchers.IO) { store.later = all }
    }

    /**
     * Sends the points of a class observed. Without internet they wait on the phone and go by themselves
     * when it is back. [done] is called either way.
     */
    fun give(path: String, fields: JsonObject, done: () -> Unit) {
        if (path in _busy.value) return
        _busy.update { it + path }
        val bangla = Tongue.bangla
        // Older points of the same class must not come after these.
        giving?.cancel()
        sending += scope.launch {
            suspend fun keep() = waits { all -> all.filter { it.path != path || !path.matches(ONE_CLASS) } + Later(now(), path, fields) }
            try {
                post(path, bangla, fields)
                // Points given before to the same class are older.
                if (path.matches(ONE_CLASS)) waits { all -> all.filter { it.path != path } }
                _said.value = bd.edu.ittc.my.util.say("Given to the trainee.")
                done()
            } catch (_: SignedOut) {
                keep()
                signedOut()
            } catch (e: ApiException) {
                if (e.code != NO_NETWORK) {
                    _said.value = e.message
                } else {
                    keep()
                    _said.value = bd.edu.ittc.my.util.say("No internet. The points are kept on this phone and go by themselves when it is back.")
                    done()
                }
            } finally {
                _busy.update { it - path }
                giveLater()
            }
        }
    }

    /** What waits, one after another, until all of it is gone. */
    fun giveLater() {
        if (!teacher) return
        if (giving?.isActive == true) {
            wake.trySend(Unit)
            return
        }
        giving = scope.launch {
            waits { it }
            while (true) {
                val one = _later.value?.firstOrNull() ?: return@launch
                try {
                    post(one.path, Tongue.bangla, one.fields)
                    waits { it - one }
                    _said.value = bd.edu.ittc.my.util.say("The points kept on this phone are given to the trainee.")
                } catch (_: SignedOut) {
                    return@launch
                } catch (e: ApiException) {
                    if (e.code in NOT_NOW) {
                        withTimeoutOrNull(60_000) { wake.receive() }
                    } else {
                        // It will never be taken.
                        waits { it - one }
                        _said.value = bd.edu.ittc.my.util.say("Points kept on this phone were not taken: {0}", e.message)
                    }
                }
            }
        }
    }

    private val _busy = MutableStateFlow<Set<String>>(emptySet())

    /** The forms being sent, by their address. */
    val busy: StateFlow<Set<String>> = _busy.asStateFlow()

    /**
     * Sends a form to [path] once, however often it is pressed. [done] gets the website's answer; what it
     * says is shown. Without [failed] what went wrong is shown too. With [sent] the files go one by one, so that
     * only each has a limit, and it is told of each that is there.
     */
    fun send(path: String, fields: JsonObject = JsonObject(emptyMap()), method: String = "POST", files: List<Pair<String, File>> = emptyList(), sent: ((File) -> Unit)? = null, failed: ((String) -> Unit)? = null, done: (Done) -> Unit = {}) {
        if (path in _busy.value) return
        _busy.update { it + path }
        val bangla = Tongue.bangla
        sending += scope.launch {
            try {
                var answer = Done()
                (if (sent != null && files.size > 1) files.map(::listOf) else listOf(files)).forEach { some ->
                    answer = post(path, bangla, fields, method, some)
                    some.forEach { sent?.invoke(it.second) }
                }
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
        val key = csrf ?: client.page(inTongue(first, bangla)!!).frame.csrf.orEmpty().also { csrf = it }
        client.send(method, inTongue(path, bangla)!!, key, fields, files)
    }

    private val sending = mutableListOf<Job>()

    private val quizzes = mutableMapOf<Long, Answering>()

    /** When those ended. */
    private val over = mutableMapOf<Long, Long>()

    /** The quiz on [path] being answered. It goes on while other pages are open. [leaf] is that page. */
    fun answering(path: String, sheet: Exam, leaf: Leaf): Answering {
        // Taken once more it has the same number: a page that came after the end begins it anew.
        if (over[sheet.attempt]?.let { leaf.at > it } == true) {
            over -= sheet.attempt
            quizzes -= sheet.attempt
        }
        return quizzes.getOrPut(sheet.attempt) { newAnswering(path, sheet, leaf) }
    }

    private fun newAnswering(path: String, sheet: Exam, leaf: Leaf): Answering {
        val bangla = leaf.bangla
        return Answering(
            scope,
            sheet.questions.withIndex().mapNotNull { (i, q) -> q.mine?.let { i to it } }.toMap(),
            // It was so long when the page came.
            sheet.left?.let { leaf.at + it * 1000L },
            now,
            send = {
                try {
                    post("learn/quizzes/answers/${sheet.attempt}", bangla, it).left
                } catch (_: SignedOut) {
                    signedOut()
                    null
                }
            },
            ended = {
                // Its page is the result now. The quiz stays here until that has come.
                over[sheet.attempt] = now()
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

    /** Several, one after another. [done] when all are there. */
    fun download(files: List<Pair<String, File>>, done: () -> Unit) {
        val new = files.filter { it.first !in _busy.value }
        val urls = new.map { it.first }.toSet()
        if (new.isEmpty()) return
        _busy.update { it + urls }
        sending += scope.launch {
            try {
                new.forEach { (url, place) ->
                    bring(url, place)
                    _busy.update { it - url }
                }
                done()
            } catch (_: SignedOut) {
                signedOut()
            } catch (e: ApiException) {
                _said.value = e.message
            } finally {
                _busy.update { it - urls }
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
        giving?.cancel()
        _later.value = null
        _busy.value = emptySet()
        sending.forEach { it.cancel() }
        sending.clear()
        drafts.clear()
        written.clear()
        quizzes.values.forEach { it.stop() }
        quizzes.clear()
        over.clear()
        client.leave()
        visit = 0
        csrf = null
        _open.value = listOf(first)
        _leaves.value = emptyMap()
        _said.value = null
    }

    private companion object {
        const val FRESH = 30 * 60_000L
        const val HALF_DAY = 12 * 3600_000L
        const val AHEAD_AFTER = 2000L
        const val MOST_SUBJECTS = 8
        const val SUBJECTS = "learn/subjects"
        const val TEACHING = "learn/teaching"
        const val REPO = "teachers"
        const val COMMON = "learn/questions/common"

        /** A class the trainee wrote: it has its own number. */
        val ONE_CLASS = Regex(".*/observe/\\d+/\\d+")
        val NOT_NOW = setOf(NO_NETWORK, "failed", "unavailable", "too_many_requests")
        val STAFF_AHEAD = listOf("learn/routine", TEACHING, "learn/work", SUBJECTS, REPO, "learn/materials", COMMON)
        val AHEAD = listOf("learn/routine", "learn/work", SUBJECTS, "learn/materials", "learn/marks", "learn/attendance", COMMON)
    }
}

/** No network, as the pages say it. */
fun isOffline(message: String?): Boolean = message != null && message == bd.edu.ittc.my.api.errorText(NO_NETWORK)
