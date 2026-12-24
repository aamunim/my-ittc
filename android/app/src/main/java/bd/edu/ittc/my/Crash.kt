package bd.edu.ittc.my

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

/** What the college is told of a crash: where in the app, on which version and phone. Never who, nor the error's own words, which may hold what was on the screen. */
@Serializable
data class Crash(val version: String, val android: String, val phone: String, val trace: String)

/** Writes a crash down as the app goes under; the next start of the app, or of its hourly work, tells the website. */
class CrashNote(private val file: File, private val version: String, private val android: String, private val phone: String) {
    /** Before the phone's own handler, which closes the app. */
    fun watch() {
        val before = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { write(error) }
            before?.uncaughtException(thread, error)
        }
    }

    fun write(error: Throwable) {
        file.writeText(Json.encodeToString(Crash.serializer(), Crash(version, android, phone.take(80), traceOf(error))))
    }

    /** [send] answers true when the website has it, or never will. */
    suspend fun tell(send: suspend (Crash) -> Boolean) {
        if (!file.exists()) return
        val crash = runCatching { Json.decodeFromString(Crash.serializer(), file.readText()) }.getOrNull()
        // One the phone could not finish writing.
        if (crash == null || runCatching { send(crash) }.getOrDefault(false)) file.delete()
    }
}

/** The kinds of the errors and their lines, without their messages. */
fun traceOf(error: Throwable): String {
    val lines = mutableListOf<String>()
    val seen = mutableListOf<Throwable>()
    var one: Throwable? = error
    while (one != null && one !in seen && seen.size < 5) {
        seen += one
        lines += (if (seen.size == 1) "" else "Caused by: ") + one.javaClass.name
        one.stackTrace.take(25).forEach { lines += "  at $it" }
        one = one.cause
    }
    return lines.joinToString("\n").take(6000)
}
