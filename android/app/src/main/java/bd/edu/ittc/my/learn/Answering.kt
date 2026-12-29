package bd.edu.ittc.my.learn

import bd.edu.ittc.my.api.ApiException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs

/**
 * A quiz being answered. Each choice is sent at once, and again until it arrives, also when another page
 * is looked at meanwhile. It ends by itself when the time is up. The website keeps the real time.
 *
 * [until] is in epoch milliseconds, null without a limit. [send] gives the seconds left now, for the teacher may
 * change when the quiz closes, and throws "over" when it has ended there.
 * [ended] is called once.
 */
class Answering(
    private val scope: CoroutineScope,
    mine: Map<Int, Int>,
    until: Long?,
    private val now: () -> Long,
    private val send: suspend (JsonObject) -> Int?,
    private val ended: () -> Unit,
) {
    private val _chosen = MutableStateFlow(mine)

    /** The number of the option chosen, by the question's. */
    val chosen: StateFlow<Map<Int, Int>> = _chosen.asStateFlow()

    private val _trouble = MutableStateFlow<String?>(null)

    /** Why the last choice did not arrive. It is tried again. */
    val trouble: StateFlow<String?> = _trouble.asStateFlow()

    private val _ending = MutableStateFlow(false)
    val ending: StateFlow<Boolean> = _ending.asStateFlow()

    private val _ends = MutableStateFlow(until)

    /** When it ends by this phone's clock. */
    val ends: StateFlow<Long?> = _ends.asStateFlow()

    // What is sent first arrives first: older answers must not come after newer ones.
    private val line = Mutex()

    private var dirty = false
    private var work: Job? = null
    private val clock = until?.let {
        scope.launch {
            do {
                // The phone may sleep: it goes by the time, not by its own ticks.
                while (now() < _ends.value!!) delay((_ends.value!! - now()).coerceIn(1, 1000))
                // The website may give more time by now.
                try {
                    withTimeoutOrNull(5000) { tell(last = false) }
                } catch (_: ApiException) {
                }
            } while (now() < _ends.value!!)
            finish()
        }
    }

    private suspend fun tell(last: Boolean) = line.withLock {
        val answers = JsonObject(_chosen.value.entries.associate { "${it.key}" to JsonPrimitive(it.value) })
        val left = send(JsonObject(if (last) mapOf("a" to answers) else mapOf("a" to answers, "save" to JsonPrimitive(1)))) ?: return@withLock
        val told = now() + left * 1000L
        // A second or two is only the way here.
        _ends.update { if (it == null || abs(told - it) <= 2000) it else told }
    }

    fun choose(question: Int, option: Int) {
        if (_ending.value || _chosen.value[question] == option) return
        _chosen.update { it + (question to option) }
        dirty = true
        go()
    }

    fun finish() {
        if (_ending.value) return
        _ending.value = true
        // One that waits to try again need not wait longer.
        if (_trouble.value != null) work?.cancel()
        go()
    }

    fun stop() {
        clock?.cancel()
        work?.cancel()
    }

    private fun go() {
        if (work?.isActive == true && work?.isCancelled != true) return
        work = scope.launch {
            var wait = 2000L
            while (dirty || _ending.value) {
                val last = _ending.value
                dirty = false
                try {
                    tell(last)
                    _trouble.value = null
                    wait = 2000
                    if (last) return@launch over()
                } catch (e: ApiException) {
                    // Not found: another practice took its place.
                    if (e.code == OVER || e.code == "not_found") return@launch over()
                    dirty = true
                    _trouble.value = e.message
                    delay(wait)
                    wait = (wait * 2).coerceAtMost(15_000)
                }
            }
        }
    }

    private fun over() {
        _ending.value = true
        clock?.cancel()
        ended()
    }

    companion object {
        const val OVER = "over"
    }
}
