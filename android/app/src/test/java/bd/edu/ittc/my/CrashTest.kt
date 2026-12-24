package bd.edu.ittc.my

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

class CrashTest {
    private val file = File.createTempFile("crash", ".json").apply { delete() }
    private val note = CrashNote(file, "0.4.0 (1571)", "15", "Maker Phone")

    @Test fun `a crash is kept without its message until the website has it`() = runBlocking {
        note.tell { error("nothing to tell") }
        note.write(IllegalStateException("roll ITTC-1", IOException("secret")))
        val told = mutableListOf<Crash>()
        note.tell { throw IOException() }
        note.tell { told += it; false }
        assertTrue(file.exists())
        note.tell { told += it; true }
        assertFalse(file.exists())
        assertEquals(2, told.size)
        val c = told.last()
        assertEquals(listOf("0.4.0 (1571)", "15", "Maker Phone"), listOf(c.version, c.android, c.phone))
        assertTrue(c.trace.startsWith("java.lang.IllegalStateException\n  at bd.edu.ittc.my.CrashTest"))
        assertTrue("Caused by: java.io.IOException" in c.trace)
        assertFalse("ITTC-1" in c.trace || "secret" in c.trace)
        file.writeText("{")
        note.tell { error("not a crash") }
        assertFalse(file.exists())
    }
}
