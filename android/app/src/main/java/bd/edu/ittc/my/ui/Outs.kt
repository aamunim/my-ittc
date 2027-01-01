package bd.edu.ittc.my.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_MINE
import bd.edu.ittc.my.head.ASK_SETTINGS
import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadMine
import bd.edu.ittc.my.head.HeadOutMonth
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadSettings
import bd.edu.ittc.my.head.OutRules
import bd.edu.ittc.my.head.Outing
import bd.edu.ittc.my.head.askOutMonth
import bd.edu.ittc.my.head.clockAfter
import bd.edu.ittc.my.head.later
import bd.edu.ittc.my.head.minutesBetween
import bd.edu.ittc.my.head.outsFile
import bd.edu.ittc.my.head.outsPdf
import bd.edu.ittc.my.head.outsSheet
import bd.edu.ittc.my.head.whyOf
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.monthName
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.span
import java.io.File
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Going out in office hours: why, until when, and why it took longer. The times are the device's.

private const val OTHER = "Other"
private const val NOTE = 60_000
private fun lateReasons() = listOf("Traffic", "Work took longer", "Had to wait", OTHER)

private fun json(vararg pairs: Pair<String, Any?>) = JsonObject(
    pairs.associate { (k, v) ->
        k to when (v) {
            null -> JsonNull
            is Boolean -> JsonPrimitive(v)
            is Number -> JsonPrimitive(v)
            else -> JsonPrimitive(v.toString())
        }
    },
)

/** The office's clock, going on from [now], which came with [answer]. */
@Composable
private fun ticking(answer: Any, now: String): String {
    val since = remember(answer) { SystemClock.elapsedRealtime() }
    var at by remember(answer) { mutableStateOf(now) }
    LaunchedEffect(answer) {
        while (true) {
            at = clockAfter(now, ((SystemClock.elapsedRealtime() - since) / 60_000).toInt())
            delay(10_000)
        }
    }
    return at
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Chips(label: String, all: List<Pair<String, String>>, on: String, onPick: (String) -> Unit) = Column {
    Text(label, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(bottom = 9.dp))
    FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { all.forEach { (key, name) -> Chip(name, key == on) { onPick(key) } } }
}

/** A few words, typed or spoken. */
@Composable
private fun Note(desk: HeadDesk, value: String, onChange: (String) -> Unit, onProblem: (String?) -> Unit) {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    val recorder = rememberRecorder(NOTE) { file: File ->
        val sound = runCatching { file.readBytes() }.getOrNull()
        file.delete()
        if (sound != null) desk.dictate(sound, onProblem) {
            if (it.isBlank()) onProblem(say("Nothing was heard. Speak again, a little closer to the phone.")) else onChange(listOf(value.trim(), it.trim()).filter { t -> t.isNotEmpty() }.joinToString(" ").take(200))
        }
    }
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.weight(1f)) { Words(say("A little more, if you like"), value, onChange, lines = 1, most = 200) }
        val label = if (recorder.on) say("Finished speaking") else say("Speak")
        Box(
            Modifier.size(54.dp).clip(RoundedCornerShape(14.dp)).background(if (recorder.on) Red else c.primaryContainer).clickable(enabled = !busy, role = Role.Button) {
                onProblem(null)
                if (recorder.on) recorder.stop() else recorder.start()
            }.semantics { contentDescription = label },
            contentAlignment = Alignment.Center,
        ) { if (recorder.on) Box(Modifier.size(18.dp).clip(RoundedCornerShape(5.dp)).background(Color.White)) else Icon(AppIcons.Mic, contentDescription = null, Modifier.size(23.dp), tint = c.onPrimaryContainer) }
    }
    if (recorder.on) Text(say("Speak now, I am listening.") + " " + clock(recorder.long), color = c.error, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    ErrorText(recorder.problem)
}

// One's own.

@Composable
internal fun MyOutings(desk: HeadDesk, mine: HeadMine) = MyOutings(desk, mine, mine.now, mine.outRules, mine.outings, !desk.mine) { desk.load(ASK_MINE) }

/**
 * What is asked of who went out, whoever is out now, and ([listed]) the day's goings out. All of it came with [answer],
 * at [clock]. [self]: the principal, who asks nobody.
 */
@Composable
internal fun MyOutings(desk: HeadDesk, answer: Any, clock: String?, rules: OutRules?, outings: List<Outing>, self: Boolean, listed: Boolean = true, again: () -> Unit) {
    if (rules == null || clock == null) return
    val now = ticking(answer, clock)
    var changing by rememberSaveable { mutableStateOf("") }
    // The last one first: that is where they are now.
    val open = outings.lastOrNull { it.needs != null } ?: outings.lastOrNull { it.out == changing && it.reason != null }
    val waits = outings.lastOrNull()?.takeIf { it != open && it.back == null && !it.gone && it.reason != null && it.denied != "asked" }
    if (open != null) {
        Spacer(Modifier.height(14.dp))
        // Of its own for each: what was written for one is not taken for the next.
        key(open.out, open.needs) {
            if (open.needs == "late") LateCard(desk, open, again) else WhyCard(desk, open, rules, now, self) {
                changing = ""
                again()
            }
        }
    }
    if (waits != null) {
        Spacer(Modifier.height(14.dp))
        WaitCard(desk, waits, rules, now, self, { changing = waits.out }, again)
    }
    val told = outings.filter { it != open && it != waits }
    if (listed && told.isNotEmpty()) {
        Heading(say("Out today"))
        OutingRows(told)
    }
}

@Composable
private fun WhyCard(desk: HeadDesk, one: Outing, rules: OutRules, now: String, self: Boolean, onDone: () -> Unit) = Card {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    // Until when is asked only the first time, of who is still out.
    val asksUntil = one.reason == null && one.back == null && !one.gone
    val reasons = (rules.reasons + listOfNotNull(one.reason) + OTHER).distinct()
    var reason by rememberSaveable { mutableStateOf(one.reason.orEmpty()) }
    var note by rememberSaveable { mutableStateOf(one.note) }
    var span by rememberSaveable { mutableStateOf("") }
    var set by rememberSaveable { mutableStateOf("") }
    var asking by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(13.dp)).background(OutFill.ground.copy(alpha = 0.2f)), contentAlignment = Alignment.Center) { Icon(AppIcons.GoOut, contentDescription = null, Modifier.size(23.dp), tint = outInk()) }
            Column(Modifier.weight(1f)) {
                Text(if (one.gone) say("You left at {0}", clock(one.out)) else say("You went out at {0}", clock(one.out)), fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 23.sp)
                Text(one.back?.let { say("Back at {0}", clock(it)) } ?: say("From the device at the door"), color = c.onSurfaceVariant, fontSize = 13.5.sp)
            }
        }
        Chips(say("Why?"), reasons.map { it to say(it) }, reason) { reason = it }
        Note(desk, note, { note = it }) { problem = it }
        val lengths = listOf(15, 30, 60, 120).mapNotNull { m -> later(one.out, m)?.takeIf { it > now }?.let { m to it } }
        val until = when (span) {
            "set" -> set
            "", "home" -> ""
            else -> later(one.out, span.toInt()).orEmpty()
        }
        if (asksUntil) {
            Chips(
                say("For how long?"),
                lengths.map { (m, _) -> "$m" to lengthName(m) } + listOf("set" to say("Set a time"), "home" to say("Not back today")), span,
            ) { if (it == "set") asking = "clock" else span = it }
            if (until.isNotEmpty()) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(c.primaryContainer).padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {}) {
                Text(say("Back by {0}", clock(until)), color = c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            }
        }
        ErrorText(problem)
        SoftButton(if (busy) say("Saving…") else say("Save"), Modifier.fillMaxWidth(), strong = true, enabled = !busy) {
            problem = when {
                reason.isEmpty() -> say("Choose why.")
                reason == OTHER && note.isBlank() -> say("Write why.")
                asksUntil && span.isEmpty() -> say("Say when you will be back.")
                asksUntil && span != "home" && until <= now -> say("Choose a time that is still to come.")
                else -> null
            }
            if (problem == null) desk.send(
                "my-out",
                if (asksUntil) json("out" to one.out, "reason" to reason, "note" to note, "until" to until.ifEmpty { null }, "not_back" to (span == "home"))
                else json("out" to one.out, "reason" to reason, "note" to note, "until" to one.until, "not_back" to (one.notBack || one.gone)),
                { problem = it }, onDone,
            )
        }
        if (one.reason == null && one.denied == null) LinkButton(say("I did not go out"), { asking = "not" }, Modifier.align(Alignment.CenterHorizontally), enabled = !busy, muted = true)
        else if (one.denied == "no") Text(say("The principal's answer: you did go out."), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
        else if (one.reason != null) LinkButton(say("Cancel"), onDone, Modifier.align(Alignment.CenterHorizontally), enabled = !busy, muted = true)
    }
    when (asking) {
        "clock" -> ClockDialog(LocalTime.parse(set.ifEmpty { later(now, 45) ?: "23:59" }), { asking = "" }) {
            set = it
            span = "set"
            asking = ""
        }
        "not" -> WhyDialog(say("I did not go out"), if (self) say("What happened") else say("What happened (if you like)"), if (self) say("Save") else say("Tell the principal"), { asking = "" }, needed = self) { desk.send("my-not-out", json("out" to one.out, "why" to it), { wrong -> problem = wrong }, onDone) }
    }
}

private fun lengthName(minutes: Int) = if (minutes < 60) say("{0} min", minutes) else if (minutes == 60) say("1 hour") else say("{0} hours", minutes / 60)

@Composable
private fun WaitCard(desk: HeadDesk, one: Outing, rules: OutRules, now: String, self: Boolean, onChange: () -> Unit, onDone: () -> Unit) = Card {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    var asking by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val until = one.until
    Text(say("You are out: {0}", whyOf(one.reason, "")), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp)
    Text(listOf(say("Since {0}", clock(one.out)), one.note).filter { it.isNotEmpty() }.joinToString(". "), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
    fun more(to: String?) {
        asking = ""
        problem = null
        desk.send("my-out", json("out" to one.out, "reason" to one.reason, "note" to one.note, "until" to to, "not_back" to (to == null)), { problem = it }, onDone)
    }
    if (until == null) Text(say("Not back today"), fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.padding(top = 12.dp))
    else {
        val left = minutesBetween(now, until)
        val over = -left > rules.grace
        Text(if (left >= 0) say("{0} left", span(left)) else say("{0} over", span(-left)), color = if (left < 0) lateInk() else c.primary, fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, lineHeight = 36.sp, modifier = Modifier.padding(top = 14.dp))
        Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(12.dp).clip(CircleShape).background(c.surfaceVariant).clearAndSetSemantics {}) {
            val whole = minutesBetween(one.out, until).coerceAtLeast(1)
            Box(Modifier.fillMaxWidth((minutesBetween(one.out, now).toFloat() / whole).coerceIn(0.02f, 1f)).fillMaxHeight().clip(CircleShape).background(if (left < 0) LateFill.ground else c.primary))
        }
        Text(say("You said you would be back by {0}", clock(until)), fontSize = 14.5.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 9.dp))
        Text(if (over) say("The time you gave is over. When you are back, write why it took longer.") else say("Need longer? Say so before the time is over, and you will not be late."), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 3.dp))
        ErrorText(problem)
        Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SoftButton(say("Change"), Modifier.weight(1f), enabled = !busy, onClick = onChange)
            if (!over) SoftButton(say("More time"), Modifier.weight(1.3f), strong = true, enabled = !busy) { asking = "more" }
        }
        when (asking) {
            "more" -> ListOf(
                say("More time"),
                listOf(15, 30, 60, 120).mapNotNull { m -> later(until, m)?.takeIf { it > now }?.let { listOf(it, say("{0} more, back by {1}", lengthName(m), clock(it))) } } + listOf(listOf("set", say("Set a time")), listOf("home", say("Not back today"))),
                null, { asking = "" },
            ) { if (it == "set") asking = "clock" else more(it.takeIf { to -> to != "home" }) }
            "clock" -> ClockDialog(LocalTime.parse(later(until, 30) ?: "23:59"), { asking = "" }) { more(it) }
        }
    }
    if (until == null) {
        ErrorText(problem)
        SoftButton(say("Change"), Modifier.padding(top = 12.dp).fillMaxWidth(), enabled = !busy, onClick = onChange)
    }
    if (!self) Text(say("The principal can see why you are out."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 12.dp))
}

@Composable
private fun LateCard(desk: HeadDesk, one: Outing, onDone: () -> Unit) = Card {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    var reason by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column {
            Text(say("You are {0} late", span(one.lateMin ?: 0)), color = lateInk(), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp)
            Text(say("Back at {0}, you said {1}", clock(one.back), clock(one.until)), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
        }
        Chips(say("Why did it take longer?"), lateReasons().map { it to say(it) }, reason) { reason = it }
        Note(desk, note, { note = it }) { problem = it }
        ErrorText(problem)
        SoftButton(if (busy) say("Saving…") else say("Save"), Modifier.fillMaxWidth(), strong = true, enabled = !busy) {
            problem = if (reason.isEmpty()) say("Choose why.") else if (reason == OTHER && note.isBlank()) say("Write why.") else null
            if (problem == null) desk.send("my-out-late", json("out" to one.out, "reason" to reason, "note" to note), { problem = it }, onDone)
        }
    }
}

/** The goings out of a day, each with what was said of it. */
@Composable
internal fun OutingRows(all: List<Outing>) = Card(padding = 0) {
    all.forEachIndexed { i, one ->
        if (i > 0) Rule()
        OutingRow(whyOf(one.reason, one.note).ifEmpty { if (one.denied == "asked") say("You said you did not go out").takeIf { one.name.isEmpty() } ?: say("They say they did not go out") else say("No reason") }, one)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OutingRow(title: String, one: Outing) = Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(3.dp)) {
    val c = MaterialTheme.colorScheme
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(4.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Text(title, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
        OutTag(one)
    }
    val until = one.until?.takeIf { one.back == null || one.lateMin != null }?.let { if (one.back == null) say("back by {0}", clock(it)) else say("said {0}", clock(it)) }
    Text(listOfNotNull(one.back?.let { say("{0} to {1}", clock(one.out), clock(it)) } ?: if (one.gone) say("Left {0}", clock(one.out)) else say("Out {0}", clock(one.out)), until, one.more.takeIf { it > 0 }?.let { say("more time: {0}", it) }).joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
    val late = whyOf(one.lateReason, one.lateNote)
    if (late.isNotEmpty()) Text(say("Took longer: {0}", late), fontSize = 13.5.sp, lineHeight = 18.sp)
}

/** How it stands: late, not told, how long is left. */
@Composable
private fun OutTag(one: Outing) {
    val c = MaterialTheme.colorScheme
    val late = one.lateMin
    when {
        one.denied == "asked" -> Tag(say("Waiting"), toneInk("y"))
        late != null -> Tag(say("{0} late", span(late)), c.error)
        one.reason == null -> Tag(say("Not told"), toneInk("y"))
        one.back != null -> Tag(span(one.min), c.onSurfaceVariant)
        one.gone || one.notBack -> Tag(say("Not back today"), c.onSurfaceVariant)
        one.until != null -> (minutesBetween(one.out, one.until) - one.min).let { if (it >= 0) Tag(say("{0} left", span(it)), toneInk("g")) else Tag(say("{0} over", span(-it)), toneInk("y")) }
    }
}

// The principal's.

/** Who is out now, with why, and who came back later than they said. */
@Composable
internal fun OutNow(day: HeadDay, onOpen: (HeadDay.Row) -> Unit) {
    val c = MaterialTheme.colorScheme
    // The latest ones first, then those who have not told.
    val out = day.out.map { it to day.outOf(it.id) }.sortedWith(compareBy({ (_, o) -> if (o?.lateMin != null) 0 else if (o?.reason == null) 1 else 2 }, { (one, _) -> one.outSince }))
    if (out.isNotEmpty()) {
        Heading(say("Out now"))
        Card(padding = 0) {
            out.forEachIndexed { i, (one, said) ->
                if (i > 0) Rule()
                val since = one.outSince
                val far = if (since == null || day.now == null) null else say("{0} so far", span(minutesBetween(since, day.now).coerceAtLeast(0)))
                PersonOut(one, said, listOfNotNull(say("Out {0}", clock(since)), said?.until?.let { say("back by {0}", clock(it)) } ?: far, said?.more?.takeIf { it > 0 }?.let { say("more time: {0}", it) }).joinToString(", ")) { onOpen(one) }
            }
        }
    }
    val late = day.outings.filter { it.back != null && it.lateMin != null }
    if (late.isNotEmpty()) {
        Heading(say("Came back late"))
        Card(padding = 0) {
            late.forEachIndexed { i, said ->
                val one = day.people.firstOrNull { it.id == said.person } ?: return@forEachIndexed
                if (i > 0) Rule()
                PersonOut(one, said, say("{0} to {1}", clock(said.out), clock(said.back)) + ", " + say("said {0}", clock(said.until)), whyOf(said.lateReason, said.lateNote).ifEmpty { say("No reason yet") }) { onOpen(one) }
            }
        }
    }
    if (out.isEmpty() && late.isEmpty()) return
    Text(say("The times are the device's."), color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PersonOut(one: HeadDay.Row, said: Outing?, times: String, why: String? = null, onOpen: () -> Unit) = Row(
    Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).heightIn(min = 66.dp).padding(horizontal = 14.dp, vertical = 11.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
) {
    val c = MaterialTheme.colorScheme
    Face(one)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(4.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
            if (said != null) OutTag(said)
        }
        if (said != null) {
            val reason = whyOf(said.reason, said.note).ifEmpty { if (said.denied == "asked") say("They say they did not go out") else say("No reason yet") }
            Text(if (why == null) reason else "$reason. $why", color = if (said.reason == null) c.onSurfaceVariant else c.onSurface, fontSize = 14.sp, lineHeight = 19.sp)
        }
        Text(times, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
    }
}

/** Somebody says they did not go out: the principal agrees, or not. */
@Composable
internal fun Denied(desk: HeadDesk, one: Outing, onDone: () -> Unit) = Card {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    var problem by remember { mutableStateOf<String?>(null) }
    fun answer(ok: Boolean) {
        problem = null
        desk.send("answer-out", json("id" to one.id, "ok" to ok), {
            problem = it
            onDone()
        }, onDone)
    }
    Text(say("{0} did not go out, they say", one.name), fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
    Text(say("The device: out at {0}", clock(one.out)) + (one.back?.let { ", " + say("back at {0}", clock(it)) } ?: ""), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
    if (one.deniedWhy.isNotEmpty()) Text(one.deniedWhy, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 4.dp))
    ErrorText(problem)
    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        SoftButton(say("They went out"), Modifier.weight(1f), enabled = !busy) { answer(false) }
        SoftButton(say("Agree"), Modifier.weight(1.2f), strong = true, enabled = !busy) { answer(true) }
    }
    Text(say("If you agree, this time is left out of the day. The device's own record stays."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 9.dp))
}

/** A month of goings out: by reason and by person. */
@Composable
internal fun OutsPage(desk: HeadDesk, page: HeadPage.Outs, snack: SnackbarHostState) {
    val ask = askOutMonth(page.month)
    val got = answer(desk, ask)
    val all = got.data as? HeadOutMonth
    val c = MaterialTheme.colorScheme
    val brand = LocalBrand.current
    val files = rememberFileSaver(snack)
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Going out"), monthName(page.month), onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (all == null) return@HeadBody
            Part {
                val first = LocalDate.parse(page.month)
                fun turn(to: LocalDate) = desk.swap(HeadPage.Outs(to.toString()))
                Turner(monthName(page.month), say("The month before"), say("The next month"), { turn(first.minusMonths(1)) }, if (first.plusMonths(1).toString() <= all.today) ({ turn(first.plusMonths(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                if (all.outings.isEmpty()) return@Part Nothing(say("Nobody went out in office hours in this month."), AppIcons.GoOut)
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Ink).padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(if (all.outings.size == 1) say("Once out") else say("{0} times out", all.outings.size), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 25.sp, lineHeight = 30.sp)
                    Text(say("{0} in all. Late back: {1}. No reason: {2}.", span(all.people.sumOf { it.min }), all.people.sumOf { it.late }, all.people.sumOf { it.none }), color = Color(0xFFC9DDED), fontSize = 15.sp, lineHeight = 21.sp)
                }
                Heading(say("Why"))
                Card {
                    val most = all.reasons.maxOf { it.times }
                    Column(verticalArrangement = Arrangement.spacedBy(13.dp)) {
                        all.reasons.forEach { one ->
                            Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Row {
                                    Text(one.reason?.let { say(it) } ?: say("No reason"), fontWeight = FontWeight.SemiBold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                                    Text(if (one.times == 1) say("once, {0}", span(one.min)) else say("{0} times, {1}", one.times, span(one.min)), color = c.onSurfaceVariant, fontSize = 14.sp)
                                }
                                Box(Modifier.fillMaxWidth().height(9.dp).clip(CircleShape).background(c.surfaceVariant)) { Box(Modifier.fillMaxWidth(one.times.toFloat() / most).fillMaxHeight().clip(CircleShape).background(if (one.reason == null) LateFill.ground else c.primary)) }
                            }
                        }
                    }
                }
                Heading(say("People"))
                Card(padding = 0) {
                    @Composable
                    fun Line(cells: List<String>, head: Boolean, late: Boolean = false, modifier: Modifier = Modifier) = Row(modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
                        cells.forEachIndexed { i, text ->
                            Text(
                                text, color = if (head) c.onSurfaceVariant else if (i == 3 && late) lateInk() else c.onSurface, fontWeight = if (head || i == 0 || i == 3 && late) FontWeight.SemiBold else FontWeight.Normal,
                                fontSize = if (head) 12.5.sp else 15.sp, lineHeight = 19.sp, textAlign = if (i == 0) TextAlign.Start else TextAlign.End, maxLines = 2, overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(listOf(2.4f, 0.8f, 1.7f, 0.9f)[i]),
                            )
                        }
                    }
                    Line(listOf(say("Name"), say("Out"), say("Time"), say("Late")), true)
                    all.people.forEach { one ->
                        Rule()
                        Line(listOf(one.name, digits("${one.times}"), span(one.min), digits("${one.late}")), false, one.late > 0, Modifier.clickable(role = Role.Button) { desk.go(HeadPage.One(one.id, one.name, page.month)) })
                    }
                }
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SoftButton(if (files.saving == "pdf") say("Saving…") else say("Save as PDF"), Modifier.weight(1f), strong = true, enabled = files.saving == null) {
                        files.save(SaveJob("pdf", outsFile(all, "pdf"), "application/pdf", "report") { outsPdf(all, brand.name ?: "MY ITTC", brand.logoBytes) })
                    }
                    SoftButton(if (files.saving == "xlsx") say("Saving…") else say("Save as Excel"), Modifier.weight(1f), enabled = files.saving == null) {
                        files.save(SaveJob("xlsx", outsFile(all, "xlsx"), SHEET, "report") { outsSheet(all) })
                    }
                }
                Text(say("Goings out of working days, counted until the office ends. Both files have every one of them."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }
}

/** What is asked of who goes out, and the reasons to pick from. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OutRulesPage(desk: HeadDesk) {
    val got = answer(desk, ASK_SETTINGS)
    val rules = (got.data as? HeadSettings)?.outRules
    val busy by desk.busy.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    var problem by remember { mutableStateOf<String?>(null) }
    var fresh by rememberSaveable { mutableStateOf("") }
    var picking by rememberSaveable { mutableStateOf(false) }
    val again = { desk.load(ASK_SETTINGS) }
    fun save(to: OutRules, done: () -> Unit = {}) {
        problem = null
        desk.send("save-outs", JsonObject(json("ask" to to.ask, "late_ask" to to.lateAsk, "grace" to to.grace, "tell" to to.tell) + ("reasons" to JsonArray(to.reasons.map { JsonPrimitive(it) }))), { problem = it }) {
            done()
            again()
        }
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Rules for going out"), onBack = desk::back)
        HeadBody(got, again, form = true) {
            if (rules == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                Card(Modifier.alpha(if (busy) 0.6f else 1f), padding = 0) {
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Ask why"), say("Who goes out writes why, and for how long"), rules.ask) { save(rules.copy(ask = it)) } }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Ask again when late"), say("Who comes back late writes why"), rules.lateAsk) { save(rules.copy(lateAsk = it)) } }
                    Rule()
                    SettingRow(say("Allowed late"), say("{0} minutes", rules.grace)) { picking = true }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Tell me who is late back"), say("By a notification on this phone"), rules.tell) { save(rules.copy(tell = it)) } }
                }
                ErrorText(problem)
                Heading(say("Reasons to pick from"))
                Card {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        rules.reasons.forEach { one ->
                            Row(Modifier.clip(CircleShape).background(c.primaryContainer).padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(say(one), color = c.onPrimaryContainer, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp, modifier = Modifier.padding(vertical = 12.dp))
                                // One has to stay.
                                Box(Modifier.size(40.dp).alpha(if (rules.reasons.size > 1) 1f else 0.3f).clip(CircleShape).clickable(enabled = !busy && rules.reasons.size > 1, role = Role.Button) { save(rules.copy(reasons = rules.reasons - one)) }.semantics { contentDescription = say("Remove {0}", say(one)) }, contentAlignment = Alignment.Center) { Icon(AppIcons.Cross, contentDescription = null, Modifier.size(15.dp), tint = c.onPrimaryContainer) }
                            }
                        }
                    }
                    if (rules.reasons.size < 12) {
                        Spacer(Modifier.height(16.dp))
                        Words(say("Add one"), fresh, { fresh = it }, most = 60, single = true)
                        SoftButton(say("Add"), Modifier.padding(top = 10.dp).fillMaxWidth(), enabled = !busy && fresh.isNotBlank()) { save(rules.copy(reasons = (rules.reasons + fresh.trim()).distinct())) { fresh = "" } }
                    }
                }
                Text(say("\"Other\" is always there, with a few words of their own."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 9.dp))
                if (picking) ListOf(say("Allowed late"), (listOf(0, 5, 10, 15, 20, 30) + rules.grace).distinct().sorted().map { listOf("$it", say("{0} minutes", it)) }, "${rules.grace}", { picking = false }) {
                    picking = false
                    save(rules.copy(grace = it.toInt()))
                }
            }
        }
    }
}
