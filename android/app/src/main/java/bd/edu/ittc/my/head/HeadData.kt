package bd.edu.ittc.my.head

import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.span
import java.time.LocalDateTime
import java.time.LocalTime
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Staff attendance, for the principal (docs/app-api.md). Days are "2026-12-29" and times "09:24", as in Dhaka.

/** The answer to a sign-in: [mustChange], the password is the office's. */
@Serializable
data class HeadSignedIn(val session: Session, val name: String = "", @SerialName("must_change_password") val mustChange: Boolean = false)

/** How one day of one person went. [status]: on_time, late, duty, leave, absent, off, waiting (today, not seen yet), ahead. */
interface DayRow {
    val status: String
    val came: String?
    val went: String?
    val lateMin: Int?
    val until: String?
    /** Null when a time of coming or leaving is missing; today it is until now. */
    val insideMin: Int?
    val outsideMin: Int?
    /** Times out, without the leaving. */
    val outs: Int
    val earlyMin: Int?
    /** A day that is over, without a time of leaving. */
    val noOut: Boolean
}

@Serializable
data class HeadDay(
    val day: String,
    val today: String,
    @SerialName("off_why") val offWhy: String? = null,
    val device: Device? = null,
    val hours: Hours = Hours(),
    val tell: Tell? = null,
    val people: List<Row> = emptyList(),
    /** The time there now. */
    val now: String? = null,
    /** With today: who had no time of leaving on the last day before. */
    @SerialName("no_out") val noOut: Forgot? = null,
) {
    /** [state], today only: in, out (since [outSince]) or left. */
    @Serializable
    data class Row(
        val id: String,
        val name: String,
        val post: String = "",
        override val status: String = "",
        override val came: String? = null,
        override val went: String? = null,
        @SerialName("late_min") override val lateMin: Int? = null,
        override val until: String? = null,
        @SerialName("inside_min") override val insideMin: Int? = null,
        @SerialName("outside_min") override val outsideMin: Int? = null,
        override val outs: Int = 0,
        @SerialName("early_min") override val earlyMin: Int? = null,
        @SerialName("no_out") override val noOut: Boolean = false,
        val state: String? = null,
        @SerialName("out_since") val outSince: String? = null,
    ) : DayRow

    @Serializable
    data class Forgot(val day: String, val names: List<String> = emptyList())

    /** Who is to be there: nobody on a holiday. */
    val due: List<Row> get() = people.filter { it.status != "off" }
    val here: List<Row> get() = people.filter { it.status == "on_time" || it.status == "late" || it.status == "off" && it.came != null }
    /** Of those who came today: out now, gone for the day, or inside. */
    val out: List<Row> get() = here.filter { it.state == "out" }.sortedBy { it.outSince }
    val gone: List<Row> get() = here.filter { it.state == "left" }
    val inside: List<Row> get() = here - out.toSet() - gone.toSet()
    val missing: List<Row> get() = people.filter { it.status == "waiting" || it.status == "absent" }
    val away: List<Row> get() = people.filter { it.status == "leave" || it.status == "duty" }
}

/** [state]: ok, cut_off, quiet (it sends only when someone comes, so silence says nothing), none. */
@Serializable
data class Device(val state: String = "none", val seen: String? = null)

/** [weeklyOff]: 0 Sunday to 6 Saturday. */
@Serializable
data class Hours(
    val starts: String = "09:00",
    @SerialName("late_after") val lateAfter: Int = 10,
    val ends: String = "17:00",
    @SerialName("weekly_off") val weeklyOff: List<Int> = emptyList(),
)

/**
 * What the phone tells of: who is not there at [absentAt], a device that is [cutOff], someone who is
 * out longer than [outMin] or leaves [early], and who had no time of leaving the day before ([noOut]).
 */
@Serializable
data class Tell(
    @SerialName("absent_at") val absentAt: String? = null,
    @SerialName("cut_off") val cutOff: Boolean = false,
    @SerialName("out_min") val outMin: Int? = null,
    val early: Boolean = false,
    @SerialName("no_out") val noOut: Boolean = false,
)

/** The same face within [onceMin] minutes counts once; [guess]: in or out is guessed when no button was pressed. */
@Serializable
data class Looks(@SerialName("once_min") val onceMin: Int = 2, val guess: Boolean = true)

@Serializable
data class HeadMonth(val month: String, val to: String, val today: String, val people: List<Row> = emptyList()) {
    @Serializable
    data class Row(
        val id: String,
        val name: String,
        val post: String = "",
        val days: Int = 0,
        @SerialName("on_time") val onTime: Int = 0,
        val late: Int = 0,
        val absent: Int = 0,
        val leave: Int = 0,
        val duty: Int = 0,
        @SerialName("late_min") val lateMin: Int = 0,
        @SerialName("inside_min") val insideMin: Int = 0,
        @SerialName("outside_min") val outsideMin: Int = 0,
        val outs: Int = 0,
        val early: Int = 0,
        @SerialName("no_out") val noOut: Int = 0,
    )

    val days: Int get() = people.maxOfOrNull { it.days } ?: 0
}

@Serializable
data class HeadPerson(val month: String, val today: String, val person: Person, val days: List<Day> = emptyList()) {
    @Serializable
    data class Day(
        val day: String,
        override val status: String = "",
        override val came: String? = null,
        override val went: String? = null,
        @SerialName("late_min") override val lateMin: Int? = null,
        val corrected: Boolean = false,
        val why: String? = null,
        override val until: String? = null,
        @SerialName("off_why") val offWhy: String? = null,
        @SerialName("inside_min") override val insideMin: Int? = null,
        @SerialName("outside_min") override val outsideMin: Int? = null,
        override val outs: Int = 0,
        @SerialName("early_min") override val earlyMin: Int? = null,
        @SerialName("no_out") override val noOut: Boolean = false,
        /** The whole day was corrected, which can be taken back. */
        val marked: Boolean = false,
        val times: List<Look> = emptyList(),
    ) : DayRow
}

/**
 * One time of a day. [kind]: came, out, back, left, seen. [button]: in, out, break_out, break_in, or
 * null. [made]: button, guess, principal; [added]: what the principal's own is taken back by.
 */
@Serializable
data class Look(val at: String, val kind: String, val button: String? = null, val made: String = "", val why: String? = null, val added: Long? = null)

/** Every time of a month. */
@Serializable
data class HeadTimes(val month: String, val times: List<Row> = emptyList()) {
    @Serializable
    data class Row(val name: String, val day: String, val at: String, val kind: String, val button: String? = null, val made: String = "", val why: String? = null)
}

@Serializable
data class Person(
    val id: String,
    val name: String,
    val post: String = "",
    val phone: String? = null,
    @SerialName("device_no") val deviceNo: String? = null,
    @SerialName("to_day") val toDay: String? = null,
)

@Serializable
data class HeadSettings(
    val today: String,
    val device: Device? = null,
    val hours: Hours = Hours(),
    val tell: Tell? = null,
    val holidays: List<Holiday> = emptyList(),
    val people: List<Person> = emptyList(),
    val unknown: List<Unknown> = emptyList(),
    val looks: Looks = Looks(),
    val pressed: Pressed? = null,
) {
    /** Of today's records: how many came with a button. */
    @Serializable
    data class Pressed(val all: Int = 0, val button: Int = 0)

    @Serializable
    data class Holiday(val day: String, val title: String)

    /** A number the device sent that is nobody's on the list. */
    @Serializable
    data class Unknown(@SerialName("device_no") val deviceNo: String, val name: String? = null)
}

/** A question to the server, and what its answer is. [key] is what the answer is kept under. */
class HeadAsk<T : Any>(val key: String, val action: String, val body: JsonObject, val kind: KSerializer<T>)

/** Texts, and null for what is left out. */
fun body(vararg pairs: Pair<String, String?>) = JsonObject(pairs.associate { (k, v) -> k to if (v == null) JsonNull else JsonPrimitive(v) })

fun askDay(day: String?) = HeadAsk("day:${day.orEmpty()}", "day", body("day" to day), HeadDay.serializer())

/** [month]: any day in it. */
fun askMonth(month: String) = HeadAsk("month:$month", "month", body("month" to month), HeadMonth.serializer())

fun askPerson(id: String, month: String) = HeadAsk("person:$id:$month", "person", body("person" to id, "month" to month), HeadPerson.serializer())

fun askTimes(month: String) = HeadAsk("times:$month", "times", body("month" to month), HeadTimes.serializer())

val ASK_SETTINGS = HeadAsk("settings", "settings", JsonObject(emptyMap()), HeadSettings.serializer())

/** What the phone knows of the office's day without asking, to ask only when there may be something to tell. */
@Serializable
data class HeadRules(val hours: Hours, val tell: Tell)

/** Is it worth asking the server at [now]? [told]: the day whose absent ones were told of. */
fun worthAsking(rules: HeadRules?, now: LocalDateTime, told: String?): Boolean {
    if (rules == null) return now.hour in 7..20
    if (now.dayOfWeek.value % 7 in rules.hours.weeklyOff) return false
    val at = now.toLocalTime().toString().take(5)
    // A little after the end too, to hear of who left just before it.
    if (at > LocalTime.parse(rules.hours.ends).let { if (it > LocalTime.of(23, 39)) it else it.plusMinutes(20) }.toString()) return false
    if (at >= rules.hours.starts && (rules.tell.outMin != null || rules.tell.early || rules.tell.noOut)) return true
    if (at > rules.hours.ends) return false
    val absent = rules.tell.absentAt
    return absent != null && at >= absent && told != now.toLocalDate().toString() || rules.tell.cutOff && at >= rules.hours.starts
}

/** Who is not there, for the notification: null when it is not the time, or a holiday, or nobody is missing. */
fun missingNews(day: HeadDay, at: String): List<String>? {
    val from = day.tell?.absentAt ?: return null
    if (day.offWhy != null || at < from) return null
    return day.missing.map { it.name }.ifEmpty { null }
}

/** A notification: told once for each [key], in the place [tag]. */
data class News(val key: String, val tag: String, val title: String, val text: String)

/** Minutes from [from] to [to], both "09:24". */
fun minutesBetween(from: String, to: String): Int = (LocalTime.parse(to).toSecondOfDay() - LocalTime.parse(from).toSecondOfDay()) / 60

/** Who is out too long, who left early, and who had no time of leaving the day before. */
fun inOutNews(day: HeadDay, at: String): List<News> {
    val tell = day.tell ?: return emptyList()
    if (day.offWhy != null) return emptyList()
    val news = mutableListOf<News>()
    val most = tell.outMin
    if (most != null && at <= day.hours.ends) day.out.forEach {
        val since = it.outSince ?: return@forEach
        val out = minutesBetween(since, at)
        if (out >= most) news += News("out ${it.id} $since", "out ${it.id}", say("{0} is out for {1}", it.name, span(out)), say("Out since {0}", clock(since)))
    }
    if (tell.early) day.gone.forEach {
        val early = it.earlyMin ?: return@forEach
        news += News("early ${it.id} ${it.went}", "early ${it.id}", say("{0} left early", it.name), say("At {0}, {1} before the end", clock(it.went), span(early)))
    }
    val before = day.noOut
    if (tell.noOut && before != null && before.names.isNotEmpty()) {
        news += News("no_out ${before.day}", "no_out", say("No time of leaving: {0}", before.names.size), briefDay(before.day) + ": " + before.names.take(12).joinToString(", "))
    }
    return news
}
