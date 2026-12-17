package bd.edu.ittc.my.util

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

// Text for the screen (taka, dates) and reading what the student types. The app is in English;
// a student may still type Bangla digits, and the office's SMS is in Bangla.

private const val BN = "০১২৩৪৫৬৭৮৯"

/** Bangla digits to Latin digits; everything else stays. */
fun latinDigits(s: String): String = buildString(s.length) {
    for (c in s) {
        val i = BN.indexOf(c)
        append(if (i >= 0) '0' + i else c)
    }
}

/**
 * Taka the Bangladeshi way: lakh grouping (12,34,567), paisa only when there is some.
 * taka(1234567.5) == "Tk 12,34,567.50"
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
    return (if (negative) "-" else "") + "Tk " + text
}

private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

/** "2027-01-10" -> "10 Jan 2027"; anything unreadable is shown as it is. */
fun shortDate(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    return try {
        val d = LocalDate.parse(iso.take(10))
        "${d.dayOfMonth} ${MONTHS[d.monthValue - 1]} ${d.year}"
    } catch (_: Exception) {
        iso
    }
}

/** "2027-02-05T10:24:00+06:00" -> "5 Feb 2027, 10:24 AM" in Bangladesh time. */
fun dateTime(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    return try {
        val t = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.of("Asia/Dhaka"))
        val h = if (t.hour % 12 == 0) 12 else t.hour % 12
        "${t.dayOfMonth} ${MONTHS[t.monthValue - 1]} ${t.year}, $h:${t.minute.toString().padStart(2, '0')} ${if (t.hour < 12) "AM" else "PM"}"
    } catch (_: Exception) {
        shortDate(iso)
    }
}

/** Good morning, afternoon or evening, for the hour of the day (0 to 23). */
fun greeting(hour: Int): String = when (hour) {
    in 5..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    else -> "Good evening"
}

/** Initials for the avatar: "Student Name" -> "SN". */
fun initials(name: String): String =
    name.split(' ', '.', '-').filter { it.isNotBlank() }.take(2).joinToString("") { it.first().uppercase() }.ifEmpty { "?" }

/** 01711000001 -> "017•• •••001": enough to recognise one's number on screen. */
fun maskPhone(phone: String): String =
    if (phone.length < 8) phone else phone.take(3) + "•• •••" + phone.takeLast(3)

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

/** A roll number as typed (the student code): any case, Bangla digits fine. Upper-cased, or null. */
fun readRoll(raw: String): String? {
    val c = latinDigits(raw).trim().uppercase()
    return if (Regex("^[A-Z0-9][A-Z0-9._/-]{0,39}$").matches(c)) c else null
}

/** One line of the new-password checklist, ticked when [ok]. */
data class Check(val label: String, val ok: Boolean)

/** The checklist under the new password, ticked as the student types. */
fun passwordChecks(new: String, again: String, roll: String?): List<Check> = listOfNotNull(
    Check("At least 8 characters", new.length >= 8),
    roll?.let { Check("Not your roll number", new.isNotEmpty() && !sameAsRoll(new, it)) },
    Check("Both passwords match", new.isNotEmpty() && new == again),
)

/** 0 to 4: how hard the password is to guess, for the bar under it. */
fun passwordStrength(p: String): Int {
    if (p.length < 8) return if (p.isEmpty()) 0 else 1
    val kinds = listOf(p.any { it.isLowerCase() }, p.any { it.isUpperCase() }, p.any { it.isDigit() }, p.any { !it.isLetterOrDigit() })
        .count { it }
    return (1 + (if (p.length >= 12) 1 else 0) + (if (kinds >= 3) 2 else if (kinds == 2) 1 else 0)).coerceAtMost(4)
}

private fun sameAsRoll(p: String, roll: String) = latinDigits(p).trim().uppercase() == roll.uppercase()

/**
 * What is wrong with a new password, for the screen, or null. The same rule as the API: 8 to 72
 * bytes, not the roll number, not one character over and over, typed the same twice.
 */
fun newPasswordProblem(new: String, again: String, roll: String?, current: String?): String? = when {
    new.length < 8 -> "The password must have at least 8 characters."
    new.toByteArray(Charsets.UTF_8).size > 72 -> "The password is too long."
    roll != null && sameAsRoll(new, roll) -> "Your roll number cannot be your password."
    new.all { it == new[0] } -> "Do not repeat one character only."
    current != null && new == current -> "The new password must be different from the old one."
    new != again -> "The two passwords do not match."
    else -> null
}
