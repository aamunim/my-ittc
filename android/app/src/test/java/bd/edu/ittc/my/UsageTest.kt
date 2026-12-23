package bd.edu.ittc.my

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import java.io.File
import java.io.IOException

class UsageTest {
    private var time = 1_000_000L
    private val sent = mutableListOf<Sending>()
    private var network: () -> Boolean = { true }
    private val file = File.createTempFile("usage", ".json").apply { delete(); deleteOnExit() }

    private fun usage() = Usage(file, false, { time }, { time }) { sent += it; network() }

    private fun pass(seconds: Int) { time += seconds * 1000L }

    private fun said() = sent.last().looks.map { listOf(it.p, it.s, it.o, it.w) }

    @Test fun timeRunsOnlyWhileAPageIsInFront() = runBlocking {
        val usage = usage()
        usage.see("sign-in")
        pass(10)
        usage.see("home", "a")
        usage.mine("a", "sealed-a")
        usage.mine("a", "sealed-again")
        pass(5)
        usage.see("/learn", "a")
        pass(30)
        usage.see(null)
        pass(500)
        usage.see("/learn", "a")
        pass(7)
        usage.tell()
        assertEquals(listOf(listOf("sign-in", 10, true, null), listOf("home", 0, true, null), listOf("home", 5, false, "sealed-a"), listOf("/learn", 30, true, "sealed-a"), listOf("/learn", 7, false, "sealed-a")), said())
        pass(60)
        usage.tell()
        assertEquals(listOf(listOf("/learn", 60, false, "sealed-a")), said())
        // Another one's sign-in on the same phone.
        usage.see("home", "b")
        usage.tell()
        assertEquals(listOf(listOf("home", 0, true, null)), said())
    }

    @Test fun whatDidNotGoWaitsAndGoesOnce() = runBlocking {
        network = { throw IOException() }
        val first = usage()
        first.see("home")
        pass(20)
        first.tell()
        pass(20)
        first.see(null)
        // The app was closed; the same goes under the same name, then what came after it.
        network = { true }
        val again = usage()
        again.tell()
        assertEquals(3, sent.size)
        assertEquals(sent[0].b to sent[0].looks, sent[1].b to sent[1].looks)
        assertNotEquals(sent[1].b, sent[2].b)
        assertEquals(40, sent[1].looks.sumOf { it.s } + sent[2].looks.sumOf { it.s })
        assertEquals(1, sent.map { it.v }.distinct().size)
        again.tell()
        assertEquals(3, sent.size)
    }

    @Test fun aLongTimeWithoutANetworkIsKeptWithinBounds() = runBlocking {
        val usage = usage()
        repeat(3000) {
            usage.see(if (it % 2 == 0) "home" else "fees")
            pass(3)
        }
        usage.tell()
        assertEquals(Usage.MOST, sent.sumOf { it.looks.size })
        assertEquals(true, sent.all { it.looks.size <= Usage.AT_ONCE })
    }

    @Test fun screensHaveNamesInTheReport() {
        assertEquals(null, pageOf(Screen.Starting, listOf("learn"), listOf("learn")))
        assertEquals("sign-in", pageOf(Screen.Phone(), listOf("learn"), listOf("learn")))
        assertEquals("/teachers/subjects/2", pageOf(Screen.Teacher, listOf("learn"), listOf("learn", "teachers/subjects/2")))
    }
}
