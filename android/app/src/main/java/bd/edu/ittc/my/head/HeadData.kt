package bd.edu.ittc.my.head

import bd.edu.ittc.my.api.Session
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.span
import bd.edu.ittc.my.util.weekday
import java.time.LocalDateTime
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Staff attendance, for the principal (docs/app-api.md). Days are "2026-12-29" and times "09:24", as in Dhaka.

/** The answer to a sign-in: [mustChange], the password is the office's; [web], it was the email of the website's staff sign-in. */
@Serializable
data class HeadSignedIn(val session: Session, val name: String = "", @SerialName("must_change_password") val mustChange: Boolean = false, val kind: String = "principal", val web: String? = null)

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
    /** Of a day of leave: casual or medical. */
    val leaveKind: String?
}

@Serializable
data class HeadDay(
    val day: String,
    val today: String,
    @SerialName("off_why") val offWhy: String? = null,
    val device: Device? = null,
    val hours: Hours = Hours(),
    /** From the first who starts to the last who ends; null: an older server, where all have the office's time. */
    val reach: Hours? = null,
    val tell: Tell? = null,
    val people: List<Row> = emptyList(),
    /** The time there now. */
    val now: String? = null,
    /** With today: who had no time of leaving on the last day before. */
    @SerialName("no_out") val noOut: Forgot? = null,
    /** Leave that waits for an answer. */
    val asks: List<LeaveAsk> = emptyList(),
    /** Tasks that wait to be checked. */
    val tasks: List<HeadTask> = emptyList(),
    /** Tasks somebody asks more time for. */
    val times: List<HeadTask> = emptyList(),
    /** Every going out of the day. */
    val outings: List<Outing> = emptyList(),
    /** Null: an older server, which does not ask why. */
    @SerialName("out_rules") val outRules: OutRules? = null,
    /** Who of them the principal is, when they said so. */
    val me: String? = null,
) {
    val own: Row? get() = people.firstOrNull { it.id == me }
    /** The principal's own goings out. */
    val myOutings: List<Outing> get() = outings.filter { it.person == me }
    /** Without the principal, who knows of themselves. */
    fun others(): HeadDay = if (me == null) this else copy(people = people.filter { it.id != me }, outings = outings.filter { it.person != me })

    fun startOf(one: Row): String = one.starts ?: hours.starts

    /** Not here, and not due yet either: their own time begins later. */
    fun early(one: Row): Boolean = one.status == "waiting" && now != null && now < startOf(one)

    /** The going out somebody is not back from. */
    fun outOf(id: String): Outing? = outings.lastOrNull { it.person == id && it.back == null }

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
        @SerialName("leave_kind") override val leaveKind: String? = null,
        val state: String? = null,
        @SerialName("out_since") val outSince: String? = null,
        val phone: String? = null,
        /** Of who has not come: when they come as a rule, in minutes after midnight. */
        val usual: Int? = null,
        /** Their office time of this day; null: an older server. */
        val starts: String? = null,
        val ends: String? = null,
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

/** [starts], [ends]: of the day asked for. [weeklyOff]: 0 Sunday to 6 Saturday, as the seven [days] are. */
@Serializable
data class Hours(
    val starts: String = "09:00",
    @SerialName("late_after") val lateAfter: Int = 10,
    val ends: String = "17:00",
    @SerialName("weekly_off") val weeklyOff: List<Int> = emptyList(),
    val days: List<Day> = emptyList(),
) {
    @Serializable
    data class Day(val starts: String, val ends: String)

    /** Of a weekday. From a server of before every day is the same. */
    fun of(weekday: Int): Day = days.getOrNull(weekday) ?: Day(starts, ends)

    fun on(weekday: Int): Hours = of(weekday).let { copy(starts = it.starts, ends = it.ends) }

    /** The open days from Saturday on, those next to each other with the same time together. */
    fun runs(): List<Pair<List<Int>, Day>> {
        val all = mutableListOf<Pair<List<Int>, Day>>()
        var last: Int? = null
        WEEK_FROM_SATURDAY.filter { it !in weeklyOff }.forEach { day ->
            val before = all.lastOrNull()
            if (before != null && before.second == of(day) && last == (day + 6) % 7) all[all.lastIndex] = before.first + day to before.second else all += listOf(day) to of(day)
            last = day
        }
        return all
    }

    /** [day] with this time, or closed; and those [also] with the same. */
    fun with(day: Int, time: Day, open: Boolean, also: Set<Int>): Hours {
        val these = also + day
        return copy(days = List(7) { if (it in these) time else of(it) }, weeklyOff = if (open) weeklyOff - these else (weeklyOff + these).distinct().sorted())
    }
}

val WEEK_FROM_SATURDAY = listOf(6, 0, 1, 2, 3, 4, 5)

/** From when on to tell who is not here: a day may start after the hour set for it. */
fun tellFrom(absentAt: String, hours: Hours): String = if (absentAt >= hours.starts) absentAt else maxOf(absentAt, clockAfter(hours.starts, hours.lateAfter))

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
    /** The day in short, a little after the office has ended. */
    val summary: Boolean = false,
    /** The server's last message through Firebase went out. */
    val push: Boolean = false,
)

/** The same face within [onceMin] minutes counts once; [guess]: in or out is guessed when no button was pressed. */
@Serializable
data class Looks(@SerialName("once_min") val onceMin: Int = 2, val guess: Boolean = true)

@Serializable
data class HeadMonth(val month: String, val to: String, val today: String, val people: List<Row> = emptyList(), val self: List<Own> = emptyList()) {
    /** What the principal set for themselves. [what]: leave, duty, present, time ([at], with its [button]) or not_out (the going out at [at]). */
    @Serializable
    data class Own(
        val name: String,
        val from: String,
        val to: String,
        val what: String,
        @SerialName("leave_kind") val leaveKind: String? = null,
        val at: String? = null,
        val button: String? = null,
        val why: String = "",
    )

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
        /** A letter for each day from the first on: o on time, l late, a absent, v leave, d duty, w not come yet, - none of these. Empty: an older server. */
        val line: String = "",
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
        @SerialName("leave_kind") override val leaveKind: String? = null,
        /** The whole day was corrected, which can be taken back. */
        val marked: Boolean = false,
        /** The principal corrected it for themselves. */
        @SerialName("by_self") val bySelf: Boolean = false,
        /** Their office time of this day; null: an older server. */
        val starts: String? = null,
        val ends: String? = null,
        val times: List<Look> = emptyList(),
        val outings: List<Outing> = emptyList(),
    ) : DayRow {
        /** When they went out, while they are. A face shown again meanwhile ("seen") does not bring them in. */
        val outSince: String? get() = times.lastOrNull { it.kind != "seen" }?.takeIf { it.kind == "out" }?.at
    }
}

/**
 * One time of a day. [kind]: came, out, back, left, seen. [button]: in, out, break_out, break_in, or
 * null. [made]: button, guess, principal; [added]: what the principal's own is taken back by; [bySelf]:
 * the principal wrote it of themselves.
 */
@Serializable
data class Look(val at: String, val kind: String, val button: String? = null, val made: String = "", val why: String? = null, val added: Long? = null, @SerialName("by_self") val bySelf: Boolean = false)

/**
 * One going out in office hours. [out], [back]: the device's own times; [gone]: they left for the day.
 * [until]: when they said they would be back; [more]: how often they took more time; [lateMin]: later
 * than that, by more than what is allowed. [denied]: they say they did not go out: asked, or the
 * principal's no. [needs]: what they are still to write, why (they went out) or late (why it took longer).
 */
@Serializable
data class Outing(
    val out: String,
    val back: String? = null,
    val id: Long? = null,
    val person: String = "",
    val name: String = "",
    val day: String = "",
    val gone: Boolean = false,
    val min: Int = 0,
    val reason: String? = null,
    val note: String = "",
    val until: String? = null,
    @SerialName("not_back") val notBack: Boolean = false,
    val more: Int = 0,
    @SerialName("late_min") val lateMin: Int? = null,
    @SerialName("late_reason") val lateReason: String? = null,
    @SerialName("late_note") val lateNote: String = "",
    val denied: String? = null,
    @SerialName("denied_why") val deniedWhy: String = "",
    val needs: String? = null,
)

/** What is asked of who goes out. [grace]: minutes later than they said that are allowed; [tell]: the principal hears who is late back. */
@Serializable
data class OutRules(
    val ask: Boolean = true,
    @SerialName("late_ask") val lateAsk: Boolean = true,
    val grace: Int = 5,
    val tell: Boolean = true,
    val reasons: List<String> = emptyList(),
)

/** A month of goings out. [Reason.reason] null: nobody wrote why. */
@Serializable
data class HeadOutMonth(val month: String, val today: String, val reasons: List<Reason> = emptyList(), val people: List<Row> = emptyList(), val outings: List<Outing> = emptyList()) {
    @Serializable
    data class Reason(val reason: String? = null, val times: Int = 0, val min: Int = 0)

    /** [none]: times without a reason. */
    @Serializable
    data class Row(val id: String, val name: String, val times: Int = 0, val min: Int = 0, val late: Int = 0, val none: Int = 0)
}

/** "Bank", or "Other: the note". */
fun whyOf(reason: String?, note: String): String = listOfNotNull(reason?.let { say(it) }, note.ifEmpty { null }).joinToString(": ")

/** [minutes] after [from], both "09:24"; null: not today any more. */
fun later(from: String, minutes: Int): String? = LocalTime.parse(from).let { at -> at.plusMinutes(minutes.toLong()).takeIf { it > at }?.toString() }

/** The clock [minutes] after [from], and no further than the day. */
fun clockAfter(from: String, minutes: Int): String = if (minutes <= 0) from else later(from, minutes) ?: "23:59"

/** Every time of a month. */
@Serializable
data class HeadTimes(val month: String, val times: List<Row> = emptyList()) {
    @Serializable
    data class Row(val name: String, val day: String, val at: String, val kind: String, val button: String? = null, val made: String = "", val why: String? = null, @SerialName("by_self") val bySelf: Boolean = false)
}

/** Days added up. [came]: minutes after midnight on average; [inside], [outside]: minutes a day, of the [whole] days. */
@Serializable
data class Sum(
    val month: String = "",
    val days: Int = 0,
    @SerialName("on_time") val onTime: Int = 0,
    val late: Int = 0,
    val absent: Int = 0,
    val came: Int? = null,
    val whole: Int = 0,
    val inside: Int? = null,
    val outside: Int? = null,
)

/** One person's last months. */
@Serializable
data class HeadTrend(val months: List<Sum> = emptyList())

/** A month against the one [before], and what stands out in the two. */
@Serializable
data class HeadInsight(
    val month: String,
    val today: String,
    val now: Sum = Sum(),
    val before: Sum = Sum(),
    val weekdays: List<Weekday> = emptyList(),
    val people: List<Row> = emptyList(),
) {
    /** [here]: days someone came; [days]: days someone was due. */
    @Serializable
    data class Weekday(val dow: Int, val here: Int = 0, val late: Int = 0, val days: Int = 0, val absent: Int = 0)

    @Serializable
    data class Row(val id: String, val name: String, val finds: List<Find> = emptyList())
}

/** What stands out, by the server's rules (the migration attendance_insight says when). */
@Serializable
data class Find(val kind: String, val n: Int = 0, val of: Int = 0, val dow: Int = 0, val from: Int = 0, val to: Int = 0, val day: String? = null, val at: String? = null) {
    /** About the records and not the person's days. */
    val record: Boolean get() = kind in RECORDS

    /** In words; null for a kind this app does not know yet. */
    val words: String? get() = when (kind) {
        "often_late" -> say("Late on {0} of {1} days", n, of)
        "weekday_late" -> say("{0}: late {1} times of {2}", weekday(dow), n, of)
        "weekday_absent" -> say("{0}: absent {1} times of {2}", weekday(dow), n, of)
        "later" -> say("Comes at {0} on average, {1} the month before", minuteClock(to), minuteClock(from))
        "outside_up" -> say("Outside for {0} a day, {1} the month before", span(to), span(from))
        "no_leaving" -> say("No time of leaving on {0} of {1} days", n, of)
        "no_button" -> say("Never presses a button: {0} records", n)
        "wrong_button" -> say("The same button twice in a row on {0} days", n)
        "short_day" -> say("Inside for less than an hour on {0} days", n)
        "odd_hour" -> say("Seen far outside the office's time: {0} at {1}", briefDay(day.orEmpty()), clock(at)) + if (n > 1) " " + say("({0} days in all)", n) else ""
        else -> null
    }

    private companion object {
        val RECORDS = setOf("no_leaving", "no_button", "wrong_button", "short_day", "odd_hour")
    }
}

/** 535 minutes after midnight: "8:55 AM". */
fun minuteClock(minutes: Int): String = clock("%02d:%02d".format(java.util.Locale.ROOT, minutes / 60 % 24, minutes % 60))

@Serializable
data class Person(
    val id: String,
    val name: String,
    val post: String = "",
    val phone: String? = null,
    @SerialName("device_no") val deviceNo: String? = null,
    @SerialName("to_day") val toDay: String? = null,
    /** Their own sign-in to the app, when they have one. */
    @SerialName("sign_in") val signIn: SignIn? = null,
    /** The email of their staff sign-in to the website, when the principal linked it. */
    val web: String? = null,
    /** In the settings: their own office time; null: as the office. */
    val hours: Hours? = null,
) {
    @Serializable
    data class SignIn(@SerialName("must_change") val mustChange: Boolean = false, @SerialName("last_login_at") val lastLoginAt: String? = null)
}

/** A sign-in given just now; the password is told only this once. */
@Serializable
data class HeadSignIn(val login: String, val password: String)

/** Leave one of the staff asked for. [answer]: allowed, refused, or null while it waits. [days]: the working ones; [name] and [days] only the principal gets. */
@Serializable
data class LeaveAsk(
    val id: Long,
    val kind: String,
    val from: String,
    val to: String,
    val why: String = "",
    val answer: String? = null,
    @SerialName("answer_why") val answerWhy: String = "",
    val person: String = "",
    val name: String = "",
    val post: String = "",
    val days: Int = 0,
    /** Days left of this kind, these not counted; null: not set, or an older server. */
    val left: Int? = null,
    /** Who else is away on one of the days; null: an older server. */
    val others: List<String>? = null,
)

/** One's own day, for the staff. [day] null: not on the list on this day. [answers]: leave the principal answered in the last week. */
@Serializable
data class HeadMine(
    val today: String,
    val person: Person,
    val hours: Hours = Hours(),
    val day: Day? = null,
    val leave: Both = Both(),
    val answers: List<LeaveAsk> = emptyList(),
    /** What is still to be done, and what was approved lately. */
    val tasks: List<HeadTask> = emptyList(),
    /** The time there now. */
    val now: String? = null,
    val outings: List<Outing> = emptyList(),
    @SerialName("out_rules") val outRules: OutRules? = null,
) {
    @Serializable
    data class Both(val casual: Quota = Quota(), val medical: Quota = Quota())

    @Serializable
    data class Day(
        val status: String = "",
        val came: String? = null,
        val went: String? = null,
        val until: String? = null,
        val outs: Int = 0,
        @SerialName("late_min") val lateMin: Int? = null,
        @SerialName("off_why") val offWhy: String? = null,
        @SerialName("inside_min") val insideMin: Int? = null,
        @SerialName("out_since") val outSince: String? = null,
        @SerialName("leave_kind") val leaveKind: String? = null,
        val times: List<Look> = emptyList(),
    )
}

/** A task in a list. [state]: open, sent, back (to be done again) or done. [late]: days after [due], until it was first sent or until today. [person], [name]: only the principal gets them. */
@Serializable
data class HeadTask(
    val id: Long,
    val title: String,
    val due: String = "",
    val state: String = "open",
    val person: String = "",
    val name: String = "",
    val things: Int = 0,
    val ticked: Int = 0,
    val photos: Int = 0,
    /** It can't be sent without one. */
    val photo: Boolean = false,
    val late: Int = 0,
    val backs: Int = 0,
    val weekly: Boolean = false,
    val answer: String = "",
    @SerialName("has_comment") val hasComment: Boolean = false,
    /** The hour it is due by: "12:00". */
    val at: String? = null,
    val more: MoreTime? = null,
    /** "2026-12-29T13:40". */
    @SerialName("sent_at") val sentAt: String? = null,
)

/** More time asked for a task. [state]: asked, given or refused. [due]: the day asked for. [at]: when. */
@Serializable
data class MoreTime(val state: String, val due: String, val why: String = "", val answer: String = "", val at: String = "")

/** Tasks, everyone's or one's own; [people]: whom one can be given to, for the principal. */
@Serializable
data class HeadTasks(val today: String, val people: List<Whom> = emptyList(), val tasks: List<HeadTask> = emptyList()) {
    @Serializable
    data class Whom(val id: String, val name: String, val post: String = "", @SerialName("signs_in") val signsIn: Boolean = false)
}

/** All of one task. [photo]: it can't be sent without one. */
@Serializable
data class HeadWork(
    val id: Long,
    val today: String,
    val title: String,
    val due: String,
    val at: String? = null,
    val said: String = "",
    val state: String = "open",
    val name: String = "",
    val photo: Boolean = false,
    val weekly: Boolean = false,
    val late: Int = 0,
    val comment: String = "",
    val answer: String = "",
    @SerialName("sent_at") val sentAt: String? = null,
    val list: List<Thing> = emptyList(),
    val pictures: List<String> = emptyList(),
    val more: MoreTime? = null,
    /** What the principal said of it, when they may hear it; and what they answered. */
    val voice: Sound? = null,
    val reply: Sound? = null,
) {
    @Serializable
    data class Sound(val id: String, val seconds: Double? = null, val text: String = "")

    @Serializable
    data class Thing(val id: Long, val text: String, val done: Boolean = false)
}

/** What the principal said. [heard]: each word as it was said, null when it is not written down yet; [own]: their own version. */
@Serializable
data class HeadVoice(val id: String, @SerialName("made_at") val madeAt: String = "", val seconds: Double? = null, val heard: List<Word>? = null, val own: String? = null, val problem: String? = null, val drafts: Drafts? = null, val given: Boolean = false) {
    /** [t] has the space after it; [s] and [e] are seconds; not [sure]: it was not heard clearly. */
    @Serializable
    data class Word(val t: String, val s: Double = 0.0, val e: Double = 0.0, val sure: Boolean = true)
}

/**
 * The words that were not heard clearly and were written anew, by their place, found again in the [own] text that was
 * saved with them. Null when [own] is another text: then it was written by hand.
 */
internal fun fixesIn(heard: List<HeadVoice.Word>, own: String): Map<Int, String>? {
    val there = own.trim().split(SPACES)
    // What stands between two spaces: a word, often with its full stop beside it.
    val parts = mutableListOf(mutableListOf<Int>())
    heard.forEachIndexed { i, w ->
        parts.last() += i
        if (w.t.lastOrNull()?.isWhitespace() == true && i < heard.lastIndex) parts += mutableListOf<Int>()
    }
    fun text(places: List<Int>) = places.joinToString("") { heard[it].t }.trim()
    /** What was written for the unclear word of [part], when the [n] words of [there] from [at] are that part. */
    fun new(part: List<Int>, at: Int, n: Int): Pair<Int, String>? {
        val one = part.singleOrNull { !heard[it].sure } ?: return null
        val before = text(part.takeWhile { it != one })
        val after = text(part.takeLastWhile { it != one })
        val all = there.subList(at, at + n).joinToString(" ")
        return if (all.length > before.length + after.length && all.startsWith(before) && all.endsWith(after)) one to all.substring(before.length, all.length - after.length) else null
    }
    // From the end: how many of the words each part takes when all after it fit too, 0 when they do not.
    val takes = Array(parts.size) { IntArray(there.size + 1) }
    for (p in parts.indices.reversed()) for (at in there.indices) {
        takes[p][at] = (1..minOf(MOST_FOR_ONE, there.size - at)).firstOrNull { n ->
            val rest = if (p == parts.lastIndex) at + n == there.size else takes[p + 1][at + n] > 0
            rest && (n == 1 && there[at] == text(parts[p]) || new(parts[p], at, n) != null)
        } ?: 0
    }
    var at = 0
    return buildMap {
        parts.forEachIndexed { p, part ->
            val n = takes[p][at]
            if (n == 0) return null
            if (n > 1 || there[at] != text(part)) new(part, at, n)?.let { (i, new) -> put(i, new + heard[i].t.drop(heard[i].t.trimEnd().length)) }
            at += n
        }
    }
}

private val SPACES = Regex("\\s+")
private const val MOST_FOR_ONE = 8

/** A task before it is given. [people]: ids. Empty [people] or [due]: it was not said. [who]: whom was named, when nobody fits. [at]: "12:00" or empty. [said]: the principal's own words. */
@Serializable
data class Draft(
    val title: String = "",
    val people: List<String> = emptyList(),
    val who: String = "",
    val due: String = "",
    val at: String = "",
    val photo: Boolean = false,
    val weekly: Boolean = false,
    val things: List<String> = emptyList(),
    val said: String = "",
) {
    val whole: Boolean get() = title.isNotBlank() && people.isNotEmpty() && due.isNotEmpty()

    /** Without those who left since and a day that has passed: to be chosen again. */
    fun asOf(today: String, here: Set<String>) = copy(people = people.filter { it in here }, due = if (due < today) "" else due)

    fun toJson() = JsonObject(
        mapOf(
            "people" to JsonArray(people.map { JsonPrimitive(it) }), "title" to JsonPrimitive(title.trim()), "things" to JsonArray(things.map { it.trim() }.filter { it.isNotEmpty() }.map { JsonPrimitive(it) }),
            "due" to JsonPrimitive(due), "at" to JsonPrimitive(at), "photo" to JsonPrimitive(photo), "weekly" to JsonPrimitive(weekly), "said" to JsonPrimitive(said),
        ),
    )
}

/** Tasks proposed out of what was said; [rest]: words that ask for work but fit no task. */
@Serializable
data class Drafts(val tasks: List<Draft> = emptyList(), val rest: List<String> = emptyList())

/** What was said and not given yet. */
@Serializable
data class HeadVoices(val today: String, val voices: List<One> = emptyList()) {
    @Serializable
    data class One(val id: String, @SerialName("made_at") val madeAt: String = "", val seconds: Double? = null, val text: String = "")
}

/** The next two months: when the office is closed, and who is away. */
@Serializable
data class HeadAhead(val off: List<Off> = emptyList(), val away: List<Away> = emptyList()) {
    @Serializable
    data class Off(val day: String, val title: String = "")

    /** [kind]: leave or duty. */
    @Serializable
    data class Away(val person: String, val day: String, val kind: String)

    /** Those of [people] who are away on [day]. */
    fun awayOn(people: List<String>, day: String): List<Away> = away.filter { it.day == day && it.person in people }

    /** Why the office is closed on [day]. */
    fun closed(day: String): String? = off.firstOrNull { it.day == day }?.title

    /** The first day from [day] on that suits all of [people]. */
    fun free(people: List<String>, day: String): String? = generateSequence(LocalDate.parse(day)) { it.plusDays(1) }.take(60).map { it.toString() }.firstOrNull { closed(it) == null && awayOn(people, it).isEmpty() }
}

/** What the principal asked, answered from the records. [people]: of whom it speaks, with their month until today. */
@Serializable
data class HeadAnswer(val answer: String, val people: List<One> = emptyList()) {
    @Serializable
    data class One(val id: String, val name: String, val month: Sum? = null)

    @Serializable
    data class Sum(val days: Int = 0, @SerialName("on_time") val onTime: Int = 0, val late: Int = 0, val absent: Int = 0, val leave: Int = 0, val duty: Int = 0)
}

/** Who is signed in, for themselves. [kind]: principal or staff; [login]: what they sign in with. [people]: how many the principal has on the list. */
@Serializable
data class HeadProfile(
    val today: String,
    val kind: String,
    val name: String,
    val login: String,
    val id: String = "",
    val post: String = "",
    val phone: String? = null,
    @SerialName("device_no") val deviceNo: String? = null,
    @SerialName("from_day") val fromDay: String? = null,
    val hours: Hours = Hours(),
    @SerialName("last_login_at") val lastLoginAt: String? = null,
    @SerialName("password_set_at") val passwordSetAt: String? = null,
    val people: Int = 0,
    val month: HeadAnswer.Sum? = null,
)

/** Of the tasks due in a month: how many were given, finished on time, finished late, and not yet. */
@Serializable
data class HeadTaskMonth(val month: String, val today: String, val people: List<Row> = emptyList()) {
    @Serializable
    data class Row(val id: String, val name: String, val post: String = "", val given: Int = 0, @SerialName("on_time") val onTime: Int = 0, val late: Int = 0, @SerialName("not_yet") val notYet: Int = 0)
}

/** One's own leave in a year. [open]: they may ask for it here. */
@Serializable
data class MyLeave(
    val today: String,
    val casual: Quota = Quota(),
    val medical: Quota = Quota(),
    val leaves: List<HeadLeave.Given> = emptyList(),
    val open: Boolean = false,
    val asks: List<LeaveAsk> = emptyList(),
)

@Serializable
data class HeadSettings(
    val today: String,
    val device: Device? = null,
    val hours: Hours = Hours(),
    val reach: Hours? = null,
    val tell: Tell? = null,
    val holidays: List<Holiday> = emptyList(),
    val people: List<Person> = emptyList(),
    val unknown: List<Unknown> = emptyList(),
    val looks: Looks = Looks(),
    val pressed: Pressed? = null,
    @SerialName("out_rules") val outRules: OutRules? = null,
    /** Who of the [people] the principal is. */
    val me: String? = null,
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

/** Days of one kind of leave in a year. [due]: null when it is not said; [own]: when it is not everyone's; [taken] holds what was taken [before] the app too. */
@Serializable
data class Quota(val due: Int? = null, val own: Int? = null, val before: Int = 0, val taken: Int = 0) {
    /** Less than nothing when more was given. */
    val left: Int? get() = due?.minus(taken)
}

/** Everyone's leave in a year; [casual] and [medical]: the days a year for all. */
@Serializable
data class HeadLeaves(val year: Int, val today: String, val casual: Int? = null, val medical: Int? = null, val people: List<Row> = emptyList(), val asks: List<LeaveAsk> = emptyList(), @SerialName("staff_ask") val staffAsk: Boolean = true) {
    @Serializable
    data class Row(val id: String, val name: String, val post: String = "", @SerialName("to_day") val toDay: String? = null, val casual: Quota = Quota(), val medical: Quota = Quota())
}

/** One person's leave in a year. [absent], [leave]: days not at work until today, without leave and with it. */
@Serializable
data class HeadLeave(
    val year: Int,
    val today: String,
    val person: Person,
    val casual: Quota = Quota(),
    val medical: Quota = Quota(),
    val absent: Int = 0,
    val leave: Int = 0,
    val leaves: List<Given> = emptyList(),
) {
    /** [days]: the working days among them. */
    @Serializable
    data class Given(val from: String, val to: String, val days: Int, val kind: String, val why: String = "")
}

/** What days of leave would use up: the working [days], and those that are [off]. */
@Serializable
data class HeadCount(val days: List<String> = emptyList(), val off: List<HeadSettings.Holiday> = emptyList(), val years: List<Year> = emptyList()) {
    /** [taken]: without these days. */
    @Serializable
    data class Year(val year: Int, val days: Int, val due: Int? = null, val taken: Int = 0)
}

fun leaveName(kind: String): String = if (kind == "medical") say("Medical") else say("Casual")

fun onLeave(kind: String?): String = when (kind) {
    "casual" -> say("Casual leave")
    "medical" -> say("Medical leave")
    else -> say("On leave")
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

fun askOutMonth(month: String) = HeadAsk("out-month:$month", "out-month", body("month" to month), HeadOutMonth.serializer())

fun askInsight(month: String) = HeadAsk("insight:$month", "insight", body("month" to month), HeadInsight.serializer())

fun askTrend(id: String, month: String) = HeadAsk("trend:$id:$month", "trend", body("person" to id, "month" to month), HeadTrend.serializer())

private fun yearBody(year: Int, vararg pairs: Pair<String, String?>) = JsonObject(body(*pairs) + ("year" to JsonPrimitive(year)))

fun askLeaves(year: Int) = HeadAsk("leave:$year", "leave", yearBody(year), HeadLeaves.serializer())

fun askLeave(id: String, year: Int) = HeadAsk("leave-person:$id:$year", "leave-person", yearBody(year, "person" to id), HeadLeave.serializer())

fun askCount(id: String, from: String, to: String, kind: String) =
    HeadAsk("leave-count:$id:$from:$to:$kind", "leave-count", body("person" to id, "from" to from, "to" to to, "leave_kind" to kind), HeadCount.serializer())

val ASK_PROFILE = HeadAsk("profile", "profile", JsonObject(emptyMap()), HeadProfile.serializer())

val ASK_MINE = HeadAsk("mine", "my-day", JsonObject(emptyMap()), HeadMine.serializer())

fun askMyMonth(month: String) = HeadAsk("my-month:$month", "my-month", body("month" to month), HeadPerson.serializer())

fun askMyLeave(year: Int) = HeadAsk("my-leave:$year", "my-leave", yearBody(year), MyLeave.serializer())

fun askMyCount(from: String, to: String, kind: String) =
    HeadAsk("my-count:$from:$to:$kind", "my-count", body("from" to from, "to" to to, "leave_kind" to kind), HeadCount.serializer())

val ASK_TASKS = HeadAsk("tasks", "tasks", JsonObject(emptyMap()), HeadTasks.serializer())

val ASK_MY_TASKS = HeadAsk("my-tasks", "my-tasks", JsonObject(emptyMap()), HeadTasks.serializer())

fun askTask(id: Long) = HeadAsk("task:$id", "task", JsonObject(mapOf("id" to JsonPrimitive(id))), HeadWork.serializer())

fun askMyTask(id: Long) = HeadAsk("my-task:$id", "my-task", JsonObject(mapOf("id" to JsonPrimitive(id))), HeadWork.serializer())

fun askVoice(id: String) = HeadAsk("voice:$id", "voice", body("id" to id), HeadVoice.serializer())

val ASK_VOICES = HeadAsk("voices", "voices", JsonObject(emptyMap()), HeadVoices.serializer())

val ASK_AHEAD = HeadAsk("ahead", "ahead", JsonObject(emptyMap()), HeadAhead.serializer())

fun askTaskMonth(month: String) = HeadAsk("task-month:$month", "task-month", body("month" to month), HeadTaskMonth.serializer())

val ASK_SETTINGS = HeadAsk("settings", "settings", JsonObject(emptyMap()), HeadSettings.serializer())

/** What the phone knows of the office's day without asking, to ask only when there may be something to tell. [self]: the principal is asked why they went out. */
@Serializable
data class HeadRules(val hours: Hours, val tell: Tell, @SerialName("late_back") val lateBack: Boolean = false, val self: Boolean = false)

/** Is it worth asking the server at [now]? [told]: the day whose absent ones were told of; [summed]: today was told of in short. */
fun worthAsking(rules: HeadRules?, now: LocalDateTime, told: String?, summed: Boolean = false): Boolean {
    if (rules == null) return now.hour in 7..20
    val weekday = now.dayOfWeek.value % 7
    if (weekday in rules.hours.weeklyOff) return false
    val hours = rules.hours.on(weekday)
    val at = now.toLocalTime().toString().take(5)
    if (rules.tell.summary && !summed && minutesBetween(hours.ends, at) in SUMMARY_AFTER..180) return true
    // A little after the end too, to hear of who left just before it.
    if (at > LocalTime.parse(hours.ends).let { if (it > LocalTime.of(23, 39)) it else it.plusMinutes(20) }.toString()) return false
    if (at >= hours.starts && (rules.tell.outMin != null || rules.tell.early || rules.tell.noOut || rules.lateBack || rules.self)) return true
    if (at > hours.ends) return false
    val absent = rules.tell.absentAt?.let { tellFrom(it, hours) }
    return absent != null && at >= absent && told != now.toLocalDate().toString() || rules.tell.cutOff && at >= hours.starts
}

/** Who is missed at [at], for the notification: each from their own time on, nobody on a holiday. */
fun missingNews(day: HeadDay, at: String): List<HeadDay.Row> {
    val from = day.tell?.absentAt ?: return emptyList()
    if (day.offWhy != null) return emptyList()
    return day.others().missing.filter { at >= tellFrom(from, day.hours.copy(starts = day.startOf(it))) }
}

/** Nobody is left whose time is still to come; not said of a day without anyone due, which may change. */
fun allMissed(day: HeadDay, at: String): Boolean {
    val from = day.tell?.absentAt ?: return true
    return day.due.isNotEmpty() && day.due.all { at >= tellFrom(from, day.hours.copy(starts = day.startOf(it))) }
}

/** A notification: told once for each [key], in the place [tag]. */
data class News(val key: String, val tag: String, val title: String, val text: String)

private fun daysOf(ask: LeaveAsk) = if (ask.from == ask.to) briefDay(ask.from) else say("{0} to {1}", briefDay(ask.from), briefDay(ask.to))

/** Leave that waits for the principal's answer: once a day each. */
fun askNews(day: HeadDay): List<News> = day.asks.map { News("ask ${it.id}", "ask ${it.id}", say("{0} asks for leave", it.name), listOf(leaveName(it.kind), daysOf(it), it.why).joinToString(", ")) }

/** Tasks sent to the principal: each time one is sent. */
fun taskNews(day: HeadDay): List<News> = day.tasks.map { News("task ${it.id} ${it.backs}", "task ${it.id}", say("{0} finished a task", it.name), it.title) }

/** More time asked for a task. */
fun timeNews(day: HeadDay): List<News> = day.times.map { News("time ${it.id} ${it.more?.at}", "time ${it.id}", say("{0} asks for more time", it.name), listOf(it.title, it.more?.why.orEmpty()).filter { t -> t.isNotEmpty() }.joinToString(". ")) }

/** Who says they did not go out: the principal answers. */
fun deniedNews(day: HeadDay): List<News> = day.outings.filter { it.denied == "asked" }.map { News("denied ${it.person} ${it.out}", "denied ${it.person}", say("{0} did not go out, they say", it.name), listOf(say("The device: out at {0}", clock(it.out)), it.deniedWhy).filter { t -> t.isNotEmpty() }.joinToString(". ")) }

/** What one is still to write of their own goings out. */
fun outingNews(today: String, outings: List<Outing>): List<News> = outings.mapNotNull {
    when (it.needs) {
        "why" -> News("out $today ${it.out}", "outing", if (it.gone) say("You left at {0}", clock(it.out)) else say("You went out at {0}", clock(it.out)), if (it.back == null && !it.gone) say("Write why, and when you will be back.") else say("Write why."))
        "late" -> News("late $today ${it.out}", "outing", say("You are {0} late", span(it.lateMin ?: 0)), say("Write why it took longer."))
        else -> null
    }
}

/** What is new for one of the staff: once each. */
fun mineNews(mine: HeadMine): List<News> = outingNews(mine.today, mine.outings) + mine.tasks.mapNotNull {
    val more = it.more?.takeIf { m -> m.state != "asked" && it.state in listOf("open", "back") } ?: return@mapNotNull null
    val title = if (more.state == "given") say("You have more time") else say("No more time for this task")
    News("time ${it.id} ${more.at} ${more.state}", "time ${it.id}", title, listOf(say("{0}, due {1}", it.title, briefDay(it.due)), more.answer).filter { t -> t.isNotEmpty() }.joinToString(". "))
} + mine.tasks.mapNotNull {
    val (title, text) = when (it.state) {
        "open" -> say("A new task for you") to say("{0}, due {1}", it.title, briefDay(it.due))
        "back" -> say("A task came back to you") to listOf(it.title, it.answer).filter { t -> t.isNotEmpty() }.joinToString(". ")
        "done" -> say("Your task is approved") to listOf(it.title, it.answer).filter { t -> t.isNotEmpty() }.joinToString(". ")
        else -> return@mapNotNull null
    }
    News("task ${it.id} ${it.state} ${it.backs}", "task ${it.id}", title, text)
} + mine.answers.map {
    News("leave ${it.id}", "leave ${it.id}", if (it.answer == "allowed") say("Your leave is allowed") else say("Your leave is not allowed"), listOf(daysOf(it), it.answerWhy).filter { t -> t.isNotEmpty() }.joinToString(". "))
}

/** Minutes from [from] to [to], both "09:24". */
fun minutesBetween(from: String, to: String): Int = (LocalTime.parse(to).toSecondOfDay() - LocalTime.parse(from).toSecondOfDay()) / 60

/** Who is out too long, who left early, and who had no time of leaving the day before. Of the others: the principal knows of themselves. */
fun inOutNews(all: HeadDay, at: String): List<News> {
    val day = all.others()
    val tell = day.tell ?: return emptyList()
    if (day.offWhy != null) return emptyList()
    val news = mutableListOf<News>()
    val most = tell.outMin
    if (most != null) day.out.filter { at <= (it.ends ?: day.hours.ends) }.forEach {
        val since = it.outSince ?: return@forEach
        val out = minutesBetween(since, at)
        val said = day.outOf(it.id)
        // Whoever said until when is told of below, once they are later than that.
        if (out >= most && said?.until == null && said?.notBack != true) news += News("out ${it.id} $since", "out ${it.id}", say("{0} is out for {1}", it.name, span(out)), say("Out since {0}", clock(since)))
    }
    if (day.outRules?.tell == true) day.outings.filter { it.back == null && !it.gone && it.lateMin != null }.forEach {
        news += News("late_back ${it.person} ${it.out}", "out ${it.person}", say("{0} is not back yet", it.name), say("Said back by {0}. {1}", clock(it.until), whyOf(it.reason, it.note)))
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

private const val SUMMARY_AFTER = 10

/** The day in short, a little after the last one's time is over: null when it is not the time or nobody was due. */
fun summaryNews(day: HeadDay, at: String): News? {
    if (day.tell?.summary != true || day.offWhy != null || day.due.isEmpty() || minutesBetween(day.due.maxOf { it.ends ?: day.hours.ends }, at) < SUMMARY_AFTER) return null
    fun some(people: List<HeadDay.Row>) = people.take(5).joinToString(", ") { it.name } + if (people.size > 5) " +${people.size - 5}" else ""
    // The numbers are everyone's, the names the others'.
    val others = day.others()
    val parts = listOf(
        say("Late: {0}") to others.here.filter { it.status == "late" },
        say("Not here: {0}") to others.missing,
        say("Left early: {0}") to others.gone.filter { it.earlyMin != null },
        say("On leave: {0}") to others.away.filter { it.status == "leave" },
        say("Not left yet: {0}") to (others.inside + others.out),
    ).filter { it.second.isNotEmpty() }
    return News("summary", "summary", say("{0} of {1} came today", day.here.size, day.due.size), parts.joinToString("\n") { (name, people) -> name.replace("{0}", some(people)) }.ifEmpty { say("Everyone came and left on time.") })
}
