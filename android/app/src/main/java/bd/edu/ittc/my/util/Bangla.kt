package bd.edu.ittc.my.util

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate

// Text for the screen: Bangla digits, taka, dates; and reading what the student types.

private const val BN = "০১২৩৪৫৬৭৮৯"

/** Latin digits to Bangla digits; everything else stays. */
fun bnDigits(s: String): String = buildString(s.length) {
    for (c in s) append(if (c in '0'..'9') BN[c - '0'] else c)
}

/** Bangla digits to Latin digits; everything else stays. */
fun latinDigits(s: String): String = buildString(s.length) {
    for (c in s) {
        val i = BN.indexOf(c)
        append(if (i >= 0) '0' + i else c)
    }
}

/**
 * Taka the Bangladeshi way: lakh grouping (12,34,567), paisa only when there is some, Bangla digits.
 * taka(1234567.5) == "৳১২,৩৪,৫৬৭.৫০"
 */
fun taka(amount: Double): String {
    val v = BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP)
    val negative = v.signum() < 0
    val abs = v.abs()
    val whole = abs.setScale(0, RoundingMode.DOWN).toPlainString()
    val paisa = abs.remainder(BigDecimal.ONE).movePointRight(2).setScale(0, RoundingMode.HALF_UP).toInt()
    val grouped = if (whole.length <= 3) whole else {
        val head = whole.dropLast(3)
        head.reversed().chunked(2).joinToString(",").reversed() + "," + whole.takeLast(3)
    }
    val text = if (paisa == 0) grouped else "$grouped.${paisa.toString().padStart(2, '0')}"
    return (if (negative) "-" else "") + "৳" + bnDigits(text)
}

private val MONTHS = listOf(
    "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
    "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
)

/** "2027-01-10" -> "১০ জানুয়ারি ২০২৭"; anything unreadable is shown as it is. */
fun bnDate(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    return try {
        val d = LocalDate.parse(iso.take(10))
        bnDigits("${d.dayOfMonth} ") + MONTHS[d.monthValue - 1] + bnDigits(" ${d.year}")
    } catch (_: Exception) {
        iso
    }
}

/**
 * A Bangladeshi mobile number as the office keeps it (01XXXXXXXXX), or null. The same rule as the
 * API and the database: +880, spaces, dashes and Bangla digits are all fine.
 */
fun normalizePhone(raw: String): String? {
    val d = latinDigits(raw).filter { it in '0'..'9' }
    return if (Regex("^(88)?01[3-9][0-9]{8}$").matches(d)) "0" + d.takeLast(10) else null
}

/** A six-digit sign-in code from what was typed or from the SMS, or null. */
fun readCode(raw: String): String? {
    val c = latinDigits(raw).filter { !it.isWhitespace() }
    return if (Regex("^[0-9]{6}$").matches(c)) c else null
}

/** The first six-digit code in an SMS. */
fun codeInSms(message: String): String? =
    Regex("(?<![0-9])([0-9]{6})(?![0-9])").find(latinDigits(message))?.groupValues?.get(1)
