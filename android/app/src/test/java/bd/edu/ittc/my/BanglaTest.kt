package bd.edu.ittc.my

import bd.edu.ittc.my.util.bnDate
import bd.edu.ittc.my.util.bnDigits
import bd.edu.ittc.my.util.codeInSms
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.normalizePhone
import bd.edu.ittc.my.util.readCode
import bd.edu.ittc.my.util.readRoll
import bd.edu.ittc.my.util.taka
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BanglaTest {
    @Test fun digits() {
        assertEquals("০১৭১১", bnDigits("01711"))
    }

    @Test fun takaUsesLakhGrouping() {
        assertEquals("৳০", taka(0.0))
        assertEquals("৳৯৯৯", taka(999.0))
        assertEquals("৳১,০০০", taka(1000.0))
        assertEquals("৳১,২৩,৪৫৬", taka(123456.0))
        assertEquals("৳১২,৩৪,৫৬৭.৫০", taka(1234567.5))
        assertEquals("৳১.১০", taka(1.1))
        assertEquals("-৳৫০০", taka(-500.0))
    }

    @Test fun dates() {
        assertEquals("১০ জানুয়ারি ২০২৭", bnDate("2027-01-10"))
        assertEquals("", bnDate(null))
        assertEquals("not a date", bnDate("not a date"))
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
        assertEquals("পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।", newPasswordProblem("short", "short", null, null))
        assertEquals("পাসওয়ার্ড অনেক লম্বা হয়ে গেছে।", newPasswordProblem("অ".repeat(30), "অ".repeat(30), null, null))
        assertEquals("রোল নম্বর পাসওয়ার্ড হতে পারবে না।", newPasswordProblem("ittc-2025", "ittc-2025", "ITTC-2025", null))
        assertEquals("একই অক্ষর বারবার দিয়ে পাসওয়ার্ড হয় না।", newPasswordProblem("aaaaaaaa", "aaaaaaaa", null, null))
        assertEquals("নতুন পাসওয়ার্ড আগেরটা থেকে আলাদা হতে হবে।", newPasswordProblem("Abcd-2345", "Abcd-2345", null, "Abcd-2345"))
        assertEquals("দুইবার একই পাসওয়ার্ড লিখুন।", newPasswordProblem("my-own-pass", "my-own-pas", null, null))
    }
}
