package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import bd.edu.ittc.my.learn.Block
import bd.edu.ittc.my.learn.Blocks
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.util.say
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The pages of the classes on Google Meet, made of parts as the website gives them.

@Composable
internal fun BlocksPage(path: String, leaf: Leaf, s: Place) {
    val page = read(leaf.sheet, Blocks.serializer()) ?: return Unreadable(path, s.lms)
    // Come back to from Google or from Meet, something has changed.
    LifecycleResumeEffect(path) {
        s.lms.load(path)
        onPauseOrDispose {}
    }
    val owner = LocalLifecycleOwner.current
    page.again?.let { seconds ->
        LaunchedEffect(path, seconds) {
            owner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                while (true) {
                    delay(seconds.coerceAtLeast(20) * 1000L)
                    s.lms.load(path)
                }
            }
        }
    }
    PageBody(path, leaf, s.lms, top = { Hero(page.title, page.sub) }) {
        Spacer(Modifier.height(18.dp))
        page.blocks.forEachIndexed { i, one ->
            when (one.kind) {
                "say" -> Told(one, path, s)
                "sum" -> Summed(one)
                "counts" -> Counts(one)
                "rows" -> {
                    Heading(one.title)
                    Rows(one)
                }
                "press" -> Press(one, path, s, first = page.blocks.getOrNull(i - 1)?.kind != "press")
            }
        }
    }
}

/** Words that ask for something, with the button that does it. */
@Composable
internal fun Told(one: Block, page: String, s: Place) {
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background((if (one.tone.isEmpty()) c.primary else toneInk(one.tone)).copy(alpha = 0.12f)).padding(16.dp)) {
        Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 21.sp)
        one.text?.takeIf { it.isNotEmpty() }?.let { Text(it, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 3.dp)) }
        val form = one.to
        if (one.choices.isNotEmpty() && form != null) Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            one.choices.forEach { pick ->
                PickRow(pick.title, pick.sub, false, enabled = form !in busy) { s.lms.send(form, JsonObject(mapOf("pick" to JsonPrimitive(pick.pick)))) { done -> if (done.to == null || done.to == page) s.lms.load(page) else s.lms.follow(done.to, page) } }
            }
        } else one.press?.let { name ->
            Spacer(Modifier.height(12.dp))
            MainButton(name, { one.send?.let { sent(it, page, s) } ?: one.to?.let(s.lms::go) }, busy = one.send in busy)
        }
    }
}

/** Something to choose with one press: what it is, and a little more beside it or, when there is no room, below. */
@Composable
internal fun PickRow(title: String, sub: String, on: Boolean, enabled: Boolean = true, onPick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    FlowRow(
        Modifier.fillMaxWidth().heightIn(min = 54.dp).clip(Soft).background(if (on) c.primaryContainer else c.surface).border(if (on) 2.dp else 1.dp, if (on) c.primary else c.outlineVariant, Soft)
            .selectable(on, enabled = enabled, role = Role.Button, onClick = onPick).padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.Center, itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, color = if (on) c.onPrimaryContainer else c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp, modifier = Modifier.padding(end = 12.dp))
        Text(sub, color = if (on) c.onPrimaryContainer else c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
    }
}

private fun sent(form: String, page: String, s: Place) = s.lms.send(form) { done ->
    when {
        done.open != null -> s.vm.openLink(done.open)
        done.notice != null || done.to == null || done.to == page -> s.lms.load(page)
        else -> s.lms.follow(done.to, page)
    }
}

/** How much of a class someone was in, and when. */
@Composable
private fun Summed(one: Block) = Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Ink).padding(18.dp).semantics(mergeDescendants = true) {}) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(one.title, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, lineHeight = 28.sp, modifier = Modifier.weight(1f))
        one.tag?.let { Text(it, color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(if (one.tone == "g") Color(0xFF9BE0BB) else if (one.tone == "r") Color(0xFFFFB4AB) else Yellow).padding(horizontal = 9.dp, vertical = 5.dp)) }
    }
    BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 14.dp).height(14.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.18f))) {
        one.parts.filter { it.size == 2 }.forEach { (at, long) ->
            Box(Modifier.offset(x = maxWidth * (at / 100).toFloat()).width((maxWidth * (long / 100).toFloat()).coerceAtLeast(2.dp)).fillMaxHeight().background(Color(0xFF7FD6A8)))
        }
    }
    Row(Modifier.fillMaxWidth().padding(top = 5.dp, bottom = 10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(one.from, color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
        Text(one.till, color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
    }
    one.text?.let { Text(it, color = Color.White, fontSize = 14.sp, lineHeight = 19.sp) }
}

@Composable
private fun Counts(one: Block) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    val c = MaterialTheme.colorScheme
    one.items.forEach {
        Column(Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(c.surface).padding(horizontal = 6.dp, vertical = 12.dp).semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
            Text(it.n, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, lineHeight = 30.sp)
            Text(it.name, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun Rows(one: Block) = Card(padding = 0) {
    val c = MaterialTheme.colorScheme
    one.rows.forEachIndexed { i, row ->
        if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(row.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                if (row.sub.isNotEmpty()) Text(row.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
            }
            row.tag?.let { Tag(it, row.tone) }
        }
    }
}

@Composable
private fun Press(one: Block, page: String, s: Place, first: Boolean) {
    val name = one.text.orEmpty()
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var asking by rememberSaveable(name) { mutableStateOf(false) }
    val press = { if (one.open != null) s.vm.openLink(one.open) else asking = true }
    Spacer(Modifier.height(if (first) 22.dp else 10.dp))
    if (one.quiet) QuietButton(name, press, enabled = one.send !in busy) else MainButton(name, press, busy = one.send in busy, icon = AppIcons.Check)
    if (asking && one.send != null) AlertDialog(
        onDismissRequest = { asking = false },
        text = { Text(one.sure.orEmpty(), fontSize = 16.sp) },
        confirmButton = {
            LinkButton(name, {
                asking = false
                sent(one.send, page, s)
            })
        },
        dismissButton = { LinkButton(say("Cancel"), { asking = false }, muted = true) },
    )
}
