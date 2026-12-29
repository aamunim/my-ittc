package bd.edu.ittc.my.util

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId

// Text for the screen (taka, dates) and reading what the student types. In Bangla when the app is;
// receipts, statements and the ID card stay in English (bangla = false).

private const val BN = "০১২৩৪৫৬৭৮৯"

/** Bangla digits to Latin digits; everything else stays. */
fun latinDigits(s: String): String = buildString(s.length) {
    for (c in s) {
        val i = BN.indexOf(c)
        append(if (i >= 0) '0' + i else c)
    }
}

internal fun banglaDigits(s: String): String = buildString(s.length) { for (c in s) append(if (c in '0'..'9') BN[c - '0'] else c) }

/**
 * Taka the Bangladeshi way: lakh grouping (12,34,567), paisa only when there is some.
 * taka(1234567.5) == "Tk 12,34,567.50", or "১২,৩৪,৫৬৭.৫০ টাকা"
 */
fun taka(amount: Double, bangla: Boolean = Tongue.bangla): String {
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
    return (if (negative) "-" else "") + if (bangla) "${banglaDigits(text)} টাকা" else "Tk $text"
}

private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
private val BANGLA_MONTHS = listOf("জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভে", "ডিসে")

private fun day(day: Int, month: Int, year: Int, bangla: Boolean): String =
    if (bangla) banglaDigits("$day ${BANGLA_MONTHS[month - 1]} $year") else "$day ${MONTHS[month - 1]} $year"

/** "2027-01-10" -> "10 Jan 2027"; anything unreadable is shown as it is. */
fun shortDate(iso: String?, bangla: Boolean = Tongue.bangla): String {
    if (iso.isNullOrBlank()) return ""
    return try {
        val d = LocalDate.parse(iso.take(10))
        day(d.dayOfMonth, d.monthValue, d.year, bangla)
    } catch (_: Exception) {
        iso
    }
}

/** "2027-02-05T10:24:00+06:00" -> "5 Feb 2027, 10:24 AM" in Bangladesh time. */
fun dateTime(iso: String?, bangla: Boolean = Tongue.bangla): String {
    if (iso.isNullOrBlank()) return ""
    return try {
        val t = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.of("Asia/Dhaka"))
        val h = if (t.hour % 12 == 0) 12 else t.hour % 12
        val time = "$h:${t.minute.toString().padStart(2, '0')} ${if (t.hour < 12) "AM" else "PM"}"
        "${day(t.dayOfMonth, t.monthValue, t.year, bangla)}, ${if (bangla) banglaDigits(time) else time}"
    } catch (_: Exception) {
        shortDate(iso, bangla)
    }
}

private val WEEK = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
private val BANGLA_WEEK = listOf("সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি", "রবি")
private val LONG_MONTHS = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
private val BANGLA_LONG_MONTHS = listOf("জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর")

/** A day of the week, 0 Sunday to 6 Saturday. */
fun weekday(day: Int, bangla: Boolean = Tongue.bangla): String = ((day + 6) % 7).let { if (bangla) BANGLA_WEEK[it] + "বার" else WEEK[it] }

/** "45 min", "6 h 52 min". */
fun span(minutes: Int): String = if (minutes < 60) say("{0} min", minutes) else say("{0} h {1} min", minutes / 60, minutes % 60)

/** Over a calendar: 0 Sunday to 6 Saturday. */
fun weekdayInShort(day: Int, bangla: Boolean = Tongue.bangla): String = if (bangla) listOf("রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি")[day] else weekday(day, false).take(3)

/** "2026-12-29" -> "Tuesday, 29 December". */
fun longDay(iso: String, bangla: Boolean = Tongue.bangla): String {
    val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return iso
    val name = weekday(d.dayOfWeek.value % 7, bangla)
    return if (bangla) "$name, ${banglaDigits("${d.dayOfMonth}")} ${BANGLA_LONG_MONTHS[d.monthValue - 1]}" else "$name, ${d.dayOfMonth} ${LONG_MONTHS[d.monthValue - 1]}"
}

/** "2026-12-29" -> "Tue 29 Dec". */
fun briefDay(iso: String, bangla: Boolean = Tongue.bangla): String {
    val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return iso
    val i = d.dayOfWeek.value - 1
    return if (bangla) "${BANGLA_WEEK[i]} ${banglaDigits("${d.dayOfMonth}")} ${BANGLA_MONTHS[d.monthValue - 1]}" else "${WEEK[i].take(3)} ${d.dayOfMonth} ${MONTHS[d.monthValue - 1]}"
}

/** "2026-12-01" -> "December 2026". */
fun monthName(iso: String, bangla: Boolean = Tongue.bangla): String {
    val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return iso
    return if (bangla) "${BANGLA_LONG_MONTHS[d.monthValue - 1]} ${banglaDigits("${d.year}")}" else "${LONG_MONTHS[d.monthValue - 1]} ${d.year}"
}

/** "09:24" -> "9:24 AM"; "" for none. */
fun clock(at: String?): String {
    val t = runCatching { LocalTime.parse(at) }.getOrNull() ?: return ""
    return digits("${(t.hour + 11) % 12 + 1}:${t.minute.toString().padStart(2, '0')}") + if (t.hour < 12) " AM" else " PM"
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
    Check(say("At least 8 characters"), new.length >= 8),
    roll?.let { Check(say("Not your roll number"), new.isNotEmpty() && !sameAsRoll(new, it)) },
    Check(say("Both passwords match"), new.isNotEmpty() && new == again),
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
    new.length < 8 -> say("The password must have at least 8 characters.")
    new.toByteArray(Charsets.UTF_8).size > 72 -> say("The password is too long.")
    roll != null && sameAsRoll(new, roll) -> say("Your roll number cannot be your password.")
    new.all { it == new[0] } -> say("Do not repeat one character only.")
    current != null && new == current -> say("The new password must be different from the old one.")
    new != again -> say("The two passwords do not match.")
    else -> null
}
