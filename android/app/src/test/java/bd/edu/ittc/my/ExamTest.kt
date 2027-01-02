package bd.edu.ittc.my

import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.Exams
import bd.edu.ittc.my.receipt.admitFileName
import bd.edu.ittc.my.receipt.cardNumber
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class ExamTest {
    private val one = Exam("e", "In-course exam", "2027-05-10", maySit = true, opensOn = "2027-05-05", state = "dues", installmentId = "x", fee = 500.0, feeLeft = 500.0, duesLeft = 3000.0)

    @Test fun theStepsAndTheMoneyFollowWhatTheExamAsksFor() {
        assertEquals(1 to 4, steps(one))
        assertEquals(3500.0, toPay(one), 0.0)
        assertEquals(500.0, toPay(one.copy(needDues = false)), 0.0)
        assertEquals(2 to 3, steps(one.copy(fee = 0.0, feeLeft = 0.0, duesLeft = 0.0, state = "waiting")))
        assertEquals(1 to 5, steps(one.copy(needPhoto = true)))
        assertEquals(4 to 4, steps(one.copy(allowed = true, state = "open")))
        assertEquals(0.0, toPay(one.copy(allowed = true)), 0.0)
        assertEquals(0.0, toPay(one.copy(maySit = false)), 0.0)
    }

    @Test fun payingChoosesWhatOpensTheCard() {
        val fee = PayOption("Exam", "", 500.0, "x")
        val old = PayOption("3rd", "", 3000.0, "y")
        val later = PayOption("4th", "", 3000.0, "z")
        val all = PayOption("All", "", 6500.0)
        val other = PayOption("Other", "", null, other = true)
        assertEquals(0 to "", payFor(one.copy(duesLeft = 0.0), listOf(fee, later, all, other)))
        assertEquals(4 to "3500", payFor(one, listOf(old, fee, later, all, other)))
        assertEquals("one at a time when parts are not taken", 1 to "", payFor(one, listOf(old, fee, later, all)))
        assertEquals(2 to "", payFor(one, listOf(old, fee, PayOption("All", "", 3500.0), other)))
        assertEquals(0 to "", payFor(one.copy(feeLeft = 0.0, duesLeft = 4000.0), listOf(old, later, all)))
    }

    @Test fun eachNewsHasItsOwnKey() {
        assertEquals("asked", examNews(one, "2027-05-01", false)?.key)
        assertEquals("late", examNews(one, "2027-05-05", false)?.key)
        assertEquals("open", examNews(one.copy(state = "open"), "2027-05-10", false)?.key)
        assertNull(examNews(one.copy(state = "open"), "2027-05-11", false))
        assertNull(examNews(one.copy(state = "waiting"), "2027-05-01", false))
        assertNull(examNews(one.copy(state = "not_allowed", maySit = false), "2027-05-01", false))
        assertNull(examNews(one, null, false))
        // Covered: no amount in the notice nor on the card.
        assertFalse(listOf(examNews(one, "2027-05-01", true)!!.text, standing(one, true)).any { "Tk" in it })
    }

    @Test fun theServersAnswerIsRead() {
        val list = Json { ignoreUnknownKeys = true; explicitNulls = false }.decodeFromString<Exams>(
            """{"exams":[{"id":"e","name":"N","starts_on":"2027-05-10","subjects":["A"],"routine_url":null,"may_sit":false,"attendance":61.00,"opens_on":"2027-05-05","state":"not_allowed","allowed":false,"installment_id":null,"fee":0,"fee_due_on":null,"need_fee":true,"fee_left":0,"need_dues":true,"dues_left":0,"dues_since":null,"need_photo":false,"has_photo":true}]}""",
        ).exams
        assertEquals(61.0, list.single().attendance!!, 0.0)
        assertEquals("0007", cardNumber(7))
        assertEquals("AdmitCard-ITTC-1-2.pdf", admitFileName("ITTC-1/2"))
    }
}
