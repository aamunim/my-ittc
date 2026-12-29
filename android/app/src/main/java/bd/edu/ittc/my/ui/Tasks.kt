package bd.edu.ittc.my.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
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
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_MY_TASKS
import bd.edu.ittc.my.head.ASK_TASKS
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadTask
import bd.edu.ittc.my.head.HeadTasks
import bd.edu.ittc.my.head.HeadWork
import bd.edu.ittc.my.head.askMyTask
import bd.edu.ittc.my.head.askTask
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.say
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Tasks of staff attendance: given and checked by the principal, done by the staff.

private const val THINGS = 20
private const val PHOTOS = 5

private fun of(id: Long, vararg more: Pair<String, JsonPrimitive>) = JsonObject(mapOf("id" to JsonPrimitive(id)) + more)

private fun lateWords(days: Int) = if (days == 1) say("1 day late") else say("{0} days late", days)

private fun tickedWords(task: HeadTask) = if (task.things == 0) null else say("{0} of {1} ticked", task.ticked, task.things)

private fun photoWords(many: Int) = if (many == 0) null else if (many == 1) say("1 photo") else say("{0} photos", many)

/** The mark at the end of a task's row. */
@Composable
private fun DueTag(task: HeadTask, today: String, mine: Boolean) {
    val c = MaterialTheme.colorScheme
    when {
        task.state == "sent" -> if (mine) Tag(say("Sent"), c.primary) else Tag(say("Check"), c.primary)
        task.state == "done" -> if (task.late > 0) Tag(lateWords(task.late), toneInk("y")) else Tag(say("On time"), toneInk("g"))
        mine && task.state == "back" -> Tag(say("Do again"), c.error)
        task.late > 0 -> Tag(lateWords(task.late), c.error)
        task.due == today -> Tag(say("Today"), toneInk("y"))
        else -> Tag(briefDay(task.due), c.onSurfaceVariant)
    }
}

/** How far it is: a piece for each thing. */
@Composable
internal fun Steps(done: Int, all: Int, ink: Color, modifier: Modifier = Modifier) = Row(modifier.padding(top = 5.dp).fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
    val off = MaterialTheme.colorScheme.outlineVariant
    repeat(all) { Box(Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(3.dp)).background(if (it < done) ink else off)) }
}

/** One of a list. [person]: whose it is, for the principal. */
@Composable
internal fun TaskRow(task: HeadTask, today: String, mine: Boolean, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val more = when {
        mine && task.state == "back" -> task.answer.ifEmpty { say("Sent back by the principal") }
        mine && task.state != "done" && task.state != "sent" -> when {
            task.things == 0 -> null
            task.ticked == 0 -> say("Not begun")
            task.things - task.ticked == 0 -> say("All ticked, not sent yet")
            task.things - task.ticked == 1 -> say("1 thing left")
            else -> say("{0} things left", task.things - task.ticked)
        }
        else -> listOfNotNull(
            task.name.ifEmpty { null },
            tickedWords(task),
            photoWords(task.photos),
            say("with a comment").takeIf { task.hasComment && task.state == "sent" },
            say("due {0}", briefDay(task.due)).takeIf { task.late > 0 && task.state != "done" },
            say("every week").takeIf { task.weekly },
            (if (task.backs == 1) say("sent back once") else say("sent back {0} times", task.backs)).takeIf { task.backs > 0 && task.state != "done" },
        ).joinToString(", ").ifEmpty { null }
    }
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).heightIn(min = 62.dp).padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (!mine) Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(c.primaryContainer), contentAlignment = Alignment.Center) { Text(initials(task.name), color = c.onPrimaryContainer, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(task.title, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
            if (more != null) Text(more, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
            if (task.things > 1 && (task.state == "open" || task.state == "back")) Steps(task.ticked, task.things, if (task.late > 0) c.error else c.primary)
        }
        DueTag(task, today, mine)
    }
}

@Composable
internal fun TaskCard(title: String, tasks: List<HeadTask>, today: String, mine: Boolean, onOpen: (HeadTask) -> Unit) {
    if (tasks.isEmpty()) return
    Heading(title)
    Card(padding = 0) {
        tasks.forEachIndexed { i, one ->
            if (i > 0) Rule()
            TaskRow(one, today, mine) { onOpen(one) }
        }
    }
}

// The principal's.

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TasksPage(desk: HeadDesk) {
    val got = answer(desk, ASK_TASKS)
    val all = got.data as? HeadTasks
    var show by rememberSaveable { mutableStateOf("day") }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Tasks"), all?.let { say("{0} going on, {1} to check", it.tasks.count { t -> t.state == "open" || t.state == "back" }, it.tasks.count { t -> t.state == "sent" }) }) {
            if (all != null && all.people.isNotEmpty()) SoftIcon(AppIcons.Plus, say("Give a task")) { desk.go(HeadPage.NewTask(all.today)) }
        }
        HeadBody(got, { desk.load(ASK_TASKS) }) {
            if (all == null) return@HeadBody
            Part {
                Spacer(Modifier.height(16.dp))
                if (all.people.isEmpty()) return@Part Nothing(say("Nobody is on the list yet. Add the staff with their numbers on the device."), AppIcons.Person)
                if (all.tasks.isEmpty()) {
                    Nothing(say("No task is given yet."), AppIcons.Tasks)
                    Spacer(Modifier.height(14.dp))
                    return@Part MainButton(say("Give a task"), { desk.go(HeadPage.NewTask(all.today)) }, icon = AppIcons.Plus)
                }
                val check = all.tasks.filter { it.state == "sent" }
                val doing = all.tasks.filter { it.state == "open" || it.state == "back" }
                val late = doing.filter { it.late > 0 }
                FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("day" to say("By day"), "person" to say("By person"), "done" to say("Finished")).forEach { (key, name) -> Chip(name, key == show) { show = key } }
                }
                val groups = when (show) {
                    "done" -> listOf(say("Finished in the last 30 days") to all.tasks.filter { it.state == "done" }.reversed())
                    "person" -> all.tasks.filter { it.state != "done" }.groupBy { it.person }.values.sortedBy { it[0].name }.map { it[0].name to it }
                    else -> {
                        val rest = doing - late.toSet()
                        val week = LocalDate.parse(all.today).plusDays(7).toString()
                        listOf(
                            say("Done, for you to check") to check, say("Late") to late, say("Today") to rest.filter { it.due <= all.today },
                            say("In the next 7 days") to rest.filter { it.due > all.today && it.due <= week }, say("Later") to rest.filter { it.due > week },
                        )
                    }
                }.filter { it.second.isNotEmpty() }
                if (groups.isEmpty()) {
                    Spacer(Modifier.height(16.dp))
                    Nothing(say("Nothing here now."))
                }
                groups.forEach { (name, tasks) -> TaskCard(name, tasks, all.today, false) { desk.go(HeadPage.Task(it.id, it.title)) } }
            }
        }
    }
}

@Composable
internal fun NewTaskPage(desk: HeadDesk, page: HeadPage.NewTask) {
    val people = (answer(desk, ASK_TASKS).data as? HeadTasks)?.people.orEmpty()
    val busy by desk.busy.collectAsStateWithLifecycle()
    var title by rememberSaveable { mutableStateOf("") }
    var things by rememberSaveable { mutableStateOf(arrayListOf("", "")) }
    var whom by rememberSaveable { mutableStateOf(listOfNotNull(page.whom).toCollection(ArrayList())) }
    var due by rememberSaveable { mutableStateOf(page.today) }
    var photo by rememberSaveable { mutableStateOf(false) }
    var weekly by rememberSaveable { mutableStateOf(false) }
    var choosing by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val chosen = people.filter { it.id in whom }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("Give a task"), onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Words(say("Task"), title, { title = it }, most = 150, single = true)
            Column {
                Named(say("Things to do"))
                Card(padding = 0) {
                    things.forEachIndexed { i, text ->
                        val name = say("Thing {0}", i + 1)
                        Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(digits("${i + 1}"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.widthIn(min = 22.dp))
                            BasicTextField(
                                text, { new -> things = ArrayList(things).also { it[i] = new.take(200) } },
                                Modifier.weight(1f).padding(vertical = 8.dp).semantics { contentDescription = name },
                                textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontSize = 15.5.sp, lineHeight = 21.sp),
                                cursorBrush = SolidColor(c.primary),
                                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                            )
                        }
                        Rule()
                    }
                    if (things.size < THINGS) Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { things = ArrayList(things + "") }.heightIn(min = 50.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(AppIcons.Plus, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
                        Text(say("Add one more"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }
                }
            }
            Column {
                Named(say("For whom"))
                Card(padding = 0) {
                    SettingRow(
                        if (chosen.isEmpty()) say("Choose") else chosen.take(3).joinToString(", ") { it.name } + if (chosen.size > 3) " +${digits("${chosen.size - 3}")}" else "",
                        if (chosen.isEmpty()) null else if (chosen.size == 1) say("1 person") else say("{0} people", chosen.size),
                    ) { choosing = true }
                }
                val without = chosen.filter { !it.signsIn }
                if (without.isNotEmpty()) Text(say("No sign-in yet, so they will not see it in the app: {0}", without.joinToString(", ") { it.name }), color = toneInk("y"), fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp))
            }
            DayField(say("To be done by"), due, { due = it })
            Card(padding = 0) {
                Switched(say("A photo is needed"), say("It can't be sent without one"), photo) { photo = it }
                Rule()
                Switched(say("Again every week"), say("The next one comes by itself"), weekly) { weekly = it }
            }
            ErrorText(problem)
            MainButton(say("Give the task"), {
                problem = when {
                    title.isBlank() -> say("Write what the task is.")
                    chosen.isEmpty() -> say("Choose for whom it is.")
                    due < page.today -> say("Choose today or a later day.")
                    else -> null
                }
                if (problem == null) desk.send(
                    "give-task",
                    JsonObject(
                        mapOf(
                            "people" to JsonArray(chosen.map { JsonPrimitive(it.id) }), "title" to JsonPrimitive(title.trim()),
                            "things" to JsonArray(things.map { it.trim() }.filter { it.isNotEmpty() }.map { JsonPrimitive(it) }),
                            "due" to JsonPrimitive(due), "photo" to JsonPrimitive(photo), "weekly" to JsonPrimitive(weekly),
                        ),
                    ),
                    { problem = it }, desk::back,
                )
            }, busy = busy, icon = AppIcons.Check)
        }
    }
    if (choosing) WhomDialog(people, whom, { choosing = false }) {
        whom = ArrayList(it)
        choosing = false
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

/** When it was sent, or is due. */
private fun whenWords(one: HeadWork): String {
    val sent = one.sentAt
    return if (sent != null && (one.state == "sent" || one.state == "done")) {
        if (sent.startsWith(one.today)) say("Sent today at {0}", clock(sent.substringAfter('T'))) else say("Sent {0} at {1}", briefDay(sent.take(10)), clock(sent.substringAfter('T')))
    } else if (one.due == one.today) say("Due today") else say("Due {0}", briefDay(one.due))
}

/** The principal looks at one: approves it or sends it back once it is sent. */
@Composable
internal fun TaskPage(desk: HeadDesk, page: HeadPage.Task) {
    val ask = askTask(page.id)
    val got = answer(desk, ask)
    val one = got.data as? HeadWork
    val busy by desk.busy.collectAsStateWithLifecycle()
    var why by rememberSaveable { mutableStateOf("") }
    var sure by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    fun answerIt(ok: Boolean) {
        problem = null
        desk.send("answer-task", of(page.id, "ok" to JsonPrimitive(ok), "why" to JsonPrimitive(why.trim())), { problem = it }, desk::back)
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(page.title, one?.name, onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ask) }, form = true) {
            if (one == null) return@HeadBody
            Part {
                Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(listOfNotNull(whenWords(one), say("every week").takeIf { one.weekly }).joinToString(", "), fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                    if (one.late > 0) Tag(lateWords(one.late), if (one.state == "done" || one.state == "sent") toneInk("y") else c.error)
                    else if (one.state == "sent" || one.state == "done") Tag(say("On time"), toneInk("g"))
                    else if (one.state == "back") Tag(say("Sent back"), c.error)
                }
                Told(one, say("You said"))
                Pictures(desk, one)
                if (one.list.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    Card(padding = 0) {
                        one.list.forEachIndexed { i, it ->
                            if (i > 0) Rule()
                            val state = if (it.done) say("Ticked") else say("Not ticked")
                            Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.heightIn(min = 48.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Icon(if (it.done) AppIcons.Check else AppIcons.Minus, contentDescription = state, Modifier.size(20.dp), tint = if (it.done) toneInk("g") else c.onSurfaceVariant)
                                Text(it.text, fontSize = 15.5.sp, lineHeight = 20.sp)
                            }
                        }
                    }
                }
                Comment(one)
                ErrorText(problem)
                if (one.state == "sent") {
                    Spacer(Modifier.height(18.dp))
                    Words(say("Your answer (if any)"), why, { why = it }, lines = 2, most = 300)
                    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        SoftButton(say("Send back"), Modifier.weight(1f), enabled = !busy) { answerIt(false) }
                        SoftButton(say("Good, finished"), Modifier.weight(1f), strong = true, enabled = !busy) { answerIt(true) }
                    }
                }
                Column(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (one.weekly) LinkButton(say("Stop it coming every week"), { sure = "week" }, enabled = !busy)
                    LinkButton(say("Delete this task"), { sure = "gone" }, enabled = !busy, muted = true)
                }
            }
        }
    }
    when (sure) {
        "week" -> Certain(say("This one stays, but no new one comes next week."), say("Stop"), { sure = "" }) {
            problem = null
            desk.send("end-weekly", of(page.id), { problem = it }) { desk.load(ask) }
        }
        "gone" -> Certain(say("Delete this task with its photos and comment? It cannot be brought back."), say("Delete"), { sure = "" }) {
            problem = null
            desk.send("remove-task", of(page.id), { problem = it }, desk::back)
        }
    }
}

/** What the principal answered. */
@Composable
private fun Told(one: HeadWork, by: String) {
    if (one.answer.isEmpty() || one.state == "sent") return
    Spacer(Modifier.height(12.dp))
    Tip("$by: ${one.answer}", mark = if (one.state == "back") "!" else "i", tint = if (one.state == "back") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
}

@Composable
private fun Pictures(desk: HeadDesk, one: HeadWork) {
    if (one.pictures.isNotEmpty()) {
        Heading(if (one.pictures.size == 1) say("Photo") else say("Photos"))
        if (one.pictures.size == 1) Shot(desk, one.pictures[0], Modifier.fillMaxWidth().height(230.dp)) else Pairs(one.pictures.map<String, @Composable (Modifier) -> Unit> { id -> { m -> Shot(desk, id, m) } })
    }
}

@Composable
private fun Comment(one: HeadWork) {
    if (one.comment.isNotEmpty()) {
        Heading(say("Comment"))
        Card { Text(one.comment, fontSize = 15.5.sp, lineHeight = 21.sp) }
    }
}

/** Two beside each other, line after line. */
@Composable
private fun Pairs(cells: List<@Composable (Modifier) -> Unit>) = Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
    cells.chunked(2).forEach { line ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            line.forEach { cell -> Box(Modifier.weight(1f)) { cell(Modifier.fillMaxWidth().height(150.dp)) } }
            if (line.size == 1) Spacer(Modifier.weight(1f))
        }
    }
}

/** A photo of a task; pressed, it fills the screen. [onOut]: it may still be taken away. */
@Composable
private fun Shot(desk: HeadDesk, id: String, modifier: Modifier, onOut: (() -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    var turn by remember { mutableIntStateOf(0) }
    var picture by remember(id) { mutableStateOf<ImageBitmap?>(null) }
    var failed by remember(id) { mutableStateOf(false) }
    var large by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(id, turn) {
        failed = false
        val bytes = desk.picture(id)
        picture = bytes?.let { withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() } }
        failed = picture == null
    }
    val name = say("Photo")
    val again = say("The photo did not come. Press to try again.")
    Box(modifier.clip(Soft).background(c.surfaceVariant).clickable(enabled = picture != null || failed, role = Role.Button) { if (failed) turn++ else large = true }.semantics { contentDescription = if (failed) again else name }, contentAlignment = Alignment.Center) {
        val shown = picture
        when {
            shown != null -> Image(shown, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            failed -> Text(again, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(12.dp))
            else -> CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 3.dp)
        }
        if (onOut != null) Box(Modifier.align(Alignment.TopEnd).padding(4.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f))) { RoundIcon(AppIcons.Cross, say("Remove the picture"), onOut) }
    }
    val shown = picture
    if (large && shown != null) Large(shown) { large = false }
}

/** A photo over the whole screen, larger with two fingers. */
@Composable
private fun Large(picture: ImageBitmap, onClose: () -> Unit) {
    var zoom by remember { mutableFloatStateOf(1f) }
    var at by remember { mutableStateOf(Offset.Zero) }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black).clipToBounds()) {
            val fingers = rememberTransformableState { by, pan, _ ->
                zoom = (zoom * by).coerceIn(1f, 5f)
                val most = Offset(picture.width.toFloat(), picture.height.toFloat()) * (zoom - 1f)
                at = Offset((at.x + pan.x).coerceIn(-most.x, most.x), (at.y + pan.y).coerceIn(-most.y, most.y))
            }
            Image(
                picture, contentDescription = say("Photo"), contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize().transformable(fingers).graphicsLayer(scaleX = zoom, scaleY = zoom, translationX = at.x, translationY = at.y),
            )
            Box(Modifier.statusBarsPadding().padding(12.dp)) { RoundIcon(AppIcons.Cross, say("Close"), onClose) }
        }
    }
}

// The staff's.

@Composable
internal fun MyTasksPage(desk: HeadDesk) {
    val got = answer(desk, ASK_MY_TASKS)
    val all = got.data as? HeadTasks
    Column(Modifier.fillMaxSize()) {
        TopBar(say("My tasks"))
        HeadBody(got, { desk.load(ASK_MY_TASKS) }) {
            if (all == null) return@HeadBody
            Part {
                if (all.tasks.isEmpty()) {
                    Spacer(Modifier.height(18.dp))
                    return@Part Nothing(say("No task for you now."), AppIcons.Tasks)
                }
                fun of(state: String) = all.tasks.filter { it.state == state }
                listOf(
                    say("Came back to me") to of("back"), say("To do") to of("open"), say("Sent, waiting for the principal") to of("sent"),
                    say("Approved in the last 30 days") to of("done").reversed(),
                ).forEach { (name, tasks) -> TaskCard(name, tasks, all.today, true) { desk.go(HeadPage.MyTask(it.id, it.title)) } }
            }
        }
    }
}

/** One's own task: ticked, photographed and sent. */
@Composable
internal fun MyTaskPage(desk: HeadDesk, page: HeadPage.MyTask) {
    val ask = askMyTask(page.id)
    val got = answer(desk, ask)
    val one = got.data as? HeadWork
    val busy by desk.busy.collectAsStateWithLifecycle()
    // Shown at once; the server hears of them one after the other.
    val ticks = remember { mutableStateMapOf<Long, Boolean>() }
    var words by rememberSaveable { mutableStateOf<String?>(null) }
    var out by rememberSaveable { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(page.title, one?.let { listOf(say("From the principal"), whenWords(it)).joinToString(". ") }, onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ask) }, form = true) {
            if (one == null) return@HeadBody
            val open = one.state == "open" || one.state == "back"
            Part {
                Told(one, say("The principal said"))
                val left = one.list.count { !(ticks[it.id] ?: it.done) }
                if (one.list.isNotEmpty()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) { Heading(say("Things to do")) }
                        Text(say("{0} of {1}", one.list.size - left, one.list.size), color = c.onSurfaceVariant, fontSize = 14.5.sp, modifier = Modifier.padding(top = 18.dp))
                    }
                    Card(padding = 0) {
                        one.list.forEachIndexed { i, it ->
                            if (i > 0) Rule()
                            val on = ticks[it.id] ?: it.done
                            Row(
                                Modifier.fillMaxWidth().toggleable(on, enabled = open && !busy, role = Role.Checkbox) { now ->
                                    problem = null
                                    ticks[it.id] = now
                                    desk.tick(it.id, now) { wrong ->
                                        ticks.remove(it.id)
                                        problem = wrong
                                    }
                                }.heightIn(min = 52.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Checkbox(on, null, enabled = open)
                                Text(it.text, fontSize = 15.5.sp, lineHeight = 20.sp)
                            }
                        }
                    }
                }
                if (!open) {
                    Pictures(desk, one)
                    Comment(one)
                    return@Part
                }
                Heading(if (one.photo) say("Photo (needed)") else say("Photo (if any)"))
                val cells = one.pictures.map<String, @Composable (Modifier) -> Unit> { id -> { m -> Shot(desk, id, m) { if (!busy) out = id } } }
                Pairs(if (one.pictures.size < PHOTOS) cells + { m -> AddPhoto(desk, page.id, busy, m, { problem = it }) { desk.load(ask) } } else cells)
                Spacer(Modifier.height(18.dp))
                Words(say("Comment (if any)"), words ?: one.comment, { words = it }, lines = 3, most = 1000)
                Spacer(Modifier.height(14.dp))
                ErrorText(problem)
                val wait = when {
                    left == 1 && one.list.size == 1 -> say("Tick it to send the task.")
                    left > 0 -> say("Tick all {0} to send it.", one.list.size)
                    one.photo && one.pictures.isEmpty() -> say("Add a photo to send it.")
                    else -> null
                }
                SoftButton(say("Send to the principal"), Modifier.fillMaxWidth(), strong = true, enabled = wait == null && !busy) {
                    problem = null
                    desk.send("my-send-task", of(page.id, "comment" to JsonPrimitive((words ?: one.comment).trim())), {
                        problem = it
                        desk.load(ask)
                    }, desk::back)
                }
                if (wait != null) Text(wait, color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }
    out?.let { id ->
        Certain(say("Remove this photo?"), say("Remove"), { out = null }) {
            problem = null
            desk.send("my-remove-photo", JsonObject(mapOf("photo" to JsonPrimitive(id))), { problem = it }) { desk.load(ask) }
        }
    }
}

/** Takes one, or chooses one from the phone; it is made small before it is sent. */
@Composable
private fun AddPhoto(desk: HeadDesk, task: Long, busy: Boolean, modifier: Modifier, failed: (String?) -> Unit, done: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    var making by remember { mutableStateOf(false) }
    var asking by rememberSaveable { mutableStateOf(false) }
    var shot by rememberSaveable { mutableStateOf<String?>(null) }

    fun take(from: Uri) {
        failed(null)
        scope.launch {
            making = true
            val file = files.page(from)
            val jpeg = file?.takeIf { it.extension != "pdf" }?.let { withContext(Dispatchers.Default) { smallJpeg(it) } }
            file?.delete()
            making = false
            if (jpeg == null) failed(say("This is not a picture this phone can read.")) else desk.addPhoto(task, jpeg, failed, done)
        }
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val picture = shot?.let(::File)
        shot = null
        if (taken && picture != null && picture.length() > 0) take(files.address(picture))
    }
    val chooser = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(::take) }
    Column(
        modifier.clip(Soft).background(c.surface).border(1.dp, c.outline, Soft).clickable(enabled = !busy && !making, role = Role.Button) { asking = true }.padding(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
    ) {
        if (making || busy) CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 3.dp) else Icon(AppIcons.Camera, contentDescription = null, Modifier.size(26.dp), tint = c.primary)
        Text(say("Add a photo"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp, textAlign = TextAlign.Center)
    }
    if (asking) AlertDialog(
        onDismissRequest = { asking = false },
        title = { Text(say("Add a photo"), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SoftButton(say("Take a photo"), Modifier.fillMaxWidth(), strong = true) {
                    asking = false
                    val place = files.newShot()
                    shot = place.path
                    runCatching { camera.launch(files.address(place)) }.onFailure { failed(say("This phone has no app that opens it.")) }
                }
                SoftButton(say("From gallery"), Modifier.fillMaxWidth()) {
                    asking = false
                    runCatching { chooser.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }.onFailure { failed(say("This phone has no app that opens it.")) }
                }
            }
        },
        confirmButton = { LinkButton(say("Cancel"), { asking = false }, muted = true) },
    )
}

/** Well under the megabyte the server takes. */
private fun smallJpeg(file: File): ByteArray? {
    val picture = readPicture(file, 1600) ?: return null
    for (quality in listOf(80, 65, 50, 35)) {
        val bytes = ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, quality, it) }.toByteArray()
        if (bytes.size <= 900_000) return bytes
    }
    return null
}
