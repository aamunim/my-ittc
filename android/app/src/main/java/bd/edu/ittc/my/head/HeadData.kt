package bd.edu.ittc.my.head

import bd.edu.ittc.my.api.Session
import java.time.LocalDateTime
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
) {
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
    ) : DayRow

    /** Who is to be there: nobody on a holiday. */
    val due: List<Row> get() = people.filter { it.status != "off" }
    val here: List<Row> get() = people.filter { it.status == "on_time" || it.status == "late" || it.status == "off" && it.came != null }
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

/** What the phone tells of: who is not there at [absentAt], and a device that is [cutOff]. */
@Serializable
data class Tell(@SerialName("absent_at") val absentAt: String? = null, @SerialName("cut_off") val cutOff: Boolean = false)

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
    ) : DayRow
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
) {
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

val ASK_SETTINGS = HeadAsk("settings", "settings", JsonObject(emptyMap()), HeadSettings.serializer())

/** What the phone knows of the office's day without asking, to ask only when there may be something to tell. */
@Serializable
data class HeadRules(val hours: Hours, val tell: Tell)

/** Is it worth asking the server at [now]? [told]: the day whose absent ones were told of. */
fun worthAsking(rules: HeadRules?, now: LocalDateTime, told: String?): Boolean {
    if (rules == null) return now.hour in 7..20
    if (now.dayOfWeek.value % 7 in rules.hours.weeklyOff) return false
    val at = now.toLocalTime().toString().take(5)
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
