package bd.edu.ittc.my.receipt

import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.say

// Plain text for receipts (no Android classes, so tested on the JVM).

/** "Receipt-R-2027-00123.pdf": safe in any folder. */
fun receiptFileName(receiptNo: String): String =
    "Receipt-" + receiptNo.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".pdf"

/** How the money came, for people: in English on paper, on screen through say(). */
fun methodName(m: String?): String = when (m) {
    null, "" -> ""
    "online" -> "Online"
    "cash" -> "Cash"
    "bkash" -> "bKash"
    "nagad" -> "Nagad"
    "bank" -> "Bank"
    "rocket" -> "Rocket"
    "card" -> "Card"
    "other" -> "Other"
    else -> m.replace('_', ' ').replaceFirstChar { it.uppercase() }
}

/** What a receipt was for, in the app's language: "Installment 2 · Tuition fee", or "Services and other: Testimonial, Mark sheet". */
fun receiptFor(r: Receipt): List<String> {
    if (r.purpose == "fee") return r.lines.mapNotNull { l -> listOfNotNull(l.label, l.feeHead).joinToString(" · ").ifBlank { null } }.distinct()
    val kind = if (r.purpose == "old_due") say("Earlier dues") else say("Services and other")
    if (r.purpose == "old_due") return listOf(kind)
    val names = r.lines.mapNotNull { if (Tongue.bangla) it.feeHeadBn ?: it.feeHead else it.feeHead }
    return listOf(if (names.isEmpty()) kind else "$kind: ${names.joinToString(", ")}")
}
