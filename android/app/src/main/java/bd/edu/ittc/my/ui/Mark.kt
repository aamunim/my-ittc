package bd.edu.ittc.my.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Given
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.LearnJson
import bd.edu.ittc.my.learn.Pin
import bd.edu.ittc.my.learn.Script
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.say
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Marking: an assignment with its papers, and one paper with the marks on its pages.

@Composable
internal fun TaskPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Given.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = {
        Hero(one.title, one.sub, subjectColour(one.colour), s.back, action = { RoundIcon(AppIcons.Pen, say("Change")) { s.lms.go("learn/work/edit/${one.id}") } }) {
            if (one.hidden) Text(say("Hidden from the trainees"), color = Yellow, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp))
        }
    }) {
        one.ready?.let { ready ->
            val form = "learn/work/${one.id}/publish"
            Row(Modifier.padding(top = 18.dp).fillMaxWidth().clip(Soft).background(toneInk("g").copy(alpha = 0.12f)).padding(start = 16.dp, end = 10.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(ready, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, modifier = Modifier.weight(1f))
                FootButton(say("Publish"), true, form in busy) { s.lms.send(form) { s.lms.load(path) } }
            }
        }
        Heading(digits(say("Papers") + " (${one.papers.size})"))
        if (one.papers.isEmpty()) Nothing(say("No papers yet."), AppIcons.Pen) else Lines(one.papers, null, s.lms::go)
        if (one.missing.isNotEmpty()) Missing(say("Not submitted yet"), one.missing, s)
        Heading(say("What to do"))
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!one.body.isNullOrBlank()) Card { Prose(one.body, s.vm::openLink) }
            one.file?.let {
                Shown(it, one.title, s.lms)
                Download(it, one.title, s.lms, busy)
            }
            if (one.rubric.isNotEmpty()) {
                Card {
                    Text(say("How it is marked, out of {0}", one.points), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Points(one.rubric, null)
                }
            }
        }
    }
}

private fun pinsOf(text: String): List<Pin> = runCatching { LearnJson.decodeFromString(ListSerializer(Pin.serializer()), text) }.getOrDefault(emptyList())

/** As the website reads them: every part of every mark. */
internal fun pinsText(pins: List<Pin>): String = JsonArray(
    pins.map { JsonObject(mapOf("f" to JsonPrimitive(it.f), "p" to JsonPrimitive(it.p), "x" to JsonPrimitive(it.x), "y" to JsonPrimitive(it.y), "k" to JsonPrimitive(it.k), "t" to JsonPrimitive(it.t))) },
).toString()

/** The sum as the trainee gets it: halves, less [cut] per cent. */
internal fun sumOf(marks: List<Double?>, cut: Double): Double = Math.round(marks.sumOf { it ?: 0.0 } * (100 - cut) / 100 * 2) / 2.0

@Composable
internal fun ScriptPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Script.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val typed = typed(s.lms, path)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val back = one.state == "back"
    val pins = remember(typed["pins"], one) { typed["pins"]?.let(::pinsOf) ?: one.pins }
    val words = one.rubric.mapIndexed { i, row -> typed["mark$i"] ?: row.got?.let { latinDigits(plain(it)) }.orEmpty() }
    val marks = words.map { latinDigits(it).trim().toDoubleOrNull() }
    val comment = typed["comment"] ?: one.comment.orEmpty()
    val voice = File(typed["voice"].orEmpty()).takeIf { !typed["voice"].isNullOrEmpty() && it.isFile }
    val silent = typed["silent"] == "1"
    var problem by remember { mutableStateOf<String?>(null) }
    var returning by rememberSaveable { mutableStateOf(false) }

    fun send(what: String) {
        problem = null
        val fields = buildMap {
            put("sent", JsonPrimitive(one.sent))
            put("marks", JsonArray(words.map { JsonPrimitive(latinDigits(it).trim()) }))
            put("pins", JsonPrimitive(pinsText(pins)))
            put("comment", JsonPrimitive(comment.trim()))
            put("do", JsonPrimitive(what))
            if (silent && voice == null) put("no_voice", JsonPrimitive(1))
        }
        s.lms.send(path, JsonObject(fields), files = listOfNotNull(voice?.let { "voice" to it }), failed = { problem = it }) { done ->
            // With a notice the trainee has sent new pages meanwhile: they are looked at first.
            if (done.notice != null) return@send s.lms.load(path)
            voice?.delete()
            typed.clear()
            s.lms.follow(done.to, path)
        }
    }
    PageBody(path, leaf, s.lms, top = {
        Hero(one.title, one.task.name, subjectColour(one.colour), s.back) {
            Text(listOfNotNull(one.sub.ifEmpty { null }, one.left).joinToString("\n"), color = Color.White.copy(alpha = 0.85f), fontSize = 13.5.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 4.dp))
        }
    }, foot = if (back) null else ({
        Row(verticalAlignment = Alignment.Bottom) {
            Text(plain(sumOf(marks, one.cut)), color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 28.sp, lineHeight = 32.sp)
            Text(" / " + plain(one.points), color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(bottom = 3.dp))
        }
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) { FootButton(if (one.state == "done") say("Change the mark") else if (one.left != null) say("Save, next paper") else say("Save"), leaf.fresh, path in busy) { send("save") } }
    })) {
        Spacer(Modifier.height(18.dp))
        if (back) Said("y", AppIcons.Pen, say("It went back to the trainee"), say("You can mark it when it comes again."))
        Pages(one, pins, typed, s, !back)
        if (back) {
            Heading(say("Comment"))
            if (!one.comment.isNullOrBlank()) Card { Prose(one.comment, s.vm::openLink) }
            one.voice?.let {
                Spacer(Modifier.height(10.dp))
                Voice(Attached(url = it, name = "comment.m4a", kind = "audio"), s.lms)
            }
            return@PageBody
        }
        Column(Modifier.padding(top = 22.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            one.rubric.forEachIndexed { i, row ->
                if (row.most <= 10 && row.most % 1.0 == 0.0) {
                    Score(row.name, marks[i], row.most.toInt()) { typed["mark$i"] = "$it" }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(row.name, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                        Box(Modifier.width(92.dp)) { Bare(words[i], row.name, 5, KeyboardType.Decimal, "–") { typed["mark$i"] = it } }
                        Text("/ " + plain(row.most), color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }
                }
            }
            one.cutWords?.let { Text(it, color = c.error, fontSize = 13.5.sp) }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Words(say("Comment"), comment, { typed["comment"] = it })
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    one.says.forEach { line -> Chip(line, line in comment) { if (line !in comment) typed["comment"] = listOf(comment.trim(), line).filter { it.isNotEmpty() }.joinToString(" ") } }
                }
                Speak(typed["voice"].orEmpty(), one.voice?.takeIf { !silent }?.let { Attached(url = it, name = "comment.m4a", kind = "audio") }, s.lms) {
                    typed["voice"] = it.orEmpty()
                    typed["silent"] = if (it == null) "1" else ""
                }
            }
            ErrorText(problem)
            QuietButton(say("Send back to do again"), { returning = true }, enabled = leaf.fresh && path !in busy)
        }
    }
    if (returning) {
        AlertDialog(
            onDismissRequest = { returning = false },
            text = { Text(if (comment.isBlank()) say("First write in the comment what is to be done again.") else say("Send this paper back? The trainee reads your comment and does it again."), fontSize = 16.sp) },
            confirmButton = {
                if (comment.isNotBlank()) {
                    LinkButton(say("Send back"), {
                        returning = false
                        send("back")
                    })
                }
            },
            dismissButton = { LinkButton(say("Cancel"), { returning = false }, muted = true) },
        )
    }
}

/** The pages as one card, which opens them over the whole screen to be marked. */
@Composable
private fun Pages(one: Script, pins: List<Pin>, typed: Typed, s: Place, marks: Boolean) {
    val c = MaterialTheme.colorScheme
    var open by rememberSaveable { mutableStateOf(false) }
    val place = rememberLazyListState()
    val first = one.pages.firstOrNull { it.kind == "picture" }
    Card(padding = 0, onClick = { open = true }) {
        if (first != null) {
            val come = coming(first, s.lms)
            val picture by produceState<Bitmap?>(null, come.file) { value = come.file?.let { from -> withContext(Dispatchers.IO) { readPicture(from, 1000) } } }
            Box(Modifier.fillMaxWidth().height(190.dp).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
                picture?.let { Image(it.asImageBitmap(), contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter) } ?: Icon(AppIcons.Picture, contentDescription = null, Modifier.size(28.dp), tint = c.onSurfaceVariant)
            }
        }
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(46.dp).clip(CircleShape).background(c.primary), contentAlignment = Alignment.Center) { Icon(if (marks) AppIcons.Pen else AppIcons.Document, contentDescription = null, Modifier.size(21.dp), tint = c.onPrimary) }
            Column(Modifier.weight(1f)) {
                Text(if (marks) say("Read and mark the pages") else say("Read the pages"), color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                Text(listOfNotNull(if (one.pages.size == 1) say("1 file") else say("{0} files", one.pages.size), if (pins.isEmpty()) null else if (pins.size == 1) say("1 mark on it") else say("{0} marks on it", pins.size)).joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.5.sp)
            }
            Icon(AppIcons.Next, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
        }
    }
    if (!open) return
    var tool by rememberSaveable { mutableStateOf("ok") }
    var words by rememberSaveable { mutableStateOf("") }
    fun put(all: List<Pin>) {
        typed["pins"] = pinsText(all)
    }
    val marking = Marking(
        at = { file, p, at ->
            // The website keeps so many.
            if (pins.size < 300 && (tool != "c" || words.isNotBlank())) {
                put(pins + Pin(file.id, p, at.x, at.y, tool, if (tool == "c") words.trim() else ""))
                if (tool == "c") words = ""
            }
        },
        out = { put(pins - it) },
        bar = { Tools(tool, { tool = it }, words, { words = it }, if (pins.isEmpty()) null else ({ put(pins.dropLast(1)) })) },
    )
    Reader(one.pages, one.title, s.lms, pins, place, marking.takeIf { marks }) { open = false }
}

/** What the next press puts on the page. */
@Composable
private fun Tools(tool: String, onTool: (String) -> Unit, words: String, onWords: (String) -> Unit, onUndo: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().background(c.surface).navigationBarsPadding().imePadding().padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (tool == "c") Bare(words, say("Comment to place"), 200, hint = say("Write it, then press the page"), onChange = onWords)
        Row(Modifier.selectableGroup(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Tool(AppIcons.Check, say("Right"), tool == "ok", toneInk("g"), Modifier.weight(1f)) { onTool("ok") }
            Tool(AppIcons.Cross, say("Wrong"), tool == "no", c.error, Modifier.weight(1f)) { onTool("no") }
            Tool(AppIcons.Chat, say("Words"), tool == "c", toneInk("y"), Modifier.weight(1f)) { onTool("c") }
            LinkButton(say("Undo"), { onUndo?.invoke() }, enabled = onUndo != null)
        }
        Text(say("Press the page to put the mark. Press a mark to take it away."), color = c.onSurfaceVariant, fontSize = 12.5.sp, lineHeight = 16.sp)
    }
}

@Composable
private fun Tool(icon: ImageVector, name: String, on: Boolean, ink: Color, modifier: Modifier, onPick: () -> Unit) = Column(
    modifier.clip(RoundedCornerShape(12.dp)).background(if (on) ink.copy(alpha = 0.16f) else Color.Transparent).border(1.5.dp, if (on) ink else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(12.dp)).selectable(on, role = Role.RadioButton, onClick = onPick).heightIn(min = 52.dp).padding(horizontal = 4.dp, vertical = 6.dp),
    verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    Icon(icon, contentDescription = null, Modifier.size(18.dp), tint = ink)
    Text(name, color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
}
