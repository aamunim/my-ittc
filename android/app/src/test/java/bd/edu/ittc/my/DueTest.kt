package bd.edu.ittc.my

import bd.edu.ittc.my.api.DueNow
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.api.LateFee
import bd.edu.ittc.my.api.StatementLine
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.api.Totals
import bd.edu.ittc.my.receipt.cardFileName
import bd.edu.ittc.my.receipt.statementFileName
import bd.edu.ittc.my.receipt.statementNote
import bd.edu.ittc.my.receipt.statementTitle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class DueTest {
    @Test fun pillarsArePaidToPayNowOrLater() {
        val f = Fees(
            hideFees = false,
            student = st,
            installments = listOf(
                Installment("a", "ভর্তির সময়", "2026-01-10", charged = 5000.0, discounted = 500.0, paid = 4500.0, status = "paid"),
                Installment("b", "কিস্তি ২", "2026-02-10", charged = 5000.0, paid = 2000.0, balance = 3000.0, status = "overdue"),
                Installment("c", "কিস্তি ৩", "2026-03-10", charged = 5000.0, balance = 5000.0),
                Installment("d", "কিস্তি ৪", null, charged = 5000.0, balance = 5000.0),
            ),
            dueNow = listOf(DueNow("b", "কিস্তি ২", "2026-02-10", 3000.0), DueNow("c", "কিস্তি ৩", "2026-03-10", 5000.0)),
        )
        assertEquals(
            listOf(
                Pillar("a", "1st", "Jan", PillarKind.Paid, 1f),
                Pillar("b", "2nd", "Feb", PillarKind.Now, 0.4f),
                Pillar("c", "3rd", "Mar", PillarKind.Now, 0f),
                Pillar("d", "4th", "", PillarKind.Later, 0f),
            ),
            pillars(f),
        )
    }

    @Test fun aFeeIsToldOnceBeforeItsDayOnItAndWeeklyWhenLate() {
        fun on(day: String, status: String = "due") = dueNews(Fees(hideFees = false, student = st, today = day, installments = listOf(Installment("a", "Installment 1", "2026-03-10", charged = 5000.0, balance = 5000.0, status = status))))?.key
        assertNull(on("2026-03-06"))
        assertEquals(listOf("soon:a", "soon:a", "today:a"), listOf(on("2026-03-07"), on("2026-03-09"), on("2026-03-10")))
        assertEquals(listOf("late:a:0", "late:a:0", "late:a:1"), listOf("2026-03-11", "2026-03-16", "2026-03-17").map { on(it, "overdue") })
        assertNull(dueNews(Fees(hideFees = false, student = st, today = "2026-03-10", installments = listOf(Installment("a", "Installment 1", "2026-03-10", charged = 5000.0, paid = 5000.0, status = "paid")))))
    }

    @Test fun pillarNumbersFollowTheOfficesNames() {
        assertEquals(listOf("", "1st", "2nd"), marks(listOf("Admission", "1st installment", "Installment 2")))
        assertEquals(listOf("1st", "2nd"), marks(listOf("January 2026", "February 2026")))
        assertEquals(listOf("11th", "12th", "13th", "21st", "22nd", "23rd"), listOf(11, 12, 13, 21, 22, 23).map(::ordinal))
    }

    /** As the server sends them while the office covers the amounts. */
    private fun covered(today: String, vararg i: Installment, now: List<DueNow>) = Fees(student = st, today = today, totals = Totals(payable = now.sumOf { it.due }), installments = i.toList(), dueNow = now)

    @Test fun coveredFeesAreToldWithoutAnyAmount() {
        val one = Installment("a", "Installment 1", "2026-01-05", status = "paid")
        val two = Installment("b", "Installment 2", "2026-02-05")
        val three = Installment("c", "Installment 3", "2026-03-05")
        val due = listOf(DueNow("b", "Installment 2", "2026-02-05", 2500.0))

        val coming = covered("2026-02-02", one, two, three, now = due)
        assertEquals(DueAlert(Tone.Info, "⏳", "Next: Installment 2", "due in 3 days (5 Feb 2026)"), dueAlert(coming))
        assertEquals("soon:b", dueNews(coming)?.key)
        assertEquals(listOf(PillarKind.Paid, PillarKind.Now, PillarKind.Later), pillars(coming).map { it.kind })
        assertEquals(DueAlert(Tone.Warn, "৳", "Installment 2 is due now", "due today"), dueAlert(coming.copy(today = "2026-02-05")))

        val late = two.copy(status = "overdue")
        val fee = listOf(LateFee("b", 200.0, "2026-02-16"))
        assertEquals(DueAlert(Tone.Bad, "!", "Installment 2 is overdue", "5 days overdue", "Pay by 15 Feb 2026 to avoid a late fee"), dueAlert(covered("2026-02-10", one, late, three, now = due).copy(lateFees = fee)))
        assertEquals("A late fee will be added", dueAlert(covered("2026-02-20", one, late, three, now = due).copy(lateFees = fee))?.lateFee)
        val both = dueAlert(covered("2026-03-10", one, late, three.copy(status = "overdue"), now = due))
        assertEquals("2 installments are overdue" to "Overdue since 5 Feb 2026", both?.title to both?.sub)
        assertEquals(Tone.Good, dueAlert(covered("2026-03-10", one, now = emptyList()))?.tone)
    }

    private val st = Student("s1", "ITTC-1", "Student Name")

    private fun fees(vararg i: Installment, payable: Double = 0.0, late: List<LateFee> = emptyList()) = Fees(
        hideFees = false,
        student = st,
        totals = Totals(charged = i.sumOf { it.charged }, balance = i.sumOf { it.balance }, payable = payable),
        installments = i.toList(),
        today = "2027-01-10",
        lateFees = late,
    )

    @Test fun countdownReadsLikeASentence() {
        val today = LocalDate.parse("2027-01-10")
        assertEquals("due today", countdown(today, today))
        assertEquals("due tomorrow", countdown(today, today.plusDays(1)))
        assertEquals("due in 12 days", countdown(today, today.plusDays(12)))
        assertEquals("1 day overdue", countdown(today, today.minusDays(1)))
        assertEquals("5 days overdue", countdown(today, today.minusDays(5)))
    }

    @Test fun nextInstallmentWithDaysLeftAndLateFee() {
        val f = fees(
            Installment("i1", "Installment 1", "2027-01-01", charged = 3000.0, paid = 3000.0, status = "paid"),
            Installment("i2", "Installment 2", "2027-01-22", charged = 2000.0, balance = 2000.0),
            late = listOf(LateFee("i2", 200.0, "2027-01-28")),
        )
        val a = dueAlert(f)!!
        assertEquals(Tone.Info, a.tone)
        assertEquals("Next: Installment 2", a.title)
        assertEquals("Tk 2,000 · due in 12 days (22 Jan 2027)", a.sub)
        assertEquals("Pay by 27 Jan 2027 to avoid a Tk 200 late fee", a.lateFee)
    }

    @Test fun overdueSaysHowLongAndThatTheFeeIsComing() {
        val f = fees(
            Installment("i1", "Installment 1", "2027-01-01", charged = 3000.0, balance = 3000.0, status = "overdue"),
            payable = 3000.0,
            late = listOf(LateFee("i1", 200.0, "2027-01-07")),
        )
        val a = dueAlert(f)!!
        assertEquals(Tone.Bad, a.tone)
        assertEquals("Installment 1 is overdue", a.title)
        assertEquals("Tk 3,000 · 9 days overdue", a.sub)
        assertEquals("A Tk 200 late fee will be added", a.lateFee)
    }

    @Test fun dueNowAndAllPaid() {
        val due = fees(Installment("i1", "Installment 1", "2027-01-10", charged = 1000.0, balance = 1000.0), payable = 1000.0)
        assertEquals("Tk 1,000 is due now", dueAlert(due)!!.title)
        assertEquals("Installment 1 · due today", dueAlert(due)!!.sub)
        assertNull(dueAlert(due)!!.lateFee)
        val paid = fees(Installment("i1", "Installment 1", "2027-01-01", charged = 1000.0, paid = 1000.0, status = "paid"))
        assertEquals(Tone.Good, dueAlert(paid)!!.tone)
        assertNull(dueAlert(fees()))
    }

    @Test fun noLateFeeWithoutTheServersDate() {
        val f = fees(Installment("i2", "Installment 2", "2027-01-22", balance = 2000.0), late = listOf(LateFee("i2", 200.0, "2027-01-28")))
            .copy(today = null)
        assertNull(lateFeeNote(f, "i2"))
    }

    @Test fun statementLinesReadForPeople() {
        assertEquals("Course fee · Installment 1", statementTitle(StatementLine(kind = "charge", heads = "Course fee", installments = "Installment 1")))
        assertEquals("Late fee · Installment 2", statementTitle(StatementLine(kind = "late_fee", installments = "Installment 2")))
        assertEquals("Payment · R-1", statementTitle(StatementLine(kind = "payment", receiptNo = "R-1")))
        assertEquals("Reversed: Refund · R-2", statementTitle(StatementLine(kind = "refund", receiptNo = "R-2", reversal = true)))
        assertEquals("bKash · Installment 1", statementNote(StatementLine(kind = "payment", method = "bkash", installments = "Installment 1")))
        assertEquals("Statement-ITTC-0001.pdf", statementFileName("ITTC/0001"))
        assertEquals("IDCard-ITTC-0001.png", cardFileName("ITTC 0001"))
    }
}
