package bd.edu.ittc.my

import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.api.ReceiptLine
import bd.edu.ittc.my.api.StatementLine
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.inTongue
import bd.edu.ittc.my.receipt.methodName
import bd.edu.ittc.my.receipt.receiptFor
import bd.edu.ittc.my.receipt.statementTitle
import bd.edu.ittc.my.util.BANGLA
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** English, and Bangla for those who turn it on. */
class TongueTest {
    @After
    fun back() = Tongue.begin(false)

    @Test
    fun `every text the app says has its Bangla`() {
        val said = File("src/main/java").walk().filter { it.extension == "kt" }
            .flatMap { f -> Regex("""\bsay\((?:if \([^"]*\) )?"((?:[^"\\]|\\.)*)"(?: else "((?:[^"\\]|\\.)*)")?""").findAll(f.readText()).flatMap { it.groupValues.drop(1) } }
            .filter { it.isNotEmpty() }.map { it.replace("\\\"", "\"") }.toSet()
        assertTrue("only ${said.size} found", said.size > 200)
        assertEquals(emptySet<String>(), said - BANGLA.keys)
        for (way in listOf("online", "cash", "bkash", "nagad", "bank", "rocket", "card", "other")) assertTrue(way, methodName(way) in BANGLA)
        for (status in listOf("Active", "Completed", "Dropped", "Archived")) assertTrue(status, status in BANGLA)
        // The same blanks in both.
        for ((en, bn) in BANGLA) assertEquals(en, Regex("\\{\\d}").findAll(en).map { it.value }.toSet(), Regex("\\{\\d}").findAll(bn).map { it.value }.toSet())
    }

    @Test
    fun `numbers and dates follow the language, papers stay in English`() {
        Tongue.turn(true)
        assertEquals("১২,৩৪,৫৬৭.৫০ টাকা", taka(1234567.5))
        assertEquals("Tk 500", taka(500.0, false))
        assertEquals("১০ জানু ২০২৭", shortDate("2027-01-10"))
        assertEquals("5 Feb 2027, 10:24 AM", dateTime("2027-02-05T10:24:00+06:00", false))
        assertEquals("আর ৫ দিন বাকি", say("due in {0} days", 5))
        assertEquals("অনেকবার চেষ্টা হয়েছে। ৪০ সেকেন্ড পরে আবার চেষ্টা করুন।", errorText("too_many_requests", 40))
        val line = StatementLine(date = "2027-01-10", kind = "payment", receiptNo = "R-1", reversal = true)
        assertEquals("Reversed: Payment · R-1", statementTitle(line))
        assertEquals("বাতিল: পেমেন্ট · R-1", statementTitle(line) { say(it) })
    }

    @Test
    fun `a receipt says what it was for, in both languages`() {
        val fee = Receipt(id = "1", receiptNo = "R-1", lines = listOf(ReceiptLine("Installment 2", "Tuition fee", amount = 1.0), ReceiptLine("Installment 2", "Tuition fee", amount = 2.0)))
        val service = Receipt(id = "2", receiptNo = "R-2", purpose = "service", lines = listOf(ReceiptLine("Services and other", "Testimonial", "প্রশংসাপত্র", 200.0), ReceiptLine("Services and other", "Mark sheet", "নম্বরপত্র", 500.0)))
        val old = Receipt(id = "3", receiptNo = "R-3", purpose = "old_due", lines = listOf(ReceiptLine("Earlier dues", "Earlier dues", "পূর্বের বকেয়া", 500.0)))
        assertEquals(listOf("Installment 2 · Tuition fee"), receiptFor(fee))
        assertEquals(listOf("Services and other: Testimonial, Mark sheet"), receiptFor(service))
        assertEquals(listOf("Earlier dues"), receiptFor(old))
        Tongue.turn(true)
        assertEquals(listOf("সেবা ও অন্যান্য: প্রশংসাপত্র, নম্বরপত্র"), receiptFor(service))
        assertEquals(listOf("পূর্বের বকেয়া"), receiptFor(old))
    }

    @Test
    fun `the choice is kept, and the LMS opens in it`() {
        var kept: Boolean? = null
        Tongue.keep = { kept = it }
        Tongue.turn(true)
        assertEquals(true, kept)
        Tongue.keep = {}
        assertEquals("bn/learn", inTongue(null, true))
        assertEquals("bn/learn/marks?a=1", inTongue("learn/marks?a=1", true))
        assertEquals("learn/marks", inTongue("bn/learn/marks", false))
        assertEquals(null, inTongue(null, false))
    }

    @Test
    fun `blanks are filled, and no pattern has a brace that Android refuses`() {
        assertEquals("MY ITTC v4.0.7 · Pull down to refresh", say("MY ITTC v{0} · Pull down to refresh", "4.0.7"))
        assertEquals("2 of 3 installments paid", say("{0} of {1} installments paid", 2, 3))
        // Android's regex (ICU) throws on a "}" that closes nothing; the computer's, which runs these tests, does not.
        val bad = File("src/main/java").walk().filter { it.extension == "kt" }.flatMap { f ->
            Regex("""Regex\("((?:[^"\\]|\\.)*)"""").findAll(f.readText()).map { it.groupValues[1] }
        }.filter { p ->
            val rest = p.replace("\\\\", "\\").replace(Regex("""\\[pP]\{\w+\}|\\.|\[(?:\\.|[^\]])*\]|\{\d+(?:,\d*)?\}"""), "")
            '{' in rest || '}' in rest
        }.toList()
        assertEquals(emptyList<String>(), bad)
    }
}
