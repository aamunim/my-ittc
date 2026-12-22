package bd.edu.ittc.my.receipt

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
