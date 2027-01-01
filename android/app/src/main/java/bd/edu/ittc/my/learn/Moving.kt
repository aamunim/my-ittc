package bd.edu.ittc.my.learn

import kotlinx.serialization.Serializable

private const val DAY = 24 * 60

/**
 * One class of one day that is to be held at another time. Times of day are minutes after midnight.
 * [busy]: what is in the way, by day: [[from, to, words], ...]. [usual]: its place in the routine.
 */
@Serializable
data class Moving(
    val title: String = "",
    val sub: String = "",
    val send: String = "",
    /** Where it is moved to already, in words. */
    val moved: String? = null,
    val quick: List<Quick> = emptyList(),
    val days: List<Day> = emptyList(),
    val day: String = "",
    val at: Int = 0,
    val none: Boolean = false,
    val why: String? = null,
    val reasons: List<String> = emptyList(),
    val length: Int = 60,
    val usual: Place = Place(),
    val busy: Map<String, List<Busy>> = emptyMap(),
    /** "32 trainees are told at once." */
    val told: String = "",
) {
    @Serializable
    data class Quick(val title: String = "", val sub: String = "", val day: String = "", val at: Int = 0)

    /** [taken]: the same class is held there already. */
    @Serializable
    data class Day(val day: String = "", val name: String = "", val n: String = "", val words: String = "", val note: String? = null, val taken: Boolean = false)

    @Serializable
    data class Place(val day: String = "", val at: Int = 0)

    @Serializable
    data class Busy(val from: Int = 0, val to: Int = 0, val words: String = "")

    /** What is in the way at [start] on [day], and when it is free after it; null when that day has no time left. */
    fun clash(day: String, start: Int): Pair<String, Int?>? {
        val all = busy[day].orEmpty()
        fun way(at: Int) = all.firstOrNull { it.from < at + length && at < it.to }
        val first = way(start) ?: return null
        var free = start
        while (true) free = way(free)?.to ?: break
        return first.words to free.takeIf { it + length < DAY }
    }

    /** Why it cannot be held then, if so. [today] and [minute] are now. */
    fun wrong(day: String, start: Int, today: String, minute: Int): Wrong? = when {
        day < today || day == today && start + 5 < minute -> Wrong.OVER
        start + length > DAY -> Wrong.LATE
        days.any { it.day == day && it.taken } -> Wrong.TAKEN
        day == usual.day && start == usual.at && moved == null -> Wrong.SAME
        else -> null
    }

    enum class Wrong { OVER, LATE, TAKEN, SAME }
}
