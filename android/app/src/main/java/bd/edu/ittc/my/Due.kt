package bd.edu.ittc.my

import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.LocalDate
import java.time.temporal.ChronoUnit

// The dashboard's alert about the fees, from the API's data only: the server says what today is
// and when each late fee would start, so the phone's clock and rules decide nothing.

enum class Tone { Bad, Warn, Info, Good }

data class DueAlert(val tone: Tone, val mark: String, val title: String, val sub: String, val lateFee: String? = null)

private fun date(iso: String?): LocalDate? = iso?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() }

/** "due today", "due tomorrow", "due in 5 days", "1 day overdue", "12 days overdue". */
fun countdown(today: LocalDate, dueOn: LocalDate): String {
    val days = ChronoUnit.DAYS.between(today, dueOn)
    return when {
        days == 0L -> say("due today")
        days == 1L -> say("due tomorrow")
        days > 1 -> say("due in {0} days", days)
        days == -1L -> say("1 day overdue")
        else -> say("{0} days overdue", -days)
    }
}

/** The late fee note for an installment, or null when none would be added. */
fun lateFeeNote(fees: Fees, installmentId: String): String? {
    val today = date(fees.today) ?: return null
    val fee = fees.lateFees.firstOrNull { it.installmentId == installmentId } ?: return null
    val from = date(fee.from) ?: return null
    if (fee.amount <= 0) return null
    if (fees.hideFees) return if (from.isAfter(today)) say("Pay by {0} to avoid a late fee", shortDate(from.minusDays(1).toString())) else say("A late fee will be added")
    return if (from.isAfter(today)) {
        say("Pay by {0} to avoid a {1} late fee", shortDate(from.minusDays(1).toString()), taka(fee.amount))
    } else {
        say("A {0} late fee will be added", taka(fee.amount))
    }
}

/** Something is left of it. By its status: covered fees come without the amounts. */
fun Installment.owing(): Boolean = status != "paid"

/** The installments still owing, the earliest due first (those with no date last). */
private fun owing(fees: Fees): List<Installment> =
    fees.installments.filter { it.owing() }.sortedWith(compareBy(nullsLast()) { date(it.dueOn) })

/** The most pressing thing about the fees: overdue, due now, the next one coming, or all paid. No amount while they are covered. */
fun dueAlert(fees: Fees): DueAlert? {
    val today = date(fees.today)
    val overdue = fees.installments.filter { it.status == "overdue" }
    val next = owing(fees).firstOrNull()
    val nextDue = date(next?.dueOn)
    val hide = fees.hideFees
    return when {
        overdue.size == 1 -> {
            val i = overdue[0]
            val due = date(i.dueOn)
            DueAlert(
                Tone.Bad,
                "!",
                say("{0} is overdue", i.label),
                listOfNotNull(taka(i.balance).takeIf { !hide }, if (today != null && due != null) countdown(today, due) else say("due {0}", shortDate(i.dueOn)))
                    .joinToString(" · "),
                lateFeeNote(fees, i.id),
            )
        }
        overdue.size > 1 -> DueAlert(
            Tone.Bad,
            "!",
            say("{0} installments are overdue", overdue.size),
            if (hide) say("Overdue since {0}", shortDate(overdue.mapNotNull { it.dueOn }.minOrNull())) else say("{0} overdue", taka(overdue.sumOf { it.balance })),
            overdue.firstNotNullOfOrNull { lateFeeNote(fees, it.id) },
        )
        // Covered, one that is still to come is told as the next below.
        fees.totals.payable > 0 && !(hide && today != null && nextDue?.isAfter(today) == true) -> DueAlert(
            Tone.Warn,
            "৳",
            say("{0} is due now", if (hide) next?.label ?: say("Your fee") else taka(fees.totals.payable)),
            if (next != null && today != null && nextDue != null) listOfNotNull(next.label.takeIf { !hide }, countdown(today, nextDue)).joinToString(" · ") else say("Tap to see your installments"),
            next?.let { lateFeeNote(fees, it.id) },
        )
        next != null && today != null && nextDue != null -> DueAlert(
            Tone.Info,
            "⏳",
            say("Next: {0}", next.label),
            listOfNotNull(taka(next.balance).takeIf { !hide }, "${countdown(today, nextDue)} (${shortDate(next.dueOn)})").joinToString(" · "),
            lateFeeNote(fees, next.id),
        )
        (if (hide) next == null else fees.totals.balance <= 0) && fees.installments.isNotEmpty() -> DueAlert(Tone.Good, "✓", say("All fees are paid"), say("Thank you!"))
        else -> null
    }
}

/** What to tell by a notification, and [key]: a new one is told once. */
data class DueNews(val key: String, val title: String, val text: String, val lateFee: String?)

/** Three days before a fee is due, on its day, and once a week while something is overdue. Null: nothing to tell today. */
fun dueNews(fees: Fees): DueNews? {
    val today = date(fees.today) ?: return null
    val alert = dueAlert(fees) ?: return null
    val overdue = fees.installments.filter { it.status == "overdue" }
    val key = if (overdue.isNotEmpty()) {
        val oldest = overdue.mapNotNull { date(it.dueOn) }.minOrNull() ?: today
        "late:${overdue.map { it.id }.sorted().joinToString(",")}:${ChronoUnit.DAYS.between(oldest, today) / 7}"
    } else {
        val next = owing(fees).firstOrNull() ?: return null
        when (ChronoUnit.DAYS.between(today, date(next.dueOn) ?: return null)) {
            0L -> "today:${next.id}"
            in 1L..3L -> "soon:${next.id}"
            else -> return null
        }
    }
    return DueNews(key, alert.title, alert.sub, alert.lateFee)
}

enum class PillarKind { Paid, Now, Later }

/**
 * One installment on the dashboard's chart. [mark]: its number ("2nd"), or "" when the office's
 * names for the installments leave it without one. [part]: how much of it is paid, 0 to 1.
 */
data class Pillar(val id: String, val mark: String, val month: String, val kind: PillarKind, val part: Float)

/** The installments as pillars, in the office's order: paid, to pay now (overdue or due), or later. */
fun pillars(fees: Fees): List<Pillar> {
    val now = fees.dueNow.mapTo(HashSet()) { it.id }
    val marks = marks(fees.installments.map { it.label })
    return fees.installments.mapIndexed { n, i ->
        val net = i.charged - i.discounted
        Pillar(
            id = i.id,
            mark = marks[n],
            month = shortDate(i.dueOn).split(' ').getOrNull(1).orEmpty(),
            kind = when {
                !i.owing() -> PillarKind.Paid
                i.status == "overdue" || i.id in now -> PillarKind.Now
                else -> PillarKind.Later
            },
            part = if (!i.owing()) 1f else if (fees.hideFees) 0f else if (net <= 0) 1f else ((net - i.balance) / net).toFloat().coerceIn(0f, 1f),
        )
    }
}

/**
 * The pillars' numbers: their places, unless the office's own names number them differently
 * ("Admission", "1st installment"): then those numbers, and none for the names without one.
 */
fun marks(labels: List<String>): List<String> {
    val own = labels.map { l ->
        if (!l.contains("কিস্তি") && !l.contains("installment", ignoreCase = true)) return@map null
        Regex("\\p{Nd}+").findAll(l).singleOrNull()?.value
            ?.map { Character.digit(it, 10) }?.joinToString("")?.toIntOrNull()?.takeIf { it in 1..99 }
    }
    val byPlace = own.withIndex().all { (i, n) -> n == null || n == i + 1 }
    return own.mapIndexed { i, n -> if (byPlace) ordinal(i + 1) else n?.let(::ordinal).orEmpty() }
}

/** 1 -> "1st" (in Bangla only the number), 2 -> "2nd", 11 -> "11th". */
fun ordinal(n: Int): String = if (Tongue.bangla) digits("$n") else n.toString() + when {
    n % 100 in 11..13 -> "th"
    n % 10 == 1 -> "st"
    n % 10 == 2 -> "nd"
    n % 10 == 3 -> "rd"
    else -> "th"
}
