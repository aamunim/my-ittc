package bd.edu.ittc.my

import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * One choice on the pay screen: an installment, everything due now, or another amount ([other]:
 * the student types it). [installmentId] is the installment paid first.
 */
data class PayOption(
    val title: String,
    val note: String,
    val amount: Double?,
    val installmentId: String? = null,
    val other: Boolean = false,
)

/** The least the server takes online at once (amount_too_small in docs/app-api.md). */
const val MIN_ONLINE = 10.0

/**
 * The choices, from the fees' due_now (docs/app-api.md): what the API will accept. Covered fees have only
 * what is to be paid now there: the fee of the [exam] they came to pay for is added.
 */
fun payOptions(fees: Fees, exam: Exam? = null): List<PayOption> {
    val payable = fees.totals.payable
    if (payable <= 0) return emptyList()
    val byId = fees.installments.associateBy { it.id }
    val list = fees.dueNow.filter { it.due > 0 }.map { d ->
        val overdue = byId[d.id]?.status == "overdue"
        PayOption(
            title = d.label,
            note = if (overdue) say("Overdue") else if (d.dueOn != null) say("Due {0}", shortDate(d.dueOn)) else say("Due now"),
            amount = d.due,
            installmentId = d.id,
        )
    }.toMutableList()
    val onlyOneSame = list.size == 1 && kotlin.math.abs(list[0].amount!! - payable) < 0.005
    if (!onlyOneSame) list += PayOption(say("All due now"), say("Everything due now"), payable)
    if (fees.hideFees && exam?.installmentId != null && exam.feeLeft > 0 && list.none { it.installmentId == exam.installmentId }) {
        list += PayOption(say("Exam fee"), exam.name, exam.feeLeft, exam.installmentId)
    }
    if (fees.online.partialAllowed && fees.hideFees) {
        list += PayOption(say("Another amount"), say("Tk 10 or more"), null, other = true)
    } else if (fees.online.partialAllowed && payable > MIN_ONLINE) {
        list += PayOption(say("Another amount"), say("Tk 10 to {0}", taka(payable)), null, other = true)
    }
    return list
}

/** A typed amount in taka (Bangla digits fine), whole paisa, from [MIN_ONLINE] to [max]; or null. */
fun readAmount(raw: String, max: Double): Double? {
    val t = latinDigits(raw).trim().replace(",", "")
    if (!Regex("^[0-9]{1,9}(\\.[0-9]{1,2})?$").matches(t)) return null
    val v = t.toBigDecimal().setScale(2, RoundingMode.HALF_UP).toDouble()
    return if (v >= MIN_ONLINE && v <= max + 0.0001) v else null
}

/**
 * The gateway's charge the student pays on top, as the server works it out (_gateway_charge):
 * whole taka, rounded up, so that after the gateway takes its share the institute gets [amount].
 */
fun gatewayCharge(amount: Double, percent: Double): Double {
    if (percent <= 0 || percent >= 100) return 0.0
    return BigDecimal.valueOf(amount).multiply(BigDecimal.valueOf(percent))
        .divide(BigDecimal.valueOf(100 - percent), 10, RoundingMode.HALF_UP)
        .setScale(0, RoundingMode.CEILING).toDouble()
}
