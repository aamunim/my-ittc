package bd.edu.ittc.my

import bd.edu.ittc.my.util.codeInSms
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.maskPhone
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.passwordChecks
import bd.edu.ittc.my.util.passwordStrength
import bd.edu.ittc.my.util.readCode
import bd.edu.ittc.my.util.readRoll
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FormatTest {
    @Test fun takaUsesLakhGrouping() {
        assertEquals("Tk 0", taka(0.0))
        assertEquals("Tk 999", taka(999.0))
        assertEquals("Tk 1,000", taka(1000.0))
        assertEquals("Tk 1,23,456", taka(123456.0))
        assertEquals("Tk 12,34,567.50", taka(1234567.5))
        assertEquals("Tk 1.10", taka(1.1))
        assertEquals("-Tk 500", taka(-500.0))
    }

    @Test fun dates() {
        assertEquals("10 Jan 2027", shortDate("2027-01-10"))
        assertEquals("", shortDate(null))
        assertEquals("not a date", shortDate("not a date"))
        assertEquals("5 Feb 2027, 10:24 AM", dateTime("2027-02-05T10:24:00+06:00"))
        assertEquals("5 Feb 2027, 12:05 PM", dateTime("2027-02-05T06:05:00Z"))
        assertEquals("5 Feb 2027, 12:00 AM", dateTime("2027-02-04T18:00:00Z"))
    }

    @Test fun smallTexts() {
        assertEquals("Good morning", greeting(9))
        assertEquals("Good afternoon", greeting(13))
        assertEquals("Good evening", greeting(21))
        assertEquals("Good evening", greeting(2))
        assertEquals("SN", initials("student name"))
        assertEquals("M", initials("Mitu"))
        assertEquals("017•• •••001", maskPhone("01711000001"))
    }

    @Test fun phonesAsTheOfficeKeepsThem() {
        assertEquals("01711000001", normalizePhone("01711000001"))
        assertEquals("01711000001", normalizePhone("+880 1711-000001"))
        assertEquals("01711000001", normalizePhone("০১৭১১০০০০০১"))
        assertNull(normalizePhone("01211000001"))
        assertNull(normalizePhone("1711000001"))
        assertNull(normalizePhone(""))
    }

    @Test fun codes() {
        assertEquals("123456", readCode("১২৩ ৪৫৬"))
        assertNull(readCode("12345"))
        assertEquals("482913", codeInSms("MY ITTC লগইন কোড: 482913। কাউকে বলবেন না। ৫ মিনিট পর্যন্ত চলবে।"))
        assertEquals("482913", codeInSms("কোড: ৪৮২৯১৩"))
        assertNull(codeInSms("call 01711000001"))
    }

    @Test fun rolls() {
        assertEquals("ITTC-25-0042", readRoll(" ittc-25-0042 "))
        assertEquals("1234", readRoll("১২৩৪"))
        assertNull(readRoll(""))
        assertNull(readRoll("-12"))
        assertNull(readRoll("A B"))
    }

    @Test fun newPasswords() {
        assertNull(newPasswordProblem("my-own-pass", "my-own-pass", "ITTC-1", "Abcd-2345"))
        assertEquals("The password must have at least 8 characters.", newPasswordProblem("short", "short", null, null))
        assertEquals("The password is too long.", newPasswordProblem("অ".repeat(30), "অ".repeat(30), null, null))
        assertEquals("Your roll number cannot be your password.", newPasswordProblem("ittc-2025", "ittc-2025", "ITTC-2025", null))
        assertEquals("Do not repeat one character only.", newPasswordProblem("aaaaaaaa", "aaaaaaaa", null, null))
        assertEquals("The new password must be different from the old one.", newPasswordProblem("Abcd-2345", "Abcd-2345", null, "Abcd-2345"))
        assertEquals("The two passwords do not match.", newPasswordProblem("my-own-pass", "my-own-pas", null, null))
    }

    @Test fun passwordChecklist() {
        val none = passwordChecks("", "", "ITTC-1")
        assertEquals(listOf("At least 8 characters", "Not your roll number", "Both passwords match"), none.map { it.label })
        assertTrue(none.none { it.ok })
        assertTrue(passwordChecks("my-own-pass", "my-own-pass", "ITTC-1").all { it.ok })
        assertEquals(false, passwordChecks("ittc-1234", "ittc-1234", "ITTC-1234")[1].ok)
        assertEquals(2, passwordChecks("abcdefgh", "x", null).size)
        assertEquals(0, passwordStrength(""))
        assertEquals(1, passwordStrength("short"))
        assertEquals(1, passwordStrength("abcdefgh"))
        assertEquals(4, passwordStrength("My-own-pass-2027"))
    }
}
