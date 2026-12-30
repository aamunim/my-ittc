package bd.edu.ittc.my.receipt

import bd.edu.ittc.my.api.StatementLine

// Plain text for the account statement (no Android classes, so tested on the JVM).

/** What a line is, for people: "Course fee · Installment 1", "Payment · R-2027-00012". In English on paper; the screen gives its own [say]. */
fun statementTitle(l: StatementLine, say: (String) -> String = { it }): String {
    val base = when (l.kind) {
        "late_fee" -> listOfNotNull(say("Late fee"), l.installments).joinToString(" · ")
        "discount" -> listOfNotNull(say("Discount"), l.installments).joinToString(" · ")
        "payment" -> listOfNotNull(say("Payment"), l.receiptNo).joinToString(" · ")
        "refund" -> listOfNotNull(say("Refund"), l.receiptNo).joinToString(" · ")
        else -> listOfNotNull(l.heads ?: say("Charge"), l.installments).joinToString(" · ")
    }
    return if (l.reversal) say("Reversed: {0}").replace("{0}", base) else base
}

/** The small line under it: how it was paid, or which fees. */
fun statementNote(l: StatementLine, say: (String) -> String = { it }): String = when (l.kind) {
    "payment", "refund" -> listOfNotNull(say(methodName(l.method)).ifEmpty { null }, l.installments).joinToString(" · ")
    "discount" -> l.heads ?: ""
    else -> ""
}

/** "Statement-ITTC-0001.pdf": safe in any folder. */
fun statementFileName(roll: String): String =
    "Statement-" + roll.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".pdf"

/** 7 -> "0007". */
fun cardNumber(n: Int): String = n.toString().padStart(4, '0')

/** "AdmitCard-ITTC-0001.pdf". */
fun admitFileName(roll: String): String =
    "AdmitCard-" + roll.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".pdf"

/** "IDCard-ITTC-0001.png". */
fun cardFileName(roll: String): String =
    "IDCard-" + roll.replace(Regex("[^A-Za-z0-9._-]"), "-").take(60) + ".png"
