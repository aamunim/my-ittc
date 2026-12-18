package bd.edu.ittc.my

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
        days == 0L -> "due today"
        days == 1L -> "due tomorrow"
        days > 1 -> "due in $days days"
        days == -1L -> "1 day overdue"
        else -> "${-days} days overdue"
    }
}

/** The late fee note for an installment, or null when none would be added. */
fun lateFeeNote(fees: Fees, installmentId: String): String? {
    val today = date(fees.today) ?: return null
    val fee = fees.lateFees.firstOrNull { it.installmentId == installmentId } ?: return null
    val from = date(fee.from) ?: return null
    if (fee.amount <= 0) return null
    return if (from.isAfter(today)) {
        "Pay by ${shortDate(from.minusDays(1).toString())} to avoid a ${taka(fee.amount)} late fee"
    } else {
        "A ${taka(fee.amount)} late fee will be added"
    }
}

/** The installments still owing, the earliest due first (those with no date last). */
private fun owing(fees: Fees): List<Installment> =
    fees.installments.filter { it.balance > 0 }.sortedWith(compareBy(nullsLast()) { date(it.dueOn) })

/** The most pressing thing about the fees: overdue, due now, the next one coming, or all paid. */
fun dueAlert(fees: Fees): DueAlert? {
    val today = date(fees.today)
    val overdue = fees.installments.filter { it.status == "overdue" }
    val next = owing(fees).firstOrNull()
    val nextDue = date(next?.dueOn)
    return when {
        overdue.size == 1 -> {
            val i = overdue[0]
            val due = date(i.dueOn)
            DueAlert(
                Tone.Bad,
                "!",
                "${i.label} is overdue",
                listOfNotNull(taka(i.balance), if (today != null && due != null) countdown(today, due) else "due ${shortDate(i.dueOn)}")
                    .joinToString(" · "),
                lateFeeNote(fees, i.id),
            )
        }
        overdue.size > 1 -> DueAlert(
            Tone.Bad,
            "!",
            "${overdue.size} installments are overdue",
            "${taka(overdue.sumOf { it.balance })} overdue",
            overdue.firstNotNullOfOrNull { lateFeeNote(fees, it.id) },
        )
        fees.totals.payable > 0 -> DueAlert(
            Tone.Warn,
            "৳",
            "${taka(fees.totals.payable)} is due now",
            if (next != null && today != null && nextDue != null) "${next.label} · ${countdown(today, nextDue)}" else "Tap to see your installments",
            next?.let { lateFeeNote(fees, it.id) },
        )
        next != null && today != null && nextDue != null -> DueAlert(
            Tone.Info,
            "⏳",
            "Next: ${next.label}",
            "${taka(next.balance)} · ${countdown(today, nextDue)} (${shortDate(next.dueOn)})",
            lateFeeNote(fees, next.id),
        )
        fees.totals.balance <= 0 && fees.installments.isNotEmpty() -> DueAlert(Tone.Good, "✓", "All fees are paid", "Thank you!")
        else -> null
    }
}
