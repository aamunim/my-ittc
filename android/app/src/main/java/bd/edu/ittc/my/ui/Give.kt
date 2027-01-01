package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_AHEAD
import bd.edu.ittc.my.head.ASK_TASKS
import bd.edu.ittc.my.head.Draft
import bd.edu.ittc.my.head.Drafts
import bd.edu.ittc.my.head.HeadAhead
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadTasks
import bd.edu.ittc.my.head.HeadVoice
import bd.edu.ittc.my.head.askVoice
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The principal gives tasks: one written by hand, or several made out of what was said.

private const val THINGS = 20

private val draftSaver = Saver<Draft, String>({ Json.encodeToString(Draft.serializer(), it) }, { Json.decodeFromString(Draft.serializer(), it) })
private val draftsSaver = Saver<Drafts?, String>({ d -> d?.let { Json.encodeToString(Drafts.serializer(), it) } }, { Json.decodeFromString(Drafts.serializer(), it) })

private fun giving(tasks: List<Draft>, voice: String?, hear: Boolean) =
    JsonObject(mapOf("tasks" to JsonArray(tasks.map { it.toJson() }), "voice" to if (voice == null) JsonNull else JsonPrimitive(voice), "hear" to JsonPrimitive(hear)))

@Composable
internal fun NewTaskPage(desk: HeadDesk, page: HeadPage.NewTask) {
    val got = answer(desk, ASK_TASKS)
    val all = got.data as? HeadTasks
    val ahead = answer(desk, ASK_AHEAD).data as? HeadAhead
    val busy by desk.busy.collectAsStateWithLifecycle()
    var problem by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("Give a task"), onBack = { if (!busy) desk.back() })
        if (all == null) return@Column HeadBody(got, { desk.load(ASK_TASKS) }) {}
        TaskForm(all, ahead, remember { Draft(people = listOfNotNull(page.whom), due = page.today, things = listOf("", "")) }, null, busy, problem, { desk.go(HeadPage.Speak) }) { one ->
            problem = null
            desk.send("give-tasks", giving(listOf(one), null, false), { problem = it }, desk::back)
        }
    }
}

/** All of one task, to be written or changed. [action]: what the button says; null: whom it gives it to and until when. [onSpeak]: to say it instead. [onDone] gets it when nothing is missing. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.TaskForm(all: HeadTasks, ahead: HeadAhead?, from: Draft, action: String?, busy: Boolean, wrong: String?, onSpeak: (() -> Unit)? = null, more: @Composable () -> Unit = {}, onDone: (Draft) -> Unit) {
    var one by rememberSaveable(stateSaver = draftSaver) { mutableStateOf(from) }
    var asking by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val people = all.people
    val today = all.today
    val chosen = people.filter { it.id in one.people }
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = Edge, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        if (one.said.isNotEmpty()) Tip(say("In your words: {0}", one.said))
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { Named(say("For whom")) }
                if (people.size > 1) {
                    val whole = chosen.size == people.size
                    LinkButton(if (whole) say("Nobody") else say("Everyone"), { one = one.copy(people = if (whole) emptyList() else people.map { it.id }, who = "") })
                }
            }
            WhomGrid(all, ahead, one, { asking = "whom" }) { id -> one = one.copy(people = if (id in one.people) one.people - id else one.people + id, who = "") }
            NoSignIn(chosen)
        }
        Words(say("Task"), one.title, { one = one.copy(title = it) }, most = 150, single = true)
        Column {
            Named(say("Things to do"))
            Card(padding = 0) {
                one.things.forEachIndexed { i, text ->
                    val name = say("Thing {0}", i + 1)
                    Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(digits("${i + 1}"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.widthIn(min = 22.dp))
                        BasicTextField(
                            text, { new -> one = one.copy(things = one.things.toMutableList().also { it[i] = new.take(200) }) },
                            Modifier.weight(1f).padding(vertical = 8.dp).semantics { contentDescription = name },
                            textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontSize = 15.5.sp, lineHeight = 21.sp),
                            cursorBrush = SolidColor(c.primary),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        )
                    }
                    Rule()
                }
                if (one.things.size < THINGS) Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { one = one.copy(things = one.things + "") }.heightIn(min = 50.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(AppIcons.Plus, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
                    Text(say("Add one more"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                }
            }
        }
        Column {
            Named(say("To be done by"))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val now = LocalDate.parse(today)
                val tomorrow = now.plusDays(1).toString()
                // The first day after tomorrow the office is open on.
                val then = now.plusDays(2).toString().let { ahead?.free(emptyList(), it) ?: it }
                val quick = listOf(today to say("Today"), tomorrow to say("Tomorrow"), then to briefDay(then))
                quick.forEach { (day, name) -> Chip(name, one.due == day) { one = one.copy(due = day) } }
                val other = one.due.isNotEmpty() && quick.none { it.first == one.due }
                Chip(if (other) briefDay(one.due) else say("Another day"), other) { asking = "day" }
                Chip(if (one.at.isEmpty()) say("Any time that day") else clockWords(LocalTime.parse(one.at)), one.at.isNotEmpty()) { asking = "time" }
            }
        }
        if (ahead != null) Clash(one, ahead, people, { one = one.copy(due = it) }) { asking = "whom" }
        Card(padding = 0) {
            Switched(say("A photo is needed"), say("It can't be sent without one"), one.photo) { one = one.copy(photo = it) }
            Rule()
            Switched(say("Again every week"), say("The next one comes by itself"), one.weekly) { one = one.copy(weekly = it) }
        }
        more()
    }
    Under {
        Column(Modifier.navigationBarsPadding().padding(horizontal = Edge, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ErrorText(problem ?: wrong)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (onSpeak != null) SoftIcon(AppIcons.Mic, say("Say the tasks"), onClick = onSpeak)
                val whom = if (chosen.size == 1) chosen[0].name else say("{0} people", chosen.size)
                MainButton(action ?: if (chosen.isEmpty() || one.due.isEmpty()) say("Give the task") else say("Give to {0} by {1}", whom, briefDay(one.due)), {
                    problem = when {
                        chosen.isEmpty() -> say("Choose for whom it is.")
                        one.title.isBlank() -> say("Write what the task is.")
                        one.due.isEmpty() || one.due < today -> say("Choose today or a later day.")
                        else -> null
                    }
                    if (problem == null) onDone(one.copy(people = chosen.map { it.id }, things = one.things.filter { it.isNotBlank() }))
                }, Modifier.weight(1f), busy = busy, icon = AppIcons.Check)
            }
        }
    }
    when (asking) {
        "whom" -> WhomDialog(people, one.people, { asking = "" }) {
            one = one.copy(people = it, who = "")
            asking = ""
        }
        "day" -> DayDialog(one.due.ifEmpty { today }, { asking = "" }) {
            one = one.copy(due = it)
            asking = ""
        }
        "time" -> ClockDialog(if (one.at.isEmpty()) LocalTime.NOON else LocalTime.parse(one.at), { asking = "" }, none = say("Any time that day")) {
            one = one.copy(at = it)
            asking = ""
        }
    }
}

private const val MOST = 12

/** The staff as squares, each with how much they have to do; a long list opens on its own ([onAll]). */
@Composable
private fun WhomGrid(all: HeadTasks, ahead: HeadAhead?, one: Draft, onAll: () -> Unit, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val across = if (LocalDensity.current.fontScale > 1.4f) 2 else 4
    // Who was chosen when it opened stands first, so that nobody moves under the finger.
    val first = remember { one.people.toSet() }
    val shown = if (all.people.size <= MOST) all.people else (all.people.filter { it.id in first } + all.people.filter { it.id !in first }).take(MOST - 1).let { some -> some + all.people.filter { it.id in one.people && it !in some } }
    val work = remember(all) { all.tasks.filter { it.state == "open" || it.state == "back" }.groupBy { it.person } }
    val cells = shown.map<HeadTasks.Whom, @Composable (Modifier) -> Unit> { who ->
        { m ->
            val on = who.id in one.people
            val tasks = work[who.id].orEmpty()
            val late = tasks.count { it.late > 0 }
            val away = one.due.isNotEmpty() && ahead?.awayOn(listOf(who.id), one.due)?.isNotEmpty() == true
            val (words, ink) = when {
                away -> say("Away") to toneInk("y")
                late > 0 -> say("Late with {0}", late) to c.error
                tasks.isEmpty() -> say("Free") to toneInk("g")
                tasks.size == 1 -> say("1 task") to c.onSurfaceVariant
                else -> say("{0} tasks", tasks.size) to c.onSurfaceVariant
            }
            Column(
                m.clip(RoundedCornerShape(16.dp)).background(if (on) c.primaryContainer else c.surface).border(if (on) 2.dp else 1.dp, if (on) c.primary else c.outlineVariant, RoundedCornerShape(16.dp))
                    .toggleable(on, role = Role.Checkbox) { onPick(who.id) }.padding(horizontal = 4.dp, vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box {
                    Face(who.name, HereFill, Modifier.size(42.dp))
                    if (on) Box(Modifier.align(Alignment.BottomEnd).offset(5.dp, 5.dp).size(19.dp).clip(CircleShape).background(Good), contentAlignment = Alignment.Center) { Icon(AppIcons.Check, contentDescription = null, Modifier.size(13.dp), tint = Color.White) }
                }
                Text(who.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 16.sp, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(words, color = ink, fontSize = 12.5.sp, lineHeight = 15.sp, textAlign = TextAlign.Center, maxLines = 2)
            }
        }
    } + if (all.people.size <= MOST) emptyList() else listOf<@Composable (Modifier) -> Unit> { m ->
        Column(m.clip(RoundedCornerShape(16.dp)).background(c.primaryContainer).clickable(role = Role.Button, onClick = onAll).padding(horizontal = 4.dp, vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically)) {
            Icon(AppIcons.Person, contentDescription = null, Modifier.size(24.dp), tint = c.onPrimaryContainer)
            Text(say("All {0}", all.people.size), color = c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, textAlign = TextAlign.Center)
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        cells.chunked(across).forEach { line ->
            Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                line.forEach { it(Modifier.weight(1f).fillMaxHeight()) }
                repeat(across - line.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

private fun namesOf(chosen: List<HeadTasks.Whom>) = chosen.take(3).joinToString(", ") { it.name } + if (chosen.size > 3) " +${digits("${chosen.size - 3}")}" else ""

@Composable
private fun NoSignIn(chosen: List<HeadTasks.Whom>) {
    val without = chosen.filter { !it.signsIn }
    if (without.isNotEmpty()) Text(say("No sign-in yet, so they will not see it in the app: {0}", without.joinToString(", ") { it.name }), color = toneInk("y"), fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp))
}

/** The day does not suit: someone is away, or the office is closed. With a day that does. */
@Composable
private fun Clash(one: Draft, ahead: HeadAhead, people: List<HeadTasks.Whom>, onDay: (String) -> Unit, onWhom: () -> Unit) {
    if (one.due.isEmpty()) return
    val away = ahead.awayOn(one.people, one.due)
    val closed = ahead.closed(one.due)
    if (away.isEmpty() && closed == null) return
    val lines = away.map { a ->
        val name = people.firstOrNull { it.id == a.person }?.name.orEmpty()
        if (a.kind == "duty") say("{0} is on duty outside that day.", name) else say("{0} is on leave that day.", name)
    } + listOfNotNull(closed?.let { say("The office is closed that day: {0}", say(it)) })
    val free = ahead.free(one.people, one.due)
    val ink = toneInk("y")
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(ink.copy(alpha = 0.12f)).padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 6.dp)) {
        lines.forEach { Text(it, color = ink, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp, lineHeight = 20.sp) }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (free != null) LinkButton(say("Make it {0}", briefDay(free)), { onDay(free) })
            if (away.isNotEmpty()) LinkButton(say("Another person"), onWhom)
        }
    }
}

/** The tasks made out of what was said. Nobody gets one before the button at the end is pressed. */
@Composable
internal fun ProposedPage(desk: HeadDesk, page: HeadPage.Proposed) {
    val got = answer(desk, askVoice(page.id))
    val voice = got.data as? HeadVoice
    val list = answer(desk, ASK_TASKS)
    val all = list.data as? HeadTasks
    // What could not be brought: both are needed here.
    val lost = (if (voice == null) got.error else null) ?: if (all == null) list.error else null
    val ahead = answer(desk, ASK_AHEAD).data as? HeadAhead
    val busy by desk.busy.collectAsStateWithLifecycle()
    var drafts by rememberSaveable(stateSaver = draftsSaver) { mutableStateOf(null) }
    var asking by remember { mutableStateOf(false) }
    // The one being changed; the number after the last: a new one.
    var open by rememberSaveable { mutableStateOf<Int?>(null) }
    var whom by rememberSaveable { mutableStateOf<Int?>(null) }
    var hear by rememberSaveable { mutableStateOf<Boolean?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val people = all?.people.orEmpty()

    fun propose() {
        problem = null
        asking = true
        desk.propose(page.id, {
            asking = false
            problem = it
        }) {
            asking = false
            drafts = it
        }
    }

    fun change(i: Int, one: Draft?) {
        val now = drafts ?: Drafts()
        val tasks = now.tasks.toMutableList()
        if (one == null) tasks.removeAt(i) else if (i < tasks.size) tasks[i] = one else tasks += one
        drafts = now.copy(tasks = tasks)
    }
    LaunchedEffect(voice != null && !got.loading) {
        if (voice == null || got.loading || drafts != null || voice.given) return@LaunchedEffect
        if (voice.drafts != null) drafts = voice.drafts else if (!asking && problem == null) propose()
    }
    BackHandler(enabled = open != null) { open = null }
    val tasks = drafts?.tasks.orEmpty().map { if (all == null) it else it.asOf(all.today, people.mapTo(HashSet()) { p -> p.id }) }
    Column(Modifier.fillMaxSize().imePadding()) {
        val i = open
        TopBar(if (i != null) say("Change the task") else say("Look over and give"), if (i == null) say("Made from your words") else null, onBack = { if (i != null) open = null else if (!busy) desk.back() })
        if (i != null && all != null) {
            TaskForm(all, ahead, remember(i) { tasks.getOrNull(i) ?: Draft(due = all.today, things = listOf("")) }, say("Keep it so"), false, null, more = {
                if (i < tasks.size) LinkButton(say("Leave this one out"), {
                    change(i, null)
                    open = null
                }, muted = true)
            }) {
                change(i, it)
                open = null
            }
            return@Column
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (asking || ((voice == null || all == null) && lost == null)) {
                Column(Modifier.fillMaxWidth().padding(vertical = 60.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    CircularProgressIndicator(Modifier.size(34.dp), strokeWidth = 3.dp)
                    if (asking) Text(say("Making tasks out of your words"), fontWeight = FontWeight.Bold, fontSize = 18.sp, textAlign = TextAlign.Center, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                }
                return@Column
            }
            if (voice?.given == true) return@Column Nothing(say("These tasks were given already."))
            if (lost != null) {
                ErrorText(lost)
                MainButton(say("Try again"), {
                    if (voice == null) desk.load(askVoice(page.id))
                    if (all == null) desk.load(ASK_TASKS)
                })
                if (all != null && drafts == null) QuietButton(say("Write the task myself"), { open = 0 }, Modifier.fillMaxWidth())
                return@Column
            }
            if (drafts == null) {
                ErrorText(problem)
                MainButton(say("Try again"), { propose() }, busy = busy, icon = AppIcons.Tasks)
                if (all != null) QuietButton(say("Write the task myself"), { open = 0 }, Modifier.fillMaxWidth())
                return@Column
            }
            if (tasks.isEmpty()) Nothing(say("No task was found in your words."), AppIcons.Tasks)
            tasks.forEachIndexed { n, one -> DraftCard(one, people, ahead, { open = n }, { whom = n }) { change(n, it) } }
            drafts?.rest?.takeIf { it.isNotEmpty() }?.let { Tip(say("Not made into a task: {0}", it.joinToString(" … ")), mark = "!", tint = toneInk("y")) }
            QuietButton(say("Add one more"), { open = tasks.size }, Modifier.fillMaxWidth())
            if (tasks.isNotEmpty()) {
                // All of it is for one person: then nobody hears what was said to another.
                val alone = tasks.all { it.people.size == 1 && it.people == tasks[0].people }
                val on = hear ?: alone
                Card(padding = 0) { Switched(say("Let them hear your voice"), if (alone) say("They hear the whole recording.") else say("Each of them hears the whole recording, also what is for others."), on) { hear = it } }
                ErrorText(problem)
                MainButton(if (tasks.size == 1) say("Give the task") else say("Give {0} tasks", tasks.size), {
                    problem = if (tasks.all { it.whole }) null else say("Choose the person and the day where they are missing.")
                    if (problem == null) desk.send("give-tasks", giving(tasks, page.id, on), { problem = it }) { desk.turnTo(HeadPage.Tasks) }
                }, busy = busy, icon = AppIcons.Check)
                Text(say("Nobody hears of them until you press this."), color = c.onSurfaceVariant, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
            LinkButton(say("Make them again from your words"), { propose() }, enabled = !busy, muted = true)
        }
    }
    whom?.let { n ->
        val one = tasks.getOrNull(n) ?: return@let
        WhomDialog(people, one.people, { whom = null }) {
            change(n, one.copy(people = it, who = ""))
            whom = null
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DraftCard(one: Draft, people: List<HeadTasks.Whom>, ahead: HeadAhead?, onOpen: () -> Unit, onWhom: () -> Unit, onChange: (Draft) -> Unit) {
    val c = MaterialTheme.colorScheme
    val chosen = people.filter { it.id in one.people }
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(one.title, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 23.sp, modifier = Modifier.weight(1f))
            SoftIcon(AppIcons.Pen, say("Change the task") + ": " + one.title, onClick = onOpen)
        }
        FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill(AppIcons.Person, if (chosen.isEmpty()) say("Choose the person") else namesOf(chosen), chosen.isEmpty(), onWhom)
            Pill(AppIcons.Calendar, if (one.due.isEmpty()) say("Choose the day") else briefDay(one.due) + byHour(one.at), one.due.isEmpty(), onOpen)
            if (one.photo) Pill(AppIcons.Camera, say("Photo"), false, onOpen)
            if (one.weekly) Pill(AppIcons.Clock, say("Every week"), false, onOpen)
        }
        if (chosen.isEmpty() && one.who.isNotEmpty()) Text(say("You said {0}. Nobody on the list is that for sure.", one.who), color = c.error, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 10.dp))
        if (one.things.isNotEmpty()) Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            one.things.forEach {
                Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text("•", color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 21.sp)
                    Text(it, fontSize = 15.sp, lineHeight = 21.sp)
                }
            }
        }
        NoSignIn(chosen)
        if (ahead != null) Column(Modifier.padding(top = 10.dp)) { Clash(one, ahead, people, { onChange(one.copy(due = it)) }, onWhom) }
    }
}

@Composable
private fun Pill(icon: ImageVector, text: String, missing: Boolean, onPress: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ink = if (missing) c.error else c.onSurface
    Row(
        Modifier.clip(RoundedCornerShape(12.dp)).background(if (missing) c.error.copy(alpha = 0.10f) else c.surfaceVariant).clickable(role = Role.Button, onClick = onPress).heightIn(min = 44.dp).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(17.dp), tint = if (missing) c.error else c.primary)
        Text(text, color = ink, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 18.sp)
    }
}

@Composable
internal fun Named(text: String) = Text(text, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.padding(bottom = 6.dp))

@Composable
private fun Switched(name: String, more: String, on: Boolean, onTurn: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().toggleable(on, role = Role.Checkbox, onValueChange = onTurn).padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(name, fontWeight = FontWeight.SemiBold, fontSize = 15.5.sp, lineHeight = 20.sp)
        Text(more, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
    }
    Checkbox(on, null)
}

@Composable
private fun WhomDialog(people: List<HeadTasks.Whom>, chosen: List<String>, onClose: () -> Unit, onPick: (List<String>) -> Unit) {
    var now by rememberSaveable { mutableStateOf(ArrayList(chosen)) }
    @Composable
    fun Line(name: String, on: Boolean, onTurn: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth().toggleable(on, role = Role.Checkbox, onValueChange = onTurn).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(on, null)
        Text(name, fontSize = 16.sp, lineHeight = 20.sp, modifier = Modifier.padding(start = 12.dp))
    }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(say("For whom"), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                if (people.size > 1) {
                    Line(say("Everyone"), people.all { it.id in now }) { now = if (it) ArrayList(people.map { p -> p.id }) else arrayListOf() }
                    Rule()
                }
                people.forEach { one -> Line(one.name, one.id in now) { now = ArrayList(if (it) now + one.id else now - one.id) } }
            }
        },
        confirmButton = { LinkButton(say("Choose"), { onPick(now) }, enabled = now.isNotEmpty()) },
        dismissButton = { LinkButton(say("Cancel"), onClose, muted = true) },
    )
}
