package bd.edu.ittc.my

import bd.edu.ittc.my.learn.Moving
import bd.edu.ittc.my.learn.Moving.Wrong
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A teacher moves one class of one day: what stands in the way of a time. */
class MovingTest {
    private val one = Json.decodeFromString<Moving>(
        """{"length":60,"usual":{"day":"2027-01-03","at":900},"days":[{"day":"2027-01-10","taken":true}],
            "busy":{"2027-01-04":[{"from":900,"to":960,"words":"Mathematics"},{"from":960,"to":1020,"words":"Another"},{"from":1380,"to":1430,"words":"Late"}]}}""",
    )

    @Test
    fun `a clash says what is there, and the next free time`() {
        assertEquals("Mathematics" to 1020, one.clash("2027-01-04", 930))
        // One ends as the other begins: no clash.
        assertNull(one.clash("2027-01-04", 840))
        assertNull(one.clash("2027-01-04", 1020))
        assertNull(one.clash("2027-01-05", 930))
        // No time left on that day.
        assertEquals("Late" to null, one.clash("2027-01-04", 1380))
    }

    @Test
    fun `a time that cannot be taken`() {
        fun wrong(day: String, at: Int, from: Moving = one) = from.wrong(day, at, "2027-01-03", 720)
        assertNull(wrong("2027-01-03", 1260))
        // It may have begun a moment ago.
        assertNull(wrong("2027-01-03", 716))
        assertEquals(Wrong.OVER, wrong("2027-01-03", 700))
        assertEquals(Wrong.OVER, wrong("2027-01-02", 1260))
        assertEquals(Wrong.LATE, wrong("2027-01-04", 1400))
        assertNull(wrong("2027-01-04", 1380))
        assertEquals(Wrong.TAKEN, wrong("2027-01-10", 600))
        assertEquals(Wrong.SAME, wrong("2027-01-03", 900))
        // Moved already: back to its own time is a change.
        assertNull(wrong("2027-01-03", 900, one.copy(moved = "Moved to 9:00 PM")))
    }
}
