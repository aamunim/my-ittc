package bd.edu.ittc.my.head

import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.say
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** The principal's pages, and those of the staff about themselves. */
sealed interface HeadPage {
    data object Today : HeadPage
    /** [day] null: today. */
    data class Everyone(val day: String? = null) : HeadPage
    /** [month]: its first day. */
    data class One(val id: String, val name: String, val month: String) : HeadPage
    /** One day of someone, every time in and out. */
    data class Day(val id: String, val name: String, val day: String) : HeadPage
    /** A time that was missed, or ([at] given) what a record was. */
    data class Time(val id: String, val name: String, val day: String, val at: String? = null, val button: String? = null, val added: Long? = null) : HeadPage
    /** Days of leave or outside duty, from [day]. [self]: the principal's own. */
    data class Correct(val id: String, val name: String, val day: String, val leaveOnly: Boolean = false, val self: Boolean = false) : HeadPage
    /** What is left of everyone's leave; [year] null: this one. */
    data class Leave(val year: Int? = null) : HeadPage
    data class OneLeave(val id: String, val name: String, val year: Int) : HeadPage
    /** How many days of leave a year. */
    data class LeaveRules(val year: Int? = null) : HeadPage
    /** The same for one person, and what they had before the app was in use. */
    data class LeaveOf(val id: String, val name: String, val year: Int) : HeadPage
    /** The day in short, and asking about the office. */
    data object Short : HeadPage
    data object Tasks : HeadPage
    data class Task(val id: Long, val title: String) : HeadPage
    /** [whom]: chosen already. */
    data class NewTask(val today: String, val whom: String? = null) : HeadPage
    /** Says tasks instead of writing them. */
    data object Speak : HeadPage
    /** What was said, word for word. [problem]: the code of why it is not written down. */
    data class Said(val id: String, val problem: String? = null) : HeadPage
    /** Tasks made out of what was said, to look over and give. */
    data class Proposed(val id: String) : HeadPage
    /** [month] null: this one. */
    data class Month(val month: String? = null) : HeadPage
    /** What stands out in a month and the one before. */
    data class Insight(val month: String) : HeadPage
    /** A month of goings out. */
    data class Outs(val month: String) : HeadPage
    data object Settings : HeadPage
    /** What is asked of who goes out. */
    data object OutRules : HeadPage
    /** The office time of each day of the week. */
    data object Week : HeadPage
    /** Who has an office time of their own. */
    data object OwnWeeks : HeadPage
    /** The office time of one of them. */
    data class OwnWeek(val id: String, val name: String) : HeadPage
    data object Holidays : HeadPage
    data object People : HeadPage
    /** The principal says who of the staff they are. */
    data object Me : HeadPage
    /** The principal's own day, going out and leave. */
    data object Self : HeadPage
    /** Someone on the list, or a new one ([id] null). */
    data class Edit(val id: String? = null, val name: String = "", val post: String = "", val phone: String = "", val deviceNo: String = "") : HeadPage
    data object Password : HeadPage
    /** Who is signed in, for themselves: the principal or one of the staff. */
    data object Profile : HeadPage

    // The staff's own; One and Day too, about themselves.
    data object Mine : HeadPage
    /** One's own month, and the leave of a year. [month]: its first day; null: this one. */
    data class MyLeave(val year: Int? = null, val month: String? = null) : HeadPage
    /** [today] is where the days begin to be chosen. */
    data class AskLeave(val today: String) : HeadPage
    data object MyTasks : HeadPage
    data class MyTask(val id: Long, val title: String) : HeadPage
    /** The answer to a task, spoken. */
    data class MyAnswer(val id: Long) : HeadPage
    /** Asks for a later day than [due]. */
    data class MoreTime(val id: Long, val title: String, val due: String) : HeadPage
    data object Account : HeadPage
}

/** An answer of the server: the last [data] stays while a new one is fetched or did not come. */
data class Got(val data: Any? = null, val loading: Boolean = false, val error: String? = null)

/** A thing ticked or not any more, and which press of all it was. */
data class Tick(val on: Boolean, val no: Int)

/**
 * The principal's staff attendance: its pages and what the server answered. Nothing of it is kept on
 * the phone. [canLock]: the phone has a screen lock, so it opens with that; [out] when the sign-in is
 * over; [learn] hears the rules the background watch goes by. One of the staff ([mine]) has it too, with
 * pages about themselves only.
 */
class HeadDesk(
    private val scope: CoroutineScope,
    private val api: ApiClient,
    val auth: Auth,
    private val canLock: () -> Boolean,
    private val now: () -> Long,
    private val learn: (HeadRules) -> Unit,
    private val out: (String) -> Unit,
    /** The address this phone is woken by, when it has one. */
    val phone: () -> String? = { null },
) {
    private val _open = MutableStateFlow<List<HeadPage>>(listOf(HeadPage.Today))
    val open: StateFlow<List<HeadPage>> = _open.asStateFlow()

    private val _got = MutableStateFlow<Map<String, Got>>(emptyMap())
    val got: StateFlow<Map<String, Got>> = _got.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _locked = MutableStateFlow(false)
    /** Nothing is shown until the phone's own lock is opened. */
    val locked: StateFlow<Boolean> = _locked.asStateFlow()

    private val asking = mutableMapOf<String, Job>()
    private var leftAt: Long? = null
    /** What is sent goes one after the other. */
    private val line = Mutex()
    /** Things of one's tasks ticked here, by their ids: every page shows them so until the server's own answer has them. */
    private val _ticks = MutableStateFlow<Map<Long, Tick>>(emptyMap())
    val ticks: StateFlow<Map<Long, Tick>> = _ticks.asStateFlow()
    private var ticked = 0
    private var lastTick: Job? = null
    /** Photos of tasks looked at last, in memory only. */
    private val pictures = LinkedHashMap<String, ByteArray>()
    /** Comments on one's tasks that were typed and not sent, while other pages are open. */
    val unsent = mutableMapOf<Long, String>()
    /** Who signs out while an answer is on its way gets nothing of it. */
    private var turn = 0

    /** It is one of the staff who is signed in, not the principal. */
    var mine = false
        private set

    private val first: HeadPage get() = if (mine) HeadPage.Mine else HeadPage.Today

    /** [fresh]: the password was typed just now. */
    fun begin(fresh: Boolean, mine: Boolean = false) {
        this.mine = mine
        forget()
        _locked.value = !fresh && canLock()
    }

    fun unlock() {
        _locked.value = false
        leftAt = null
    }

    fun left() {
        leftAt = now()
    }

    /** Back at the phone: after a few minutes away it is locked again. */
    fun resumed() {
        val at = leftAt ?: return
        leftAt = null
        if (now() - at > AWAY && canLock()) _locked.value = true
    }

    fun forget() {
        turn++
        asking.values.toList().forEach { it.cancel() }
        asking.clear()
        leftAt = null
        _open.value = listOf(first)
        _got.value = emptyMap()
        pictures.clear()
        unsent.clear()
        _ticks.value = emptyMap()
        lastTick = null
        _busy.value = false
    }

    /** A place of the menu. */
    fun turnTo(page: HeadPage) {
        _open.value = if (page == first) listOf(page) else listOf(first, page)
    }

    fun go(page: HeadPage) = _open.update { it + page }

    /** Another day or month in the same place. */
    fun swap(page: HeadPage) = _open.update { it.dropLast(1) + page }

    fun back() = _open.update { if (it.size > 1) it.dropLast(1) else it }

    fun <T : Any> load(ask: HeadAsk<T>) {
        asking.remove(ask.key)?.cancel()
        put(ask.key) { it.copy(loading = true, error = null) }
        val before = lastTick
        val known = ticked
        asking[ask.key] = scope.launch {
            // What was ticked just now is in the answer.
            before?.join()
            call({ error -> put(ask.key) { it.copy(loading = false, error = error) } }) { token ->
                api.head(token, ask.action, ask.body, ask.kind)
            }?.let { data ->
                put(ask.key) { Got(data) }
                when (data) {
                    is HeadWork -> _ticks.update { all -> all - data.list.map { it.id }.filter { id -> all[id]?.let { it.no <= known } == true }.toSet() }
                    is HeadDay -> if (data.day == data.today && data.tell != null) learn(HeadRules(data.reach ?: data.hours, data.tell, data.outRules?.tell == true, data.me != null && data.outRules?.ask == true))
                    is HeadSettings -> if (data.tell != null) learn(HeadRules(data.reach ?: data.hours, data.tell, data.outRules?.tell == true, data.me != null && data.outRules?.ask == true))
                }
            }
        }
    }

    /** Asked once, for a file; throws when it does not come. */
    suspend fun <T : Any> fetch(ask: HeadAsk<T>): T = auth.call { api.head(it, ask.action, ask.body, ask.kind) }

    /** Sends [body], then [done]; what is wrong goes to [failed]. */
    fun send(action: String, body: JsonObject, failed: (String) -> Unit, done: () -> Unit) = act(failed, { token -> api.headSend(token, action, body) }) { done() }

    /** As [send], when the answer matters. */
    fun <T : Any> sendFor(action: String, body: JsonObject, kind: KSerializer<T>, failed: (String) -> Unit, done: (T) -> Unit) =
        act(failed, { token -> api.head(token, action, body, kind) }, done)

    private fun <T : Any> act(failed: (String) -> Unit, block: suspend (String) -> T, done: (T) -> Unit) {
        if (_busy.value) return
        _busy.value = true
        val mine = turn
        scope.launch {
            val got = line.withLock { call(failed, block) }
            if (mine != turn) return@launch
            _busy.value = false
            if (got != null) done(got)
        }
    }

    /** A thing of a task ticked, or not any more. The page does not wait for it, but what is sent after it does. */
    fun tick(id: Long, on: Boolean, failed: (String) -> Unit) {
        val mine = turn
        val tick = Tick(on, ++ticked)
        _ticks.update { it + (id to tick) }
        lastTick = scope.launch {
            line.withLock {
                if (mine == turn) call({ wrong ->
                    _ticks.update { if (it[id] == tick) it - id else it }
                    failed(wrong)
                }) { token -> api.headSend(token, "my-tick", JsonObject(mapOf("id" to JsonPrimitive(id), "on" to JsonPrimitive(on)))) }
            }
        }
    }

    fun addPhoto(task: Long, jpeg: ByteArray, failed: (String) -> Unit, done: () -> Unit) = act(failed, { token -> api.addTaskPhoto(token, task, jpeg) }) { done() }

    /** Sends a recording to be written down. */
    fun speak(sound: ByteArray, failed: (String) -> Unit, done: (HeadVoice) -> Unit) = act(failed, { token -> api.newVoice(token, sound) }) {
        put(askVoice(it.id).key) { _ -> Got(it) }
        done(it)
    }

    fun ask(question: String, failed: (String) -> Unit, done: (HeadAnswer) -> Unit) = act(failed, { token -> api.headAsk(token, question) }, done)

    /** The words of a recording that is not kept. */
    fun dictate(sound: ByteArray, failed: (String) -> Unit, done: (String) -> Unit) = act(failed, { token -> api.dictate(token, sound) }) { done(it) }

    /** Sends one's spoken answer to a task; [done] gets the recording's id. */
    fun answerTask(task: Long, sound: ByteArray, failed: (String) -> Unit, done: (String) -> Unit) = act(failed, { token -> api.taskAnswer(token, task, sound) }) { done(it.id) }

    /** Has a recording written down that could not be before. */
    fun speakAgain(id: String, failed: (String) -> Unit, done: (HeadVoice) -> Unit) = act(failed, { token -> api.voiceAgain(token, id) }) {
        put(askVoice(id).key) { _ -> Got(it) }
        done(it)
    }

    /** Has tasks proposed out of a recording's words. */
    fun propose(id: String, failed: (String) -> Unit, done: (Drafts) -> Unit) = act(failed, { token -> api.voiceTasks(token, id) }, done)

    /** A recording's sound; throws when it does not come. */
    suspend fun sound(id: String): ByteArray = auth.call { api.voiceSound(it, id) ?: throw ApiException("not_found") }

    /** A photo of a task; null when it did not come. */
    suspend fun picture(id: String): ByteArray? = pictures[id] ?: call({}) { token -> api.taskPhoto(token, id) ?: ByteArray(0) }?.takeIf { it.isNotEmpty() }?.also {
        pictures[id] = it
        while (pictures.size > 12) pictures.remove(pictures.keys.first())
    }

    fun changePassword(current: String, new: String, failed: (String) -> Unit, done: () -> Unit) {
        if (_busy.value) return
        _busy.value = true
        val mine = turn
        scope.launch {
            val signed = call(failed) { token -> api.headPassword(token, current, new) }
            if (mine != turn) return@launch
            _busy.value = false
            if (signed != null) {
                auth.start(signed.session)
                done()
            }
        }
    }

    private suspend fun <T : Any> call(failed: (String) -> Unit, block: suspend (String) -> T): T? {
        val mine = turn
        return try {
            auth.call(block).takeIf { mine == turn }
        } catch (_: SignedOut) {
            if (mine == turn) out(say("Please sign in again."))
            null
        } catch (e: ApiException) {
            when {
                mine != turn -> Unit
                // The panel gave the sign-in to somebody else, or made a new password.
                e.code == "unauthorized" || e.code == "not_principal" || e.code == "password_change_required" -> out(e.message)
                else -> failed(e.message)
            }
            null
        }
    }

    private fun put(key: String, change: (Got) -> Got) = _got.update { it + (key to change(it[key] ?: Got())) }

    private companion object {
        const val AWAY = 3 * 60_000L
    }
}
