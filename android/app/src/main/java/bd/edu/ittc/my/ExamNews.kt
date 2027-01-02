package bd.edu.ittc.my

import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka

// An exam's admit card: what is left for it and what to tell, by the server's state (Exam.state).

/** The money in the way of the card; 0 with special permission. */
fun toPay(e: Exam): Double =
    if (!e.maySit || e.allowed) 0.0 else (if (e.needFee) e.feeLeft else 0.0) + (if (e.needDues) e.duesLeft else 0.0)

/** The steps to the card that are done, of all of them: may sit, the fee, older dues, the photo, the card itself. */
fun steps(e: Exam): Pair<Int, Int> {
    val list = listOfNotNull(
        e.maySit,
        (e.allowed || e.feeLeft <= 0).takeIf { e.needFee && e.fee > 0 },
        (e.allowed || e.duesLeft <= 0).takeIf { e.needDues },
        (e.allowed || e.hasPhoto).takeIf { e.needPhoto },
        e.state == "open",
    )
    return list.count { it } to list.size
}

/** One line of where the card stands; [hide]: without the amount. */
fun standing(e: Exam, hide: Boolean): String = when (e.state) {
    "open" -> say("Your admit card is open")
    "fee", "dues" -> if (hide) say("Admit card locked: a fee is not paid yet") else say("Admit card locked: {0} to pay", taka(toPay(e)))
    "photo" -> say("Admit card locked: a photo is needed")
    "waiting" -> say("Admit card") + ": " + say("Opens on {0}", shortDate(e.opensOn))
    "inactive" -> say("You are not studying now. Please contact the office.")
    else -> say("You may not sit in this exam")
}

/**
 * The choice on the pay screen that opens the card, and the amount when it is "another amount". The
 * server gives such an amount to the oldest dues first, so the whole of it covers them and the fee.
 */
fun payFor(e: Exam, options: List<PayOption>): Pair<Int, String> {
    val need = toPay(e)
    fun same(a: Double?) = a != null && kotlin.math.abs(a - need) < 0.005
    val one = options.indexOfFirst { same(it.amount) }
    if (one >= 0) return one to ""
    val other = options.indexOfFirst { it.other }
    if (other >= 0 && need >= MIN_ONLINE) return other to need.toBigDecimal().setScale(2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
    return options.indexOfFirst { e.feeLeft > 0 && it.installmentId == e.installmentId }.coerceAtLeast(0) to ""
}

/** To tell once each: they may sit and what to pay, that the card waits for them on its day, and that it is open. [hide]: without the amount. */
fun examNews(e: Exam, today: String?, hide: Boolean): DueNews? {
    if (today == null || e.startsOn < today) return null
    val starts = say("{0} starts on {1}.", e.name, shortDate(e.startsOn))
    return when (e.state) {
        "open" -> DueNews("open", say("Your admit card is open"), "$starts " + say("Save or print it before the exam."), null)
        "fee", "dues", "photo" -> {
            val how = if (e.state == "photo") say("Give your photo to the office to open your admit card.") else if (hide) say("Pay your fee to open your admit card.") else say("Pay {0} to open your admit card.", taka(toPay(e)))
            if (e.opensOn <= today) DueNews("late", say("Your admit card is still locked"), "$starts $how", null) else DueNews("asked", say("You may sit in {0}", e.name), "$starts $how", null)
        }
        else -> null
    }
}
