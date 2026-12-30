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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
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
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_MY_TASKS
import bd.edu.ittc.my.head.ASK_TASKS
import bd.edu.ittc.my.head.ASK_VOICES
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadTask
import bd.edu.ittc.my.head.HeadTasks
import bd.edu.ittc.my.head.HeadVoices
import bd.edu.ittc.my.head.HeadWork
import bd.edu.ittc.my.head.MoreTime
import bd.edu.ittc.my.head.askMyTask
import bd.edu.ittc.my.head.askTask
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.weekdayInShort
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Tasks of staff attendance: given and checked by the principal, done by the staff.

private const val THINGS = 20
private const val PHOTOS = 5

private fun of(id: Long, vararg more: Pair<String, JsonPrimitive>) = JsonObject(mapOf("id" to JsonPrimitive(id)) + more)

/** ", 12:00 PM", or nothing. */
internal fun byHour(at: String?) = if (at.isNullOrEmpty()) "" else ", " + clock(at)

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
        task.due == today -> Tag(say("Today") + byHour(task.at), toneInk("y"))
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
            say("asks for more time").takeIf { task.more?.state == "asked" },
            (if (task.backs == 1) say("sent back once") else say("sent back {0} times", task.backs)).takeIf { task.backs > 0 && task.state != "done" },
        ).joinToString(", ").ifEmpty { null }
    }
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).heightIn(min = 62.dp).padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (!mine) Face(task.name, HereFill, Modifier.size(42.dp))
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

/** Something that was said and not given yet. */
@Composable
private fun WaitingVoice(one: HeadVoices.One, today: String, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val day = one.madeAt.take(10)
    Row(
        Modifier.padding(bottom = 10.dp).fillMaxWidth().clip(Soft).background(c.primaryContainer).clickable(role = Role.Button, onClick = onOpen).heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(AppIcons.Mic, contentDescription = null, Modifier.size(22.dp), tint = c.onPrimaryContainer)
        Column(Modifier.weight(1f)) {
            Text(say("Said, not given yet"), color = c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Text((if (day == today) say("Today") else briefDay(day)) + ", " + clock(one.madeAt.drop(11)) + if (one.text.isEmpty()) "" else ": " + one.text, color = c.onPrimaryContainer, fontSize = 13.5.sp, lineHeight = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = c.onPrimaryContainer)
    }
}

@Composable
internal fun TasksPage(desk: HeadDesk) {
    val got = answer(desk, ASK_TASKS)
    val all = got.data as? HeadTasks
    val voices = (answer(desk, ASK_VOICES).data as? HeadVoices)?.voices.orEmpty()
    var show by rememberSaveable { mutableStateOf("day") }
    var only by rememberSaveable { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Tasks"), all?.let { say("{0} going on, {1} to check", it.tasks.count { t -> t.state == "open" || t.state == "back" }, it.tasks.count { t -> t.state == "sent" }) }) {
            if (all != null && all.people.isNotEmpty()) SoftIcon(AppIcons.Plus, say("Give a task")) { desk.go(HeadPage.NewTask(all.today)) }
        }
        HeadBody(got, { desk.load(ASK_TASKS) }) {
            if (all == null) return@HeadBody
            Part {
                Spacer(Modifier.height(16.dp))
                if (all.people.isEmpty()) return@Part Nothing(say("Nobody is on the list yet. Add the staff with their numbers on the device."), AppIcons.Person)
                voices.forEach { WaitingVoice(it, all.today) { desk.go(HeadPage.Said(it.id)) } }
                if (all.tasks.isEmpty()) {
                    Nothing(say("No task is given yet."), AppIcons.Tasks)
                    Spacer(Modifier.height(14.dp))
                    return@Part MainButton(say("Give a task"), { desk.go(HeadPage.NewTask(all.today)) }, icon = AppIcons.Plus)
                }
                val open = { it: HeadTask -> desk.go(HeadPage.Task(it.id, it.title)) }
                Segments(listOf("day" to say("Days"), "person" to say("People"), "done" to say("Finished")), show) { show = it }
                val doing = all.tasks.filter { it.state == "open" || it.state == "back" }
                val chosen = only?.takeIf { show == "day" }
                if (show == "day") {
                    Week(all.today, doing, chosen) { only = if (it == only) null else it }
                    if (chosen == null) SentCards(desk, all.tasks.filter { it.state == "sent" }, open)
                }
                val late = doing.filter { it.late > 0 }
                val groups = when {
                    show == "done" -> listOf(say("Finished in the last 30 days") to all.tasks.filter { it.state == "done" }.reversed())
                    show == "person" -> all.tasks.filter { it.state != "done" }.groupBy { it.person }.values.sortedBy { it[0].name }.map { it[0].name to it }
                    chosen != null -> listOf(briefDay(chosen) to doing.filter { it.due == chosen })
                    else -> {
                        val rest = doing - late.toSet()
                        val week = LocalDate.parse(all.today).plusDays(7).toString()
                        listOf(
                            say("Late") to late, say("Today") to rest.filter { it.due <= all.today },
                            say("In the next 7 days") to rest.filter { it.due > all.today && it.due <= week }, say("Later") to rest.filter { it.due > week },
                        )
                    }
                }.filter { it.second.isNotEmpty() }
                if (groups.isEmpty() && (show != "day" || chosen != null || all.tasks.none { it.state == "sent" })) {
                    Spacer(Modifier.height(16.dp))
                    Nothing(if (chosen != null) say("No task is due on {0}.", briefDay(chosen)) else say("Nothing here now."))
                }
                groups.forEach { (name, tasks) -> TaskCard(name, tasks, all.today, false, open) }
            }
        }
    }
}

private const val DOTS = 3

/** The week with today in it, a dot for each task due on a day; pressed, only that day's are shown. */
@Composable
private fun Week(today: String, doing: List<HeadTask>, on: String?, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val now = LocalDate.parse(today)
    val first = now.minusDays(now.dayOfWeek.value % 7L)
    Row(Modifier.padding(top = 12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        repeat(7) { i ->
            val day = first.plusDays(i.toLong()).toString()
            val due = doing.filter { it.due == day }
            val chosen = day == on
            val ink = if (chosen) c.onPrimary else if (day == today) c.onPrimaryContainer else c.onSurface
            val about = briefDay(day) + ", " + if (due.size == 1) say("1 task") else say("{0} tasks", due.size)
            Column(
                Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(if (chosen) c.primary else if (day == today) c.primaryContainer else c.surface)
                    .selectable(chosen, role = Role.Button) { onPick(day) }.padding(vertical = 8.dp).clearAndSetSemantics {
                        contentDescription = about
                        selected = chosen
                    },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Fitting(weekdayInShort(i), TextStyle(color = if (chosen || day == today) ink else c.onSurfaceVariant, textAlign = TextAlign.Center), 1, 8, 12)
                Text(digits("${first.plusDays(i.toLong()).dayOfMonth}"), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, maxLines = 1)
                Row(Modifier.height(6.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    repeat(minOf(due.size, DOTS)) { Box(Modifier.size(6.dp).clip(CircleShape).background(if (chosen) c.onPrimary else if (due[it].late > 0) c.error else c.primary)) }
                }
            }
        }
    }
}

private const val SHOWN = 6

/** Finished ones to look at: two beside each other, with their photo or comment. */
@Composable
private fun SentCards(desk: HeadDesk, sent: List<HeadTask>, onOpen: (HeadTask) -> Unit) {
    if (sent.isEmpty()) return
    var more by rememberSaveable { mutableStateOf(false) }
    Heading(say("Done, for you to check"))
    val shown = if (more || sent.size <= SHOWN) sent else sent.take(SHOWN)
    // One alone, and with large letters, has the whole line.
    val across = if (sent.size == 1 || LocalDensity.current.fontScale > 1.4f) 1 else 2
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        shown.chunked(across).forEach { line ->
            Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                line.forEach { task -> SentCard(desk, task, Modifier.weight(1f).fillMaxHeight()) { onOpen(task) } }
                if (line.size < across) Spacer(Modifier.weight(1f))
            }
        }
        if (shown.size < sent.size) QuietButton(say("{0} more", sent.size - shown.size), { more = true })
    }
}

@Composable
private fun SentCard(desk: HeadDesk, task: HeadTask, modifier: Modifier, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val one = if (task.photos > 0 || task.hasComment) answer(desk, askTask(task.id)).data as? HeadWork else null
    val photo = one?.pictures?.firstOrNull()
    Column(modifier.clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft).clickable(role = Role.Button, onClick = onOpen)) {
        Box(Modifier.fillMaxWidth().height(104.dp).background(c.primaryContainer), contentAlignment = Alignment.Center) {
            when {
                photo != null -> Preview(desk, photo)
                one != null && one.comment.isNotEmpty() -> Text("“${one.comment}”", color = c.onPrimaryContainer, fontSize = 14.5.sp, lineHeight = 19.sp, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(12.dp))
                else -> Icon(AppIcons.Tasks, contentDescription = null, Modifier.size(30.dp), tint = c.onPrimaryContainer)
            }
            if (task.photos > 1) Text(digits("${task.photos}"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp).clip(RoundedCornerShape(8.dp)).background(Color.Black.copy(alpha = 0.6f)).padding(horizontal = 8.dp, vertical = 2.dp).clearAndSetSemantics { contentDescription = photoWords(task.photos).orEmpty() })
        }
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(task.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(task.name, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (task.late > 0) Text(lateWords(task.late), color = toneInk("y"), fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
        }
    }
}

/** A photo that only shows what is there; its page has it whole. */
@Composable
private fun Preview(desk: HeadDesk, id: String) {
    var picture by remember(id) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(id) { picture = desk.picture(id)?.let { withContext(Dispatchers.Default) { decode(it, PREVIEW) } } }
    val shown = picture
    if (shown != null) Image(shown, contentDescription = say("Photo"), Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
    else Icon(AppIcons.Picture, contentDescription = null, Modifier.size(28.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer)
}

private const val PREVIEW = 640

/** [least]: it may be made smaller, but not under this many dots across. */
private fun decode(bytes: ByteArray, least: Int): ImageBitmap? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    var by = 1
    while (minOf(size.outWidth, size.outHeight) / (by * 2) >= least) by *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = by })?.asImageBitmap()
}

/** When it was sent, or is due. */
private fun whenWords(one: HeadWork): String {
    val sent = one.sentAt
    return if (sent != null && (one.state == "sent" || one.state == "done")) {
        if (sent.startsWith(one.today)) say("Sent today at {0}", clock(sent.substringAfter('T'))) else say("Sent {0} at {1}", briefDay(sent.take(10)), clock(sent.substringAfter('T')))
    } else if (one.due == one.today) say("Due today") + byHour(one.at) else say("Due {0}", briefDay(one.due)) + byHour(one.at)
}

/** The principal looks at one: approves it or has it done again once it is sent, and goes on to the next that waits. */
@Composable
internal fun TaskPage(desk: HeadDesk, page: HeadPage.Task) {
    // Those answered here: the list may still have them for a moment.
    val done = remember { mutableStateListOf<Long>() }
    val rest = (answer(desk, ASK_TASKS).data as? HeadTasks)?.tasks.orEmpty().filter { it.state == "sent" && it.id != page.id && it.id !in done }
    key(page.id) {
        OneTask(desk, page, rest.size) {
            done += page.id
            val next = rest.firstOrNull() ?: return@OneTask desk.back()
            desk.load(ASK_TASKS)
            desk.swap(HeadPage.Task(next.id, next.title))
        }
    }
}

/** [rest]: how many more wait to be checked. */
@Composable
private fun OneTask(desk: HeadDesk, page: HeadPage.Task, rest: Int, onAnswered: () -> Unit) {
    val ask = askTask(page.id)
    val got = answer(desk, ask)
    val one = got.data as? HeadWork
    val busy by desk.busy.collectAsStateWithLifecycle()
    var why by rememberSaveable { mutableStateOf("") }
    var sure by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val sent = one?.state == "sent"
    fun answerIt(ok: Boolean) {
        problem = null
        desk.send("answer-task", of(page.id, "ok" to JsonPrimitive(ok), "why" to JsonPrimitive(why.trim())), { problem = it }, onAnswered)
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(one?.name?.ifEmpty { null } ?: page.title, if (!sent || rest == 0) null else if (rest == 1) say("1 more to check after this") else say("{0} more to check after this", rest), onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ask) }, Modifier.weight(1f)) {
            if (one == null) return@HeadBody
            val photo = one.pictures.firstOrNull()
            if (photo != null) Shot(desk, photo, Modifier.fillMaxWidth().height(270.dp), shape = RectangleShape)
            // The rest comes up over the photo's foot.
            Column(
                Modifier.fillMaxWidth().then(if (photo == null) Modifier else Modifier.offset(y = (-22).dp)).clip(if (photo == null) RectangleShape else RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(if (photo == null) pale else c.surface).padding(start = Edge, end = Edge, top = 20.dp, bottom = 16.dp),
            ) {
                Text(one.title.ifEmpty { page.title }, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 29.sp, modifier = Modifier.semantics { heading() })
                Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(listOfNotNull(whenWords(one), say("every week").takeIf { one.weekly }).joinToString(", "), color = c.onSurfaceVariant, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                    if (one.late > 0) Tag(lateWords(one.late), if (one.state == "done" || sent) toneInk("y") else c.error)
                    else if (sent || one.state == "done") Tag(say("On time"), toneInk("g"))
                    else if (one.state == "back") Tag(say("Sent back"), c.error)
                }
                if (one.pictures.size > 1) {
                    Spacer(Modifier.height(14.dp))
                    Pairs(one.pictures.drop(1).map<String, @Composable (Modifier) -> Unit> { id -> { m -> Shot(desk, id, m) } })
                }
                Told(one, say("You said"))
                if (one.said.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    Tip(say("In your words: {0}", one.said))
                }
                if (one.more?.state == "asked" && !sent && one.state != "done") {
                    Heading(say("Asks for more time"))
                    Card { AskedTime(desk, one.id, one.due, one.more) { desk.load(ask) } }
                }
                if (one.list.isNotEmpty()) Column(Modifier.padding(top = 14.dp)) {
                    one.list.forEach {
                        val state = if (it.done) say("Ticked") else say("Not ticked")
                        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.heightIn(min = 42.dp).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.size(26.dp).clip(CircleShape).background(if (it.done) Good else c.outlineVariant).semantics { contentDescription = state }, contentAlignment = Alignment.Center) {
                                Icon(if (it.done) AppIcons.Check else AppIcons.Minus, contentDescription = null, Modifier.size(16.dp), tint = if (it.done) Color.White else c.onSurfaceVariant)
                            }
                            Text(it.text, fontSize = 15.5.sp, lineHeight = 20.sp)
                        }
                    }
                }
                Comment(one)
                one.reply?.let { Spoken(desk, it, say("{0} answered", one.name)) }
                if (sent) {
                    Spacer(Modifier.height(18.dp))
                    Words(say("Say something back (if you like)"), why, { why = it }, lines = 2, most = 300)
                } else ErrorText(problem)
                Column(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (one.weekly) LinkButton(say("Stop it coming every week"), { sure = "week" }, enabled = !busy)
                    LinkButton(say("Delete this task"), { sure = "gone" }, enabled = !busy, muted = true)
                }
            }
        }
        if (sent) Under {
            Column(Modifier.navigationBarsPadding().padding(horizontal = Edge, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                ErrorText(problem)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SoftButton(say("Do again"), Modifier.weight(1f), enabled = !busy) { answerIt(false) }
                    SoftButton(if (rest == 0) say("Good") else say("Good, next"), Modifier.weight(1.5f), strong = true, enabled = !busy) { answerIt(true) }
                }
            }
        } else Spacer(Modifier.navigationBarsPadding())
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

/** A recording that belongs to a task, with its words. */
@Composable
private fun Spoken(desk: HeadDesk, sound: HeadWork.Sound, by: String) {
    val files = phoneFiles()
    DisposableEffect(sound.id) { onDispose { files.toHear(sound.id).delete() } }
    Spacer(Modifier.height(14.dp))
    Card {
        Text(by, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.5.sp, modifier = Modifier.padding(bottom = 8.dp))
        Voice(sound.id, by, sound.seconds?.let { clock((it * 1000).toInt()) }.orEmpty()) {
            files.toHear(sound.id).also { place ->
                if (place.length() == 0L) {
                    val bytes = desk.sound(sound.id)
                    withContext(Dispatchers.IO) { place.writeBytes(bytes) }
                }
            }
        }
        if (sound.text.isNotEmpty()) Text(sound.text, fontSize = 15.5.sp, lineHeight = 23.sp, modifier = Modifier.padding(top = 10.dp))
    }
}

/** The time somebody asks for, with the principal's yes and no. */
@Composable
internal fun AskedTime(desk: HeadDesk, id: Long, due: String, more: MoreTime?, onDone: () -> Unit) {
    if (more == null) return
    val busy by desk.busy.collectAsStateWithLifecycle()
    var no by rememberSaveable { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    fun answerIt(ok: Boolean, why: String) {
        problem = null
        desk.send("answer-time", of(id, "ok" to JsonPrimitive(ok), "why" to JsonPrimitive(why)), { problem = it }, onDone)
    }
    Text(say("Until {0} instead of {1}", briefDay(more.due), briefDay(due)), color = toneInk("y"), fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp, lineHeight = 19.sp)
    Text(more.why, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 6.dp))
    ErrorText(problem)
    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        SoftButton(say("Say no"), Modifier.weight(1f), enabled = !busy) { no = true }
        SoftButton(say("Allow"), Modifier.weight(1.4f), strong = true, enabled = !busy) { answerIt(true, "") }
    }
    if (no) WhyDialog(say("Say no"), say("Why (if you like)"), say("Say no"), { no = false }) { answerIt(false, it) }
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
private fun Shot(desk: HeadDesk, id: String, modifier: Modifier, shape: Shape = Soft, onOut: (() -> Unit)? = null) {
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
    Box(modifier.clip(shape).background(c.surfaceVariant).clickable(enabled = picture != null || failed, role = Role.Button) { if (failed) turn++ else large = true }.semantics { contentDescription = if (failed) again else name }, contentAlignment = Alignment.Center) {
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

/** The things of a task, ticked at once: the server hears of them one after the other. */
@Composable
private fun Ticks(desk: HeadDesk, one: HeadWork, ticks: MutableMap<Long, Boolean>, open: Boolean, onProblem: (String?) -> Unit) = Column {
    val c = MaterialTheme.colorScheme
    one.list.forEachIndexed { i, it ->
        if (i > 0) Rule()
        val on = ticks[it.id] ?: it.done
        Row(
            Modifier.fillMaxWidth().toggleable(on, enabled = open, role = Role.Checkbox) { now ->
                onProblem(null)
                ticks[it.id] = now
                desk.tick(it.id, now) { wrong ->
                    ticks.remove(it.id)
                    onProblem(wrong)
                }
            }.heightIn(min = 54.dp).padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).then(if (on) Modifier.background(c.primary) else Modifier.border(2.dp, c.outline, RoundedCornerShape(9.dp))), contentAlignment = Alignment.Center) {
                if (on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(18.dp), tint = c.onPrimary)
            }
            Text(it.text, color = if (on) c.onSurfaceVariant else c.onSurface, fontWeight = if (on) FontWeight.Normal else FontWeight.SemiBold, fontSize = 15.5.sp, lineHeight = 20.sp)
        }
    }
}

/** What still stands before [one] can be sent; null: nothing. [left]: what is not ticked. */
private fun before(one: HeadWork, left: Int): String? = when {
    left == 1 -> say("1 step left before you can send")
    left > 1 -> say("{0} steps left before you can send", left)
    one.photo && one.pictures.isEmpty() -> say("Add a photo to send it.")
    else -> null
}

/** The task to go on with, large: its things are ticked right here. */
@Composable
internal fun NextTask(desk: HeadDesk, task: HeadTask, today: String, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val one = answer(desk, askMyTask(task.id)).data as? HeadWork
    val ticks = remember(task.id) { mutableStateMapOf<Long, Boolean>() }
    var problem by remember(task.id) { mutableStateOf<String?>(null) }
    val left = one?.list?.count { !(ticks[it.id] ?: it.done) } ?: (task.things - task.ticked)
    Heading(say("Do this now"))
    Card(padding = 0) {
        Column(Modifier.clickable(role = Role.Button, onClick = onOpen).padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(say("From the principal"), color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.weight(1f))
                DueTag(task, today, true)
            }
            Text(task.title, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, lineHeight = 28.sp, modifier = Modifier.padding(top = 6.dp))
            if (task.state == "back" && task.answer.isNotEmpty()) Text(task.answer, color = c.error, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 4.dp))
            if (task.things > 0) Steps(task.things - left, task.things, c.primary, Modifier.padding(top = 6.dp))
        }
        if (one != null && one.list.isNotEmpty()) {
            Rule()
            Ticks(desk, one, ticks, one.state == "open" || one.state == "back") { problem = it }
        }
        Column(Modifier.padding(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ErrorText(problem)
            SoftButton(if (left > 0) say("Open the task") else if (task.photo && task.photos == 0) say("Add a photo and send") else say("Look over and send"), Modifier.fillMaxWidth(), strong = left == 0, onClick = onOpen)
        }
    }
}

/** Asks the principal for a later day. */
@Composable
internal fun MoreTimePage(desk: HeadDesk, page: HeadPage.MoreTime) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var day by rememberSaveable { mutableStateOf("") }
    var why by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("More time"), page.title, onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            DayField(say("Until which day"), day, { day = it })
            Words(say("Why"), why, { why = it }, lines = 3, most = 300)
            Text(say("It stays due {0} until the principal says yes.", briefDay(page.due)), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 20.sp)
            ErrorText(problem)
            MainButton(say("Ask the principal"), {
                problem = when {
                    day <= page.due -> say("Choose a day after {0}.", briefDay(page.due))
                    why.isBlank() -> say("Write why.")
                    else -> null
                }
                if (problem == null) desk.send("my-more-time", of(page.id, "due" to JsonPrimitive(day), "why" to JsonPrimitive(why.trim())), { problem = it }, desk::back)
            }, busy = busy, icon = AppIcons.Check)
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
    val ticks = remember { mutableStateMapOf<Long, Boolean>() }
    var words by rememberSaveable { mutableStateOf(desk.unsent[page.id]) }
    var out by rememberSaveable { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val open = one?.state == "open" || one?.state == "back"
    val left = one?.list.orEmpty().count { !(ticks[it.id] ?: it.done) }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("From the principal"), one?.let { whenWords(it) }, onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ask) }, Modifier.weight(1f)) {
            if (one == null) return@HeadBody
            Part {
                Row(Modifier.padding(top = 18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text(page.title, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 29.sp, modifier = Modifier.weight(1f).semantics { heading() })
                    if (one.list.isNotEmpty()) {
                        val did = one.list.size - left
                        val about = say("{0} of {1} ticked", did, one.list.size)
                        Box(Modifier.clearAndSetSemantics { contentDescription = about }) { Ring(did * 100 / one.list.size, digits("$did"), digits("${one.list.size}"), 72, if (left == 0) Good else c.primary, c.onSurface) }
                    }
                }
                if (one.state == "back") Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(Soft).background(LateFill.ground).padding(horizontal = 16.dp, vertical = 12.dp)) {
                    Text(say("Do again"), color = LateFill.ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.5.sp)
                    Text(one.answer.ifEmpty { say("Sent back by the principal") }, color = LateFill.ink, fontSize = 15.sp, lineHeight = 20.sp)
                } else Told(one, say("The principal said"))
                one.voice?.let { Spoken(desk, it.copy(text = one.said), say("The principal said")) } ?: one.said.takeIf { it.isNotEmpty() }?.let {
                    Spacer(Modifier.height(12.dp))
                    Tip(say("The principal said") + ": " + it)
                }
                one.more?.takeIf { open }?.let {
                    Spacer(Modifier.height(12.dp))
                    Tip(
                        listOf(
                            when (it.state) {
                                "asked" -> say("You asked for time until {0}. The principal has not answered yet.", briefDay(it.due))
                                "given" -> say("You have time until {0}.", briefDay(it.due))
                                else -> say("No more time. It stays due {0}.", briefDay(one.due))
                            },
                            it.answer,
                        ).filter { t -> t.isNotEmpty() }.joinToString(" "),
                    )
                }
                if (one.list.isNotEmpty()) {
                    Heading(say("Things to do"))
                    Card(padding = 0) { Ticks(desk, one, ticks, open && !busy) { problem = it } }
                }
                if (!open) {
                    Pictures(desk, one)
                    Comment(one)
                    one.reply?.let { Spoken(desk, it, say("Your answer")) }
                    return@Part
                }
                Heading(if (one.photo) say("Photo (needed)") else say("Photo (if any)"))
                val cells = one.pictures.map<String, @Composable (Modifier) -> Unit> { id -> { m -> Shot(desk, id, m) { if (!busy) out = id } } }
                Pairs(if (one.pictures.size < PHOTOS) cells + { m -> AddPhoto(desk, page.id, busy, m, { problem = it }) { desk.load(ask) } } else cells)
                Spacer(Modifier.height(18.dp))
                Words(say("Comment (if any)"), words ?: one.comment, {
                    words = it
                    desk.unsent[page.id] = it
                }, lines = 3, most = 1000)
                one.reply?.let {
                    Spoken(desk, it, say("Your answer"))
                    LinkButton(say("Remove the recording"), {
                        problem = null
                        desk.send("my-remove-voice", of(page.id), { problem = it }) { desk.load(ask) }
                    }, enabled = !busy, muted = true)
                }
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Tile(AppIcons.Mic, if (one.reply == null) say("Answer by voice") else say("Speak again"), Modifier.weight(1f)) { if (!busy) desk.go(HeadPage.MyAnswer(page.id)) }
                    if (one.more?.state != "asked") Tile(AppIcons.Clock, say("More time"), Modifier.weight(1f)) { if (!busy) desk.go(HeadPage.MoreTime(page.id, page.title, one.due)) }
                }
            }
        }
        if (one != null && open) Under {
            Column(Modifier.navigationBarsPadding().padding(horizontal = Edge, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                ErrorText(problem)
                val wait = before(one, left)
                SoftButton(wait ?: say("Send to the principal"), Modifier.fillMaxWidth(), strong = wait == null, enabled = wait == null && !busy) {
                    problem = null
                    desk.send("my-send-task", of(page.id, "comment" to JsonPrimitive((words ?: one.comment).trim())), {
                        problem = it
                        desk.load(ask)
                    }) {
                        desk.unsent.remove(page.id)
                        desk.back()
                    }
                }
            }
        } else Spacer(Modifier.navigationBarsPadding())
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
