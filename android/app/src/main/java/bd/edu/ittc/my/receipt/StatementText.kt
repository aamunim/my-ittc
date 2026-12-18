package bd.edu.ittc.my.receipt

import bd.edu.ittc.my.api.StatementLine

// Plain text for the account statement (no Android classes, so tested on the JVM).

/** What a line is, for people: "Course fee · Installment 1", "Payment · R-2027-00012". */
fun statementTitle(l: StatementLine): String {
    val base = when (l.kind) {
        "late_fee" -> listOfNotNull("Late fee", l.installments).joinToString(" · ")
        "discount" -> listOfNotNull("Discount", l.installments).joinToString(" · ")
        "payment" -> listOfNotNull("Payment", l.receiptNo).joinToString(" · ")
        "refund" -> listOfNotNull("Refund", l.receiptNo).joinToString(" · ")
        else -> listOfNotNull(l.heads ?: "Charge", l.installments).joinToString(" · ")
    }
    return if (l.reversal) "Reversed: $base" else base
}

/** The small line under it: how it was paid, or which fees. */
fun statementNote(l: StatementLine): String = when (l.kind) {
    "payment", "refund" -> listOfNotNull(methodName(l.method).ifEmpty { null }, l.installments).joinToString(" · ")
    "discount" -> l.heads ?: ""
    else -> ""
}

/** "Statement-ITTC-0001.pdf": safe in any folder. */
fun statementFileName(roll: String): String =
    "Statement-" + roll.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".pdf"

/** "IDCard-ITTC-0001.png". */
fun cardFileName(roll: String): String =
    "IDCard-" + roll.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".png"
