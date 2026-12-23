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
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A quiz being answered. Each choice is sent at once, and again until it arrives, also when another page
 * is looked at meanwhile. It ends by itself when the time is up. The website keeps the real time.
 *
 * [ends] is in epoch milliseconds, null without a limit. [send] throws "over" when it has ended there.
 * [ended] is called once.
 */
class Answering(
    private val scope: CoroutineScope,
    mine: Map<Int, Int>,
    val ends: Long?,
    private val now: () -> Long,
    private val send: suspend (JsonObject) -> Unit,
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

    private var dirty = false
    private var work: Job? = null
    private val clock = ends?.let { end ->
        scope.launch {
            // The phone may sleep: it goes by the time, not by its own ticks.
            while (now() < end) delay((end - now()).coerceIn(1, 1000))
            finish()
        }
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
                    val answers = JsonObject(_chosen.value.entries.associate { "${it.key}" to JsonPrimitive(it.value) })
                    send(JsonObject(if (last) mapOf("a" to answers) else mapOf("a" to answers, "save" to JsonPrimitive(1))))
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
