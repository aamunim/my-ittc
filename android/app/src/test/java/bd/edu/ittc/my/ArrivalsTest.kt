package bd.edu.ittc.my

import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.HeadPerson
import bd.edu.ittc.my.head.Hours
import bd.edu.ittc.my.head.Look
import bd.edu.ittc.my.head.Stretch
import bd.edu.ittc.my.head.arrivals
import bd.edu.ittc.my.head.shownDays
import bd.edu.ittc.my.head.stretches
import bd.edu.ittc.my.head.usualOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The pictures of staff attendance: who came when, a month as a line, one's own day as a bar. */
class ArrivalsTest {
    private fun day(vararg came: String?, starts: String = "09:00") =
        HeadDay("2026-12-29", "2026-12-29", hours = Hours(starts = starts), people = came.mapIndexed { i, at -> HeadDay.Row("$i", "Sample $i", status = "on_time", came = at) })

    @Test
    fun `a column for each quarter of an hour, on both sides of the start`() {
        val all = arrivals(day("08:41", "08:44", "08:45", "08:59", "09:00", "09:24"))
        assertEquals(15, all.step)
        assertEquals(listOf(510, 525, 540, 555), all.columns.map { it.from })
        assertEquals(listOf(2, 2, 1, 1), all.columns.map { it.people.size })
        assertEquals(listOf(540), all.columns.filter { it.first }.map { it.from })
    }

    @Test
    fun `whoever comes far too late makes the columns wider, not more`() {
        for (at in listOf("10:20", "12:30", "16:59", "23:59", "00:01")) {
            val all = arrivals(day("08:41", at))
            assertTrue(at, all.columns.size <= 6)
            assertEquals(at, 2, all.columns.sumOf { it.people.size })
            assertEquals(at, 1, all.columns.count { it.first })
        }
        for (at in listOf("00:00", "23:59")) assertEquals(1, arrivals(day(at, starts = at)).columns.sumOf { it.people.size })
        assertEquals(2, arrivals(day("00:00", "23:59")).columns.sumOf { it.people.size })
    }

    @Test
    fun `nobody yet, and present without a time`() {
        assertEquals(listOf(525, 540), arrivals(day()).columns.map { it.from })
        assertEquals(1, arrivals(day("08:50", null)).untimed.size)
    }

    @Test
    fun `days that say nothing of anybody are left out`() {
        assertEquals(listOf(0, 2, 3), shownDays(listOf("o-ow", "l--")))
        assertEquals(emptyList<Int>(), shownDays(listOf("", "")))
    }

    @Test
    fun `who went out is out until they come back`() {
        fun day(vararg looks: Look) = HeadPerson.Day("2026-12-01", "on_time", came = "08:56", times = looks.toList())
        assertEquals("11:20", day(Look("08:56", "came"), Look("11:20", "out")).outSince)
        // The face shown again without a button.
        assertEquals("11:20", day(Look("08:56", "came"), Look("11:20", "out"), Look("11:25", "seen")).outSince)
        assertEquals(null, day(Look("08:56", "came"), Look("11:20", "out"), Look("12:05", "back")).outSince)
        assertEquals(null, day().outSince)
    }

    @Test
    fun `in and out until now, or until they left`() {
        val times = listOf(Look("08:56", "came"), Look("08:57", "seen"), Look("11:20", "out"), Look("12:05", "back"))
        assertEquals(listOf(Stretch(536, 680, false), Stretch(680, 725, true), Stretch(725, 830, false)), stretches(times, "13:50"))
        assertEquals(listOf(Stretch(536, 680, false), Stretch(680, 725, true), Stretch(725, 1020, false)), stretches(times + Look("17:00", "left"), "18:00"))
        assertEquals(emptyList<Stretch>(), stretches(emptyList(), "13:50"))
    }

    @Test
    fun `what is usual goes by days of work, and whole ones`() {
        val days = listOf(
            HeadPerson.Day("2026-12-01", "on_time", came = "08:50", went = "17:00", insideMin = 400), HeadPerson.Day("2026-12-02", "late", came = "09:20", insideMin = 60),
            HeadPerson.Day("2026-12-04", "off", came = "12:00"), HeadPerson.Day("2026-12-05", "absent"),
        )
        assertEquals(545 to 400, usualOf(days))
        assertEquals(null to null, usualOf(emptyList()))
    }
}
