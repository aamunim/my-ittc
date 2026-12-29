package bd.edu.ittc.my.ui

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_TASKS
import bd.edu.ittc.my.head.HeadAnswer
import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadTasks
import bd.edu.ittc.my.head.askDay
import bd.edu.ittc.my.head.dayShort
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.longDay
import bd.edu.ittc.my.util.say
import java.io.File
import java.util.Locale
import kotlinx.serialization.json.Json

// The day in a few sentences that can be listened to, and questions about the office.

private const val QUESTION = 60_000

private val answerSaver = Saver<HeadAnswer?, String>({ a -> a?.let { Json.encodeToString(HeadAnswer.serializer(), it) } }, { Json.decodeFromString(HeadAnswer.serializer(), it) })

/** Reads a text aloud with the phone's own voice; nothing of it leaves the phone. */
private class Reader(private val context: Context) {
    var reading by mutableStateOf<String?>(null)
        private set
    var problem by mutableStateOf<String?>(null)
        private set
    private var voice: TextToSpeech? = null
    private var ready = false

    /** Reads [text], or stops when it is being read. */
    fun press(text: String) {
        problem = null
        if (reading == text) return stop()
        reading = text
        val made = voice
        if (made == null) {
            voice = TextToSpeech(context.applicationContext) { status ->
                // What was asked for last is read then.
                ready = status == TextToSpeech.SUCCESS
                val now = reading
                val with = voice
                if (!ready || with == null) failed() else if (now != null) read(with, now)
            }
            // A phone without any voice says so before the line above is done.
            if (reading == null) close()
        } else if (ready) read(made, text)
    }

    private fun failed() {
        voice?.shutdown()
        voice = null
        ready = false
        fail()
    }

    private fun read(with: TextToSpeech, text: String) {
        val bangla = text.any { it in 'ঀ'..'৿' }
        val known = with.setLanguage(if (bangla) Locale.forLanguageTag("bn-BD") else Locale.ENGLISH)
        if (known < TextToSpeech.LANG_AVAILABLE && (!bangla || with.setLanguage(Locale.forLanguageTag("bn-IN")) < TextToSpeech.LANG_AVAILABLE)) return fail()
        with.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) = Unit
            override fun onDone(id: String?) = over(id)

            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) = over(id)

            private fun over(id: String?) {
                if (id == reading.hashCode().toString()) reading = null
            }
        })
        if (with.speak(text, TextToSpeech.QUEUE_FLUSH, null, text.hashCode().toString()) != TextToSpeech.SUCCESS) fail()
    }

    private fun fail() {
        reading = null
        problem = say("This phone has no Bangla voice yet. Add one in the phone's settings, under Text-to-speech.")
    }

    fun stop() {
        reading = null
        voice?.stop()
    }

    fun close() {
        voice?.shutdown()
        voice = null
        ready = false
    }
}

@Composable
private fun Listen(reader: Reader, text: String, on: Boolean) {
    val playing = reader.reading == text
    Row(
        Modifier.clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else MaterialTheme.colorScheme.primaryContainer).clickable(role = Role.Button) { reader.press(text) }.heightIn(min = 46.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val ink = if (on) Ink else MaterialTheme.colorScheme.onPrimaryContainer
        Icon(if (playing) AppIcons.Cross else AppIcons.Play, contentDescription = null, Modifier.size(19.dp), tint = ink)
        Text(if (playing) say("Stop") else say("Listen"), color = ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
}

@Composable
internal fun ShortPage(desk: HeadDesk) {
    val ask = askDay(null)
    val got = answer(desk, ask)
    val day = got.data as? HeadDay
    val all = answer(desk, ASK_TASKS)
    val context = LocalContext.current
    val reader = remember { Reader(context) }
    DisposableEffect(reader) { onDispose { reader.close() } }
    LifecycleStartEffect(reader) { onStopOrDispose { reader.stop() } }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("The day in short"), day?.let { listOfNotNull(longDay(it.day), it.now?.let(::clock)).joinToString(", ") }, onBack = desk::back)
        HeadBody(got, {
            desk.load(ask)
            desk.load(ASK_TASKS)
        }, form = true) {
            if (day == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                val tasks = all.data as? HeadTasks
                // Without the tasks it would be silent about them.
                if (tasks == null) {
                    if (all.error != null) ErrorText(all.error) else CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally).padding(24.dp).size(28.dp), strokeWidth = 3.dp)
                } else {
                    val text = dayShort(day, tasks.tasks)
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Blue).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text(text, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 19.sp, lineHeight = 30.sp)
                        Listen(reader, text, true)
                    }
                    TaskCard(say("Late tasks"), tasks.tasks.filter { it.late > 0 && it.state in listOf("open", "back") }.sortedByDescending { it.late }, tasks.today, false) { desk.go(HeadPage.Task(it.id, it.title)) }
                }
                ErrorText(reader.problem)
                Asking(desk, reader, day.today)
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

/** A question, written or spoken, and its answer with the records it speaks of. */
@Composable
private fun Asking(desk: HeadDesk, reader: Reader, today: String) {
    val c = MaterialTheme.colorScheme
    val busy by desk.busy.collectAsStateWithLifecycle()
    var question by rememberSaveable { mutableStateOf("") }
    var asked by rememberSaveable { mutableStateOf("") }
    var found by rememberSaveable(stateSaver = answerSaver) { mutableStateOf(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    fun send(text: String) {
        if (text.isBlank()) return
        problem = null
        found = null
        asked = text.trim()
        reader.stop()
        desk.ask(asked, { problem = it }) { found = it }
    }
    val recorder = rememberRecorder(QUESTION) { file: File ->
        val sound = runCatching { file.readBytes() }.getOrNull()
        file.delete()
        if (sound != null) desk.dictate(sound, { problem = it }) {
            question = it.take(500)
            if (it.isBlank()) problem = say("Nothing was heard. Speak again, a little closer to the phone.") else send(question)
        }
    }
    Heading(say("Ask about the office"))
    Words(say("Your question"), question, { question = it }, lines = 2, most = 500)
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        SoftButton(say("Ask"), Modifier.weight(1f), strong = true, enabled = !busy && !recorder.on && question.isNotBlank()) { send(question) }
        val label = if (recorder.on) say("Finished speaking") else say("Speak")
        Box(
            Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(if (recorder.on) Red else if (busy) c.outlineVariant else c.primary).clickable(enabled = !busy, role = Role.Button) {
                problem = null
                reader.stop()
                if (recorder.on) recorder.stop() else recorder.start()
            }.semantics { contentDescription = label },
            contentAlignment = Alignment.Center,
        ) { if (recorder.on) Box(Modifier.size(18.dp).clip(RoundedCornerShape(5.dp)).background(Color.White)) else Icon(AppIcons.Mic, contentDescription = null, Modifier.size(24.dp), tint = Color.White) }
    }
    if (recorder.on) Text(say("Speak now, I am listening.") + " " + clock(recorder.long), color = c.error, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp, modifier = Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite })
    if (busy) Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.5.dp)
        Text(say("Looking in the records"), color = c.onSurfaceVariant, fontSize = 15.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    }
    Spacer(Modifier.height(if (problem ?: recorder.problem == null) 0.dp else 12.dp))
    ErrorText(problem ?: recorder.problem)
    found?.let { got ->
        Spacer(Modifier.height(16.dp))
        Card {
            Text(asked, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 20.sp)
            Text(got.answer, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 27.sp, modifier = Modifier.padding(top = 6.dp, bottom = 12.dp).semantics { liveRegion = LiveRegionMode.Polite })
            Listen(reader, got.answer, false)
        }
        if (got.people.isNotEmpty()) {
            Heading(say("From the records of this month"))
            Card(padding = 0) {
                got.people.forEachIndexed { i, one ->
                    if (i > 0) Rule()
                    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { desk.go(HeadPage.One(one.id, one.name, today.take(8) + "01")) }.heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                            one.month?.let { Text(say("On time {0}, late {1}, absent {2}, leave {3}", it.onTime, it.late, it.absent, it.leave), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp) }
                        }
                        Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = c.onSurfaceVariant)
                    }
                }
            }
        }
    }
    Text(say("The numbers come from the records. The AI only puts them into words, so look at the records before you decide on something."), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 14.dp))
}
