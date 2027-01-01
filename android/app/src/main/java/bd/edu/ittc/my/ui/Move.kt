package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Moving
import bd.edu.ittc.my.util.say
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

private val Dhaka = ZoneId.of("Asia/Dhaka")

private fun clockOf(minutes: Int): LocalTime = LocalTime.of(minutes.coerceIn(0, 1439) / 60, minutes.coerceIn(0, 1439) % 60)

/** A teacher moves one class of one day: the likely times for one press, or any day and hour. The new time and the button stay below. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MovePage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Moving.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    // What was chosen here; until then what the website has.
    var toDay by rememberSaveable { mutableStateOf<String?>(null) }
    var toAt by rememberSaveable { mutableStateOf<Int?>(null) }
    var untold by rememberSaveable { mutableStateOf<Boolean?>(null) }
    var because by rememberSaveable { mutableStateOf<String?>(null) }
    var picking by rememberSaveable { mutableStateOf(false) }
    var asking by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val (day, at, none, why) = Chosen(toDay ?: one.day, toAt ?: one.at, untold ?: one.none, because ?: one.why.orEmpty())
    val now by produceState(LocalDateTime.now(Dhaka)) {
        while (true) {
            delay(20_000)
            value = LocalDateTime.now(Dhaka)
        }
    }
    fun pick(d: String, t: Int) {
        toDay = d
        toAt = t
        untold = false
        problem = null
    }
    val wrong = if (none) null else one.wrong(day, at, now.toLocalDate().toString(), now.hour * 60 + now.minute)
    val clash = if (none || wrong != null) null else one.clash(day, at)
    val until = clockWords(clockOf(at + one.length))
    val words = when (wrong) {
        Moving.Wrong.OVER -> say("This time is over. Choose a later one.")
        Moving.Wrong.LATE -> say("The class has to end on the same day.")
        Moving.Wrong.TAKEN -> say("The same class is already held on that day. Choose another day.")
        Moving.Wrong.SAME -> say("This is its time in the routine.")
        null -> if (none) say("No new day yet") else say("{0}, {1} to {2}", one.days.firstOrNull { it.day == day }?.words ?: day, clockWords(clockOf(at)), until)
    }
    PageBody(path, leaf, s.lms, top = { Hero(say("Move this class")) }, foot = {
        Column(Modifier.weight(1f)) {
            Text(words, color = if (wrong == null) c.onSurface else toneInk("y"), fontWeight = FontWeight.ExtraBold, fontSize = 16.5.sp, lineHeight = 21.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            if (wrong == null) Text(one.told, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
            ErrorText(problem)
            Spacer(Modifier.height(8.dp))
            MainButton(if (clash != null) say("Move it anyway") else say("Move and tell them"), {
                problem = null
                val body = if (none) mapOf("none" to "1") else mapOf("to" to day, "at" to clockOf(at).toString()) + if (clash != null) mapOf("sure" to "1") else emptyMap()
                s.lms.send(one.send, JsonObject((body + ("why" to why.trim())).mapValues { JsonPrimitive(it.value) }), failed = { problem = it }) { if (it.notice == null) s.lms.leave(path) }
            }, enabled = leaf.fresh && wrong == null, busy = one.send in busy, icon = AppIcons.Check)
        }
    }) {
        Spacer(Modifier.height(16.dp))
        Text(one.title, color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 21.sp, lineHeight = 26.sp)
        Text(one.sub, color = c.onSurfaceVariant, fontSize = 15.sp, lineHeight = 20.sp)
        if (one.moved != null) Row(Modifier.fillMaxWidth().padding(top = 14.dp).clip(Soft).background(c.primary.copy(alpha = 0.12f)).padding(start = 16.dp, end = 6.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(one.moved, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
            LinkButton(say("Put it back"), { asking = true }, enabled = one.send !in busy)
        }
        Spacer(Modifier.height(16.dp))
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            one.quick.forEach { q -> PickRow(q.title, q.sub, !none && q.day == day && q.at == at) { pick(q.day, q.at) } }
            PickRow(say("Not decided yet"), say("Told later"), none) {
                untold = !none
                problem = null
            }
        }
        Heading(say("Or choose it yourself"))
        Days(one, if (none) null else day) { pick(it, at) }
        Spacer(Modifier.height(16.dp))
        Label(say("Starts at"))
        Opener(if (none) say("Choose") else say("{0} to {1}", clockWords(clockOf(at)), until), AppIcons.Clock, say("Starts at")) { picking = true }
        clash?.let { (says, free) ->
            Column(Modifier.fillMaxWidth().padding(top = 12.dp).clip(Soft).background(toneInk("y").copy(alpha = 0.14f)).padding(14.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
                Text(says, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp)
                if (free != null) Row(
                    Modifier.padding(top = 10.dp).clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft).selectable(false, role = Role.Button) { pick(day, free) }.heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) { Text(say("Take {0}, it is free", clockWords(clockOf(free))), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
            }
        }
        Spacer(Modifier.height(20.dp))
        Words(say("Why? You may leave it out"), why, { because = it }, most = 200, single = true)
        FlowRow(Modifier.padding(top = 10.dp).selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            one.reasons.forEach { r -> Chip(r, r == why) { because = if (r == why) "" else r } }
        }
        Spacer(Modifier.height(18.dp))
        Tip(say("The link stays the same. Only this one class is moved, the routine is not changed."))
    }
    if (picking) ClockDialog(clockOf(at), { picking = false }) {
        picking = false
        val t = LocalTime.parse(it)
        pick(day, t.hour * 60 + t.minute)
    }
    if (asking) PutBack({ asking = false }) {
        asking = false
        s.lms.send(one.send, method = "DELETE") { s.lms.leave(path) }
    }
}

private data class Chosen(val day: String, val at: Int, val none: Boolean, val why: String)

/** The days to choose from, one beside the other; the one chosen comes into sight. */
@Composable
private fun Days(one: Moving, day: String?, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val scroll = rememberScrollState()
    val density = LocalDensity.current
    LaunchedEffect(day) {
        val at = one.days.indexOfFirst { it.day == day }
        if (at > 0) scroll.animateScrollTo(with(density) { (72.dp * at - 90.dp).roundToPx() }.coerceAtLeast(0))
    }
    Row(Modifier.fillMaxWidth().horizontalScroll(scroll).selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        one.days.forEach { d ->
            val on = d.day == day
            val note = d.note ?: if (d.taken) say("has one") else ""
            val ink = if (on) c.onPrimary else c.onSurface
            Column(
                Modifier.widthIn(min = 64.dp).clip(Soft).background(if (on) c.primary else c.surface).border(1.dp, if (on) c.primary else c.outlineVariant, Soft).alpha(if (d.taken) 0.5f else 1f)
                    .selectable(on, enabled = !d.taken, role = Role.RadioButton) { onPick(d.day) }.semantics { contentDescription = listOf(d.words, note).filter { it.isNotEmpty() }.joinToString(", ") }.padding(horizontal = 8.dp, vertical = 9.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(d.name, color = ink, fontSize = 13.sp, maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
                Text(d.n, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp, modifier = Modifier.clearAndSetSemantics {})
                Text(note, color = ink.copy(alpha = 0.8f), fontSize = 11.5.sp, lineHeight = 15.sp, maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
            }
        }
    }
}
