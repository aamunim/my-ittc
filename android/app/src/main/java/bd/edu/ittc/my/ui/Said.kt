package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadVoice
import bd.edu.ittc.my.head.askVoice
import bd.edu.ittc.my.head.body
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.say
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

// What the principal says instead of writing: the recording, and its words exactly as they were said.

private const val LONGEST = 300_000
private const val BARS = 28
private val Mist = Color(0xFFC9DCEB)
private val Lifted = Color(0xFF16344F)

/** [task]: one of the staff answers it; null: the principal says tasks. Speaks; the recording begins by itself, and is sent when the red button is pressed. */
@Composable
internal fun SpeakPage(desk: HeadDesk, task: Long? = null) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    val files = phoneFiles()
    // Recorded and not sent: it was cut off, or sending failed.
    var kept by rememberSaveable { mutableStateOf("") }
    var began by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val send = { file: File ->
        problem = null
        val sound = runCatching { file.readBytes() }.getOrNull()
        if (sound == null) {
            kept = ""
        } else if (task != null) {
            desk.answerTask(task, sound, { problem = it }) {
                file.delete()
                desk.back()
            }
        } else {
            desk.speak(sound, { problem = it }) {
                files.toHear(it.id).let { place -> if (!file.renameTo(place)) file.delete() }
                desk.swap(HeadPage.Said(it.id, it.problem))
            }
        }
    }
    val recorder = rememberRecorder(LONGEST) { kept = it.path }
    val start = {
        if (kept.isNotEmpty()) File(kept).delete()
        kept = ""
        problem = null
        recorder.start()
    }
    val leave = {
        // The first press only stops it: minutes of speech must not go by one wrong touch.
        if (recorder.on) {
            recorder.stop()
        } else if (!busy) {
            if (kept.isNotEmpty()) File(kept).delete()
            desk.back()
        }
    }
    BackHandler(onBack = leave)
    LaunchedEffect(Unit) {
        if (!began) recorder.start()
        began = true
    }
    val bars = remember { mutableStateListOf<Float>() }
    LaunchedEffect(recorder.on) {
        if (!recorder.on) return@LaunchedEffect
        bars.clear()
        while (true) {
            delay(90)
            bars += recorder.loud()
            if (bars.size > BARS) bars.removeAt(0)
        }
    }
    Column(Modifier.fillMaxSize().background(Ink).statusBarsPadding().navigationBarsPadding().padding(horizontal = 20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth().heightIn(min = 72.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            val close = say("Close")
            Box(Modifier.size(48.dp).clip(CircleShape).background(Lifted).clickable(role = Role.Button, onClick = leave).semantics { contentDescription = close }, contentAlignment = Alignment.Center) {
                Icon(AppIcons.Cross, contentDescription = null, Modifier.size(20.dp), tint = Color.White)
            }
            Text(if (task == null) say("Say the tasks") else say("Say your answer"), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, modifier = Modifier.weight(1f).semantics { heading() })
            if (recorder.on) {
                Box(Modifier.size(10.dp).clip(CircleShape).background(Color(0xFFFF5A62)))
                Text(clock(recorder.long), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            }
        }
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
            if (busy) CircularProgressIndicator(Modifier.size(38.dp), color = Color.White, strokeWidth = 3.dp)
            Text(
                when {
                    busy -> say("Writing down your words")
                    recorder.on -> say("Speak now, I am listening.")
                    kept.isNotEmpty() -> say("Your recording is here, not sent yet.")
                    else -> say("Press the button and speak.")
                },
                color = Color.White, fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 32.sp, textAlign = TextAlign.Center, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            Text(if (busy) say("This can take a minute. Please keep the app open.") else if (task == null) say("Name the person, the work and the day. Several tasks in one go are fine.") else say("Say how it went, or what stands in the way. The principal hears it."), color = Mist, fontSize = 16.sp, lineHeight = 23.sp, textAlign = TextAlign.Center)
            (problem ?: recorder.problem)?.let {
                Text(it, color = Color(0xFFFFD3D5), fontSize = 15.sp, lineHeight = 21.sp, textAlign = TextAlign.Center, modifier = Modifier.clip(Soft).background(Color(0xFF5A1F2B)).padding(horizontal = 16.dp, vertical = 12.dp))
            }
            if (!busy && !recorder.on && kept.isNotEmpty()) {
                Voice(kept, say("Your recording"), sizeOf(File(kept).length())) { File(kept) }
                MainButton(if (task == null) say("Write it down") else say("Send"), { send(File(kept)) }, icon = AppIcons.Pen)
            }
        }
        if (!busy) {
            Row(Modifier.height(58.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (i in 0 until BARS) {
                    val loud = if (recorder.on) bars.getOrNull(i + bars.size - BARS) else null
                    Box(Modifier.width(5.dp).height((6 + 50 * kotlin.math.sqrt(loud ?: 0f)).dp).clip(CircleShape).background(if (loud != null) Color(0xFF7FC3F0) else Color(0xFF35506A)))
                }
            }
            Row(Modifier.padding(top = 22.dp, bottom = 26.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    if (recorder.on) Text(
                        say("Again"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp, textAlign = TextAlign.Center,
                        modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) {
                            recorder.drop()
                            start()
                        }.heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 13.dp),
                    )
                }
                val label = if (recorder.on) say("Finished speaking") else say("Speak")
                Box(
                    Modifier.size(88.dp).clip(CircleShape).background(if (recorder.on) Red else Blue).clickable(role = Role.Button) {
                        if (recorder.on) {
                            recorder.stop()
                            if (kept.isNotEmpty()) send(File(kept))
                        } else {
                            start()
                        }
                    }.semantics { contentDescription = label },
                    contentAlignment = Alignment.Center,
                ) {
                    if (recorder.on) Box(Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(Color.White)) else Icon(AppIcons.Mic, contentDescription = null, Modifier.size(38.dp), tint = Color.White)
                }
                Text(say("Up to 5 minutes"), color = Mist, fontSize = 14.sp, lineHeight = 18.sp, textAlign = TextAlign.Center, modifier = Modifier.weight(1f).padding(horizontal = 6.dp))
            }
        }
    }
}

/** The words, exactly as they were said, with the sound beside them. */
@Composable
internal fun SaidPage(desk: HeadDesk, page: HeadPage.Said) {
    val c = MaterialTheme.colorScheme
    val got = answer(desk, askVoice(page.id))
    val voice = got.data as? HeadVoice
    val busy by desk.busy.collectAsStateWithLifecycle()
    val files = phoneFiles()
    val cue = remember { Cue() }
    // Words written anew here, by their place.
    val fixed = remember { mutableStateMapOf<Int, String>() }
    var word by remember { mutableStateOf<Int?>(null) }
    var typing by rememberSaveable { mutableStateOf<String?>(null) }
    var removing by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf(page.problem?.let(::errorText)) }
    // Nothing of it stays on the phone.
    DisposableEffect(page.id) { onDispose { files.toHear(page.id).delete() } }

    fun save(text: String, done: () -> Unit) = desk.send("save-voice", body("id" to page.id, "own" to text), { problem = it }) {
        problem = null
        desk.load(askVoice(page.id))
        done()
    }
    BackHandler(enabled = typing != null) { if (!busy) typing = null }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(
            if (typing != null) say("Write it myself") else say("Your words"), voice?.let { listOfNotNull(it.seconds?.let { s -> clock((s * 1000).toInt()) }, "${briefDay(it.madeAt.take(10))}, ${clock(it.madeAt.drop(11))}").joinToString(" · ") },
            onBack = { if (!busy) if (typing != null) typing = null else desk.back() },
        )
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (voice == null) {
                if (got.error != null) ErrorText(got.error) else CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally).padding(40.dp).size(30.dp), strokeWidth = 3.dp)
                return@Column
            }
            Voice(voice.id, say("Your recording"), voice.seconds?.let { clock((it * 1000).toInt()) }.orEmpty(), cue) {
                files.toHear(voice.id).also { place ->
                    if (place.length() == 0L) {
                        val sound = desk.sound(voice.id)
                        withContext(Dispatchers.IO) { place.writeBytes(sound) }
                    }
                }
            }
            typing?.let { text ->
                Words(say("Your own version"), text, { typing = it }, lines = 8, most = 8000)
                ErrorText(problem)
                MainButton(say("Save"), {
                    save(text) {
                        fixed.clear()
                        typing = null
                    }
                }, busy = busy, icon = AppIcons.Check)
                return@Column
            }
            val heard = voice.heard
            val words = heard.orEmpty()
            val plain = words.mapIndexed { i, w -> fixed[i] ?: w.t }.joinToString("").trim()
            if (voice.own != null && fixed.isEmpty()) {
                Named(say("Your own version"))
                Card { Text(voice.own, fontSize = 18.sp, lineHeight = 31.sp) }
                if (words.isNotEmpty()) Named(say("What was heard"))
            }
            when {
                heard == null -> if (voice.own == null) Card { Text(say("It is not written down yet. The recording is kept."), fontSize = 16.sp, lineHeight = 23.sp) }
                words.isEmpty() -> if (voice.own == null) Card { Text(say("Nothing was heard. Speak again, a little closer to the phone."), fontSize = 16.sp, lineHeight = 23.sp) }
                else -> {
                    Card { AsHeard(words, fixed, cue.at) { word = it } }
                    Text(
                        if (words.withIndex().any { (i, w) -> !w.sure && i !in fixed }) say("The yellow words were not heard clearly. Press one to hear it again or to write it yourself. Nothing you said is changed or left out here.")
                        else say("Every word as you said it. Nothing is changed or left out here."),
                        color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 20.sp,
                    )
                }
            }
            ErrorText(problem)
            if (heard == null) MainButton(say("Try again"), {
                problem = null
                desk.speakAgain(voice.id, { problem = it }) { problem = it.problem?.let(::errorText) }
            }, busy = busy, icon = AppIcons.Pen)
            if (voice.given) Text(say("These tasks were given already."), color = c.onSurfaceVariant, fontSize = 14.5.sp)
            else if (plain.isNotEmpty() || voice.own != null) MainButton(say("See the tasks"), { desk.go(HeadPage.Proposed(voice.id)) }, enabled = !busy && !got.loading, icon = AppIcons.Tasks)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                QuietButton(say("Write it myself"), { typing = if (fixed.isEmpty()) voice.own ?: plain else plain }, Modifier.weight(1f), enabled = !busy)
                QuietButton(say("Speak again"), { desk.swap(HeadPage.Speak) }, Modifier.weight(1f), enabled = !busy)
            }
            if (voice.own != null && words.isNotEmpty()) LinkButton(say("Go back to what was heard"), { save("") { fixed.clear() } }, enabled = !busy)
            LinkButton(say("Remove the recording"), { removing = true }, enabled = !busy, muted = true)
            word?.let { i ->
                val one = words.getOrNull(i) ?: return@let
                OneWord(fixed[i] ?: one.t.trim(), busy, { word = null }, { cue.play(((one.s - 0.5) * 1000).toInt(), ((one.e + 0.5) * 1000).toInt()) }) { new ->
                    val before = fixed[i]
                    fixed[i] = new.trim() + if (one.t.endsWith(" ")) " " else ""
                    val all = words.mapIndexed { n, w -> fixed[n] ?: w.t }.joinToString("").trim()
                    desk.send("save-voice", body("id" to page.id, "own" to all), {
                        if (before == null) fixed.remove(i) else fixed[i] = before
                        problem = it
                    }) {
                        problem = null
                        desk.load(askVoice(page.id))
                    }
                    word = null
                }
            }
        }
    }
    if (removing) AlertDialog(
        onDismissRequest = { removing = false },
        title = { Text(say("Remove the recording")) },
        text = { Text(say("The recording and its words will be gone.")) },
        confirmButton = {
            LinkButton(say("Remove"), {
                removing = false
                desk.send("remove-voice", body("id" to page.id), { problem = it }, desk::back)
            })
        },
        dismissButton = { LinkButton(say("Cancel"), { removing = false }, muted = true) },
    )
}

/** What was heard, with the words that were not clear marked, and the one that is being played in blue. [at]: ms. */
@Composable
private fun AsHeard(words: List<HeadVoice.Word>, fixed: Map<Int, String>, at: Int?, onWord: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    val yellow = SpanStyle(background = if (isSystemInDarkTheme()) Color(0xFF6B5310) else Color(0xFFFFE9A8), color = c.onSurface)
    val said = at?.let { ms -> words.indexOfLast { it.s * 1000 <= ms } }
    Text(
        buildAnnotatedString {
            words.forEachIndexed { i, w ->
                val text = fixed[i] ?: w.t
                val end = text.trimEnd()
                val style = if (i == said) SpanStyle(color = c.primary, fontWeight = FontWeight.Bold) else null
                val put = { if (style == null) append(end) else withStyle(style) { append(end) } }
                if (w.sure || i in fixed) put() else withLink(LinkAnnotation.Clickable("$i", TextLinkStyles(yellow)) { onWord(i) }) { put() }
                append(text.drop(end.length))
            }
        },
        color = c.onSurface, fontSize = 18.sp, lineHeight = 31.sp,
    )
}

@Composable
private fun OneWord(text: String, busy: Boolean, onClose: () -> Unit, onHear: () -> Unit, onSave: (String) -> Unit) {
    var new by remember { mutableStateOf(text) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(say("This word")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                QuietButton(say("Hear it again"), onHear, Modifier.fillMaxWidth())
                Words(say("Write it myself"), new, { new = it }, most = 100, single = true)
            }
        },
        confirmButton = { LinkButton(say("Save"), { if (new.isNotBlank()) onSave(new) }, enabled = !busy && new.isNotBlank()) },
        dismissButton = { LinkButton(say("Cancel"), onClose, muted = true) },
    )
}
