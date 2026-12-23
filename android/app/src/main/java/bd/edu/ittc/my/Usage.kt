package bd.edu.ittc.my

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.util.UUID

/** Some seconds of a page in front of somebody, until [at] by the phone's clock. [o]: opened then. [w]: whose, sealed by the website. */
@Serializable
data class Look(val p: String, val at: Long, val s: Int, val o: Boolean, val w: String? = null)

/** What the website is told in one go. [b] is new each time: one that is sent twice counts once. */
@Serializable
data class Sending(val v: String, val b: String, val now: Long, val tablet: Boolean, val looks: List<Look>)

/**
 * How long the app is used, for the report of the website's panel. Time runs only while a page is in
 * front. It is kept on the phone until the website has it, so use without a network is counted too.
 */
class Usage(
    private val file: File,
    private val tablet: Boolean,
    private val clock: () -> Long,
    /** Runs on evenly, whatever is done to the clock. */
    private val ticks: () -> Long,
    /** True when the website has it, or never will. */
    private val send: suspend (Sending) -> Boolean,
) {
    @Serializable
    private data class Kept(
        val v: String = newId(),
        val waiting: List<Look> = emptyList(),
        val going: String? = null,
        /** How many of the first of [waiting] went as [going]. */
        val gone: Int = 0,
        val owner: String? = null,
        val pass: String? = null,
    )

    private val json = Json { ignoreUnknownKeys = true }
    private val sending = Mutex()
    private var kept = runCatching { json.decodeFromString(Kept.serializer(), file.readText()) }.getOrNull() ?: Kept()
    private var page: String? = null
    private var owner: String? = null
    private var last: String? = null
    private var told: String? = null
    private var since = 0L

    /** [page] is in front now; null: nothing is. [owner] is who is signed in. */
    @Synchronized
    fun see(page: String?, owner: String? = null) {
        cut()
        this.page = page
        this.owner = owner
        since = ticks()
        if (page != null && page != last) {
            last = page
            add(Look(page, clock(), 0, true, pass()))
        }
        keep()
    }

    /** The website says whose sign-in answered it, sealed anew each time: one of them is enough. */
    @Synchronized
    fun mine(owner: String?, pass: String) {
        if (owner == null || owner == told) return
        told = owner
        kept = kept.copy(owner = owner, pass = pass)
    }

    /** Tells what waits. What does not go now goes the next time. */
    suspend fun tell() = sending.withLock {
        while (true) {
            val now = synchronized(this) {
                cut()
                if (kept.waiting.isEmpty()) return@withLock keep()
                if (kept.going == null) kept = kept.copy(going = newId(), gone = minOf(kept.waiting.size, AT_ONCE))
                keep()
                Sending(kept.v, kept.going!!, clock(), tablet, kept.waiting.take(kept.gone))
            }
            val done = try {
                send(now)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                false
            }
            if (!done) return@withLock
            synchronized(this) {
                kept = kept.copy(waiting = kept.waiting.drop(kept.gone), going = null, gone = 0)
                keep()
            }
        }
    }

    private fun pass() = kept.pass?.takeIf { owner != null && kept.owner == owner }

    /** Writes down the time since the last cut. */
    private fun cut() {
        val page = page ?: return
        val seconds = ((ticks() - since) / 1000).toInt()
        if (seconds <= 0) return
        since += seconds * 1000L
        // More than an hour without a cut: the phone was asleep.
        add(Look(page, clock(), minOf(seconds, HOUR), false, pass()))
    }

    private fun add(look: Look) {
        val before = kept.waiting.lastOrNull()?.takeIf { kept.waiting.size > kept.gone }
        val all = if (before != null && !look.o && before.p == look.p && before.w == look.w && before.s + look.s <= HOUR && look.at - look.s * 1000L - before.at in -5000L..60_000L) {
            kept.waiting.dropLast(1) + before.copy(at = look.at, s = before.s + look.s)
        } else {
            kept.waiting + look
        }
        // What is on its way stays; of the rest the oldest goes when it is too much.
        kept = kept.copy(waiting = if (all.size > MOST) all.take(kept.gone) + all.drop(kept.gone + all.size - MOST) else all)
    }

    private fun keep() {
        runCatching {
            file.parentFile?.mkdirs()
            val part = File(file.path + ".tmp")
            part.writeText(json.encodeToString(Kept.serializer(), kept))
            part.renameTo(file)
        }
    }

    companion object {
        const val HOUR = 3600
        const val AT_ONCE = 300
        const val MOST = 2000

        private fun newId() = UUID.randomUUID().toString().replace("-", "")
    }
}
