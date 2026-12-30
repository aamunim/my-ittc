package bd.edu.ittc.my.head

import java.time.LocalTime

/** When everybody came, for the picture of the day: a column for each [step] minutes, on both sides of the office's start. */
class Arrivals(val step: Int, val columns: List<Column>, /** Marked present, without a time. */ val untimed: List<HeadDay.Row>) {
    /** [from]: minutes after midnight; [first]: it begins as the office does. */
    class Column(val from: Int, val first: Boolean, val people: List<HeadDay.Row>)
}

private const val MOST = 6
private val STEPS = listOf(15, 30, 60, 120, 240)

private fun minuteOf(at: String): Int = LocalTime.parse(at).toSecondOfDay() / 60

/** Never more than six columns: the later the last one came, the wider each is. */
fun arrivals(day: HeadDay): Arrivals {
    val starts = minuteOf(day.hours.starts)
    val timed = day.here.mapNotNull { one -> one.came?.let { minuteOf(it) - starts to one } }.sortedBy { it.first }
    fun ends(step: Int): IntRange {
        val at = timed.map { it.first.floorDiv(step) }
        return minOf(at.minOrNull() ?: -1, -1)..maxOf(at.maxOrNull() ?: 0, 0)
    }
    val step = STEPS.firstOrNull { ends(it).count() <= MOST } ?: STEPS.last()
    val columns = ends(step).map { n -> Arrivals.Column(starts + n * step, n == 0, timed.filter { it.first.floorDiv(step) == n }.map { it.second }) }
    return Arrivals(step, columns, day.here.filter { it.came == null })
}

/** The days of a month's lines that say something of anybody: the holidays of all are left out. */
fun shownDays(lines: List<String>): List<Int> = (0 until (lines.maxOfOrNull { it.length } ?: 0)).filter { i -> lines.any { it.getOrElse(i) { '-' } != '-' } }

/** A stretch of one's day, in minutes after midnight, in the office or [out] of it. */
data class Stretch(val from: Int, val to: Int, val out: Boolean)

/** The day's stretches out of its times, until [now] when they have not left. */
fun stretches(times: List<Look>, now: String?): List<Stretch> {
    val seen = times.filter { it.kind != "seen" }.sortedBy { it.at }
    return seen.mapIndexedNotNull { i, look ->
        if (look.kind == "left") return@mapIndexedNotNull null
        val from = minuteOf(look.at)
        val to = seen.getOrNull(i + 1)?.at?.let(::minuteOf) ?: now?.let(::minuteOf) ?: from
        Stretch(from, to, look.kind == "out").takeIf { to > from }
    }
}

/** Minutes after midnight they come at on average, and those they are inside for on a whole day. */
fun usualOf(days: List<HeadPerson.Day>): Pair<Int?, Int?> {
    val came = days.filter { it.status == "on_time" || it.status == "late" }.mapNotNull { it.came?.let(::minuteOf) }
    val inside = days.filter { it.went != null }.mapNotNull { it.insideMin }
    fun mid(of: List<Int>) = if (of.isEmpty()) null else (of.sum() + of.size / 2) / of.size
    return mid(came) to mid(inside)
}
