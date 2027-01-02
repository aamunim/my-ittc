package bd.edu.ittc.my

import bd.edu.ittc.my.api.DueNow
import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.api.Online
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.api.Totals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PayOptionsTest {
    private val st = Student("s1", "ITTC-1", "Student Name")

    private fun fees(payable: Double, due: List<DueNow>, partial: Boolean = false) = Fees(
        hideFees = false,
        student = st,
        totals = Totals(charged = 9000.0, paid = 9000.0 - payable, balance = payable, payable = payable),
        installments = listOf(Installment("i2", "Installment 2", "2027-02-10", balance = 2000.0, status = "overdue")),
        dueNow = due,
        online = Online(enabled = true, partialAllowed = partial),
    )

    @Test fun oneInstallmentDueIsTheOnlyChoice() {
        val o = payOptions(fees(2000.0, listOf(DueNow("i2", "Installment 2", "2027-02-10", 2000.0))))
        assertEquals(1, o.size)
        assertEquals("Installment 2", o[0].title)
        assertEquals("Overdue", o[0].note)
        assertEquals(2000.0, o[0].amount!!, 0.0)
        assertEquals("i2", o[0].installmentId)
    }

    @Test fun severalInstallmentsAddEverythingAndPartAddsAnotherAmount() {
        val o = payOptions(
            fees(
                3500.0,
                listOf(DueNow("i2", "Installment 2", "2027-02-10", 2000.0), DueNow("i3", "Installment 3", "2027-03-10", 1500.0)),
                partial = true,
            ),
        )
        assertEquals(listOf("Installment 2", "Installment 3", "All due now", "Another amount"), o.map { it.title })
        assertEquals("Due 10 Mar 2027", o[1].note)
        assertEquals(3500.0, o[2].amount!!, 0.0)
        assertNull(o[2].installmentId)
        assertTrue(o[3].other)
        assertNull(o[3].amount)
        assertEquals("Tk 10 to Tk 3,500", o[3].note)
    }

    @Test fun nothingDueNothingToChoose() {
        assertTrue(payOptions(fees(0.0, emptyList())).isEmpty())
    }

    @Test fun noOtherAmountWhenAllThatIsDueIsTheLeast() {
        val o = payOptions(fees(10.0, listOf(DueNow("i2", "Installment 2", "2027-02-10", 10.0)), partial = true))
        assertEquals(1, o.size)
    }

    @Test fun typedAmounts() {
        assertEquals(1000.0, readAmount("1000", 2000.0)!!, 0.0)
        assertEquals(1000.5, readAmount(" ১০০০.৫ ", 2000.0)!!, 0.0)
        assertEquals(2000.0, readAmount("2,000", 2000.0)!!, 0.0)
        assertNull(readAmount("2000.01", 2000.0))
        assertNull(readAmount("0", 2000.0))
        assertEquals(10.0, readAmount("10", 2000.0)!!, 0.0)
        assertNull(readAmount("9.99", 2000.0))
        assertNull(readAmount("1.234", 2000.0))
        assertNull(readAmount("abc", 2000.0))
        assertNull(readAmount("", 2000.0))
    }

    @Test fun chargeAsTheServerWorksItOut() {
        // ceil(amount * pct / (100 - pct)), whole taka.
        assertEquals(31.0, gatewayCharge(2000.0, 1.5), 0.0)
        assertEquals(41.0, gatewayCharge(2000.0, 2.0), 0.0)
        assertEquals(0.0, gatewayCharge(2000.0, 0.0), 0.0)
        assertEquals(1.0, gatewayCharge(10.0, 1.0), 0.0)
    }

    @Test fun coveredFeesOfferWhatIsDueNowAndTheExamTheyCameFor() {
        val due = fees(2500.0, listOf(DueNow("i2", "Installment 2", "2027-02-10", 2500.0)), partial = true).copy(hideFees = true)
        assertEquals(listOf(2500.0, null), payOptions(due).map { it.amount })
        // The whole that is left is never told.
        assertEquals("Tk 10 or more", payOptions(due).last().note)
        val exam = Exam(id = "e1", name = "Final", startsOn = "2027-05-10", opensOn = "2027-05-05", maySit = true, installmentId = "x1", feeLeft = 1500.0)
        val with = payOptions(due, exam)
        assertEquals(listOf("i2", "x1", null), with.map { it.installmentId })
        assertEquals(1 to "", payFor(exam, with))
        // Due already, it is there once.
        assertEquals(2, payOptions(due, exam.copy(installmentId = "i2")).size)
    }
}
