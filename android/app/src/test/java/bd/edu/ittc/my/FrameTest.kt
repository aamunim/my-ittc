package bd.edu.ittc.my

import bd.edu.ittc.my.learn.ACCOUNT
import bd.edu.ittc.my.learn.OFFICE
import bd.edu.ittc.my.learn.OFFICE_LMS
import bd.edu.ittc.my.learn.OFFICE_SITE
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.ui.nameOf
import bd.edu.ittc.my.ui.placeOf
import bd.edu.ittc.my.ui.shortDay
import org.junit.Assert.assertEquals
import org.junit.Test

/** The tab or the place of the menu that stays lit while its pages change. */
class FrameTest {
    @Test
    fun `a page below a tab keeps it`() {
        assertEquals("learn/subjects", placeOf(listOf(TODAY, "learn/subjects/lesson/4"), false))
        assertEquals("learn/work", placeOf(listOf(TODAY, "learn/quizzes/2?a=1"), false))
        assertEquals("learn/routine", placeOf(listOf(TODAY, "learn/routine?from=2026-12-19"), false))
        assertEquals(ACCOUNT, placeOf(listOf(TODAY, ACCOUNT, "teachers/3"), true))
    }

    @Test
    fun `one that has none is where it was opened from`() {
        assertEquals(TODAY, placeOf(listOf(TODAY, "learn/materials", "learn/materials/3"), false))
        assertEquals("learn/subjects", placeOf(listOf(TODAY, "learn/subjects/1", "learn/questions/3"), false))
        assertEquals(TODAY, placeOf(listOf(TODAY, "learn/marks"), false))
        assertEquals("learn/work", placeOf(listOf(TODAY, "learn/marks"), true))
    }

    @Test
    fun `the office's own`() {
        assertEquals(OFFICE, placeOf(listOf(OFFICE), true))
        assertEquals(OFFICE_SITE, placeOf(listOf(OFFICE, "$OFFICE/news/new"), true))
        assertEquals(OFFICE_LMS, placeOf(listOf(OFFICE, "$OFFICE/lms/recordings"), true))
        assertEquals("$OFFICE/messages", placeOf(listOf(OFFICE, "$OFFICE/messages/4"), true))
        assertEquals("Messages", nameOf("$OFFICE/messages/4"))
        assertEquals("Lesson", nameOf("learn/subjects/lesson/4"))
        assertEquals("Academic", nameOf("learn/anything"))
    }

    @Test
    fun `short names of the days`() {
        assertEquals("Tue", shortDay("Tuesday"))
        assertEquals("বৃহস্পতি", shortDay("বৃহস্পতিবার"))
    }
}
