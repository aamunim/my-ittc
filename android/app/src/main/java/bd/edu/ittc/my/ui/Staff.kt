package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.learn.Bank
import bd.edu.ittc.my.learn.Call
import bd.edu.ittc.my.learn.Desk
import bd.edu.ittc.my.learn.Exams
import bd.edu.ittc.my.learn.Gradebook
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Line
import bd.edu.ittc.my.learn.OFFICE
import bd.edu.ittc.my.learn.OfficeHome
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.Tasks
import bd.edu.ittc.my.learn.Trainees
import bd.edu.ittc.my.learn.Watch
import bd.edu.ittc.my.learn.Went
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.say
import java.net.URLEncoder
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull

// A teacher's LMS: the first page, attendance, marks, quizzes, the question bank and observing.

/** The teacher's app: the LMS and nothing else. */
@Composable
fun TeacherScreen(vm: AppViewModel) {
    val lms = vm.staff ?: return
    val open by lms.open.collectAsStateWithLifecycle()
    BackHandler(enabled = open.size > 1) { lms.back() }
    Pages(null, vm, lms)
}

/** The pages only a teacher has. False: it is one a trainee has too. */
@Composable
internal fun staffPage(path: String, leaf: Leaf, s: Place): Boolean {
    when (leaf.sheet?.frame?.page?.removePrefix("teacher.")) {
        "today" -> DeskPage(path, leaf, s)
        "work" -> TasksPage(path, leaf, s)
        "task" -> TaskPage(path, leaf, s)
        "paper" -> ScriptPage(path, leaf, s)
        "quizzes" -> ExamsPage(path, leaf, s)
        "quiz" -> WentPage(path, leaf, s)
        "bank" -> BankPage(path, leaf, s)
        "marks" -> GradesPage(path, leaf, s)
        "call" -> CallPage(path, leaf, s)
        "move" -> MovePage(path, leaf, s)
        "teaching" -> TraineesPage(path, leaf, s)
        "observe" -> ObservePage(path, leaf, s)
        "edit-task", "edit-quiz", "edit-bank", "edit-lesson", "edit-material", "edit-recording", "edit-link", "edit-guest" -> FormPage(path, leaf, s)
        "repo.index" -> RepoPage(path, leaf, s)
        "repo.subject" -> RepoSubjectPage(path, leaf, s)
        "repo.edit" -> FormPage(path, leaf, s)
        else -> return false
    }
    return true
}

@Composable
private fun DeskPage(path: String, leaf: Leaf, s: Place) {
    val desk = read(leaf.sheet, Desk.serializer()) ?: return Unreadable(path, s.lms)
    val classes = when (desk.classes.size) {
        0 -> say("no class today")
        1 -> say("1 class today")
        else -> say("{0} classes today", desk.classes.size)
    }
    PageBody(path, leaf, s.lms, top = { OnBar(desk.name, say("Teacher") + ", " + classes) }) {
        val roll = desk.rolls.next
        desk.asks.ifEmpty { listOfNotNull(desk.ask) }.forEach {
            Spacer(Modifier.height(16.dp))
            Told(it, path, s)
        }
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max).padding(top = 16.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Todo(desk.papers.count, say("Papers to mark"), Modifier.weight(1f)) { s.lms.go("learn/work") }
            Todo(desk.asked.count, say("Questions waiting"), Modifier.weight(1f)) { s.lms.go("learn/questions") }
            Todo(desk.rolls.count, say("Rolls to call"), Modifier.weight(1f)) { s.lms.go(roll?.to ?: "learn/routine") }
        }
        val first = desk.papers.rows.firstOrNull()
        when {
            roll != null -> Turnabout(roll.at, roll.title, roll.sub, say("Call the roll")) { s.lms.go(roll.to) }
            first?.path != null -> Turnabout(say("Assignments"), if (desk.papers.count == 1) say("1 paper to mark") else say("{0} papers to mark", desk.papers.count), say("The oldest: {0}", first.title), say("Begin marking")) { s.lms.go(first.path!!) }
            else -> Turnabout(say("Assignments"), say("All papers are marked"), say("Nothing is waiting. Well done."), null) {}
        }
        Parts(
            listOf(
                Part("learn/marks", AppIcons.Mark, say("Marks")),
                Part("learn/questions", AppIcons.Chat, say("Questions")),
                Part("learn/teaching", AppIcons.School, say("Observe")),
                Part("learn/materials", AppIcons.Folder, say("Materials")),
                Part("teachers", AppIcons.Stack, say("Repository")),
            ),
            s.lms::go,
        )
        Heading(say("Today's classes"), say("Whole week")) { s.lms.begin("learn/routine") }
        val putBack = { form: String -> s.lms.send(form, method = "DELETE") { s.lms.load(path) } }
        if (desk.classes.isEmpty()) Nothing(say("No classes today.") + if (desk.ahead.any { it.move != null }) " " + say("You can take one of the next ones today.") else "", AppIcons.Calendar) else Classes(desk.classes, s.vm::openLink, s.lms::go, putBack)
        if (desk.ahead.isNotEmpty()) {
            Heading(say("Next classes"))
            Classes(desk.ahead, s.vm::openLink, s.lms::go, putBack)
        }
        if (desk.papers.rows.isNotEmpty()) {
            Heading(say("Papers to mark"), say("See all")) { s.lms.begin("learn/work") }
            Lines(desk.papers.rows, null, s.lms::go)
        }
        if (desk.recordings.isNotEmpty()) {
            Heading(say("Recordings to add"))
            Lines(desk.recordings, AppIcons.Video, s.lms::go)
        }
        if (desk.asked.questions.isNotEmpty()) {
            Heading(say("Questions without an answer"), say("See all")) { s.lms.go("learn/questions") }
            Questions(desk.asked.questions, s.lms::go)
        }
        if (desk.subjects.isEmpty()) {
            Heading(say("My subjects"))
            Nothing(say("The office has not given you a subject yet."), AppIcons.Book)
        }
    }
}

/** How many of something wait. */
@Composable
private fun Todo(n: Int, name: String, modifier: Modifier, onOpen: () -> Unit) = Column(
    modifier.fillMaxHeight().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface).border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(14.dp)).clickable(role = Role.Button, onClick = onOpen).semantics(mergeDescendants = true) {}.padding(12.dp),
) {
    Text(digits("$n"), color = if (n > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, lineHeight = 28.sp)
    Text(name, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp, lineHeight = 16.sp)
}

/** What to do next, on the logo's blue. */
@Composable
private fun Turnabout(small: String, title: String, sub: String, press: String?, onOpen: () -> Unit) = Column(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Blue).then(if (press != null) Modifier.clickable(role = Role.Button, onClick = onOpen) else Modifier).padding(18.dp),
) {
    if (small.isNotEmpty()) Text(small, color = Color.White.copy(alpha = 0.85f), fontSize = 13.sp)
    Text(title, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 25.sp)
    if (sub.isNotEmpty()) Text(sub, color = Color.White.copy(alpha = 0.85f), fontSize = 13.5.sp, lineHeight = 18.sp)
    if (press != null) {
        Row(Modifier.padding(top = 12.dp).clip(CircleShape).background(Yellow).padding(horizontal = 16.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(press, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.5.sp)
            Icon(AppIcons.Arrow, contentDescription = null, Modifier.size(17.dp), tint = Ink)
        }
    }
}

/** Who is signed in; the language, a teacher's own places, and out. */
@Composable
internal fun AccountPlace(s: Place) {
    val c = MaterialTheme.colorScheme
    val office = s.lms.office
    val first = if (office) OFFICE else TODAY
    val leaf = s.leaf(first)
    val name = if (office) read(leaf.sheet, OfficeHome.serializer())?.name else read(leaf.sheet, Desk.serializer())?.name
    val later by s.lms.later.collectAsStateWithLifecycle()
    val parts by s.vm.parts.collectAsStateWithLifecycle()
    var leaving by rememberSaveable { mutableStateOf(false) }
    if (leaving) Certain(signOutAsk(s.vm), say("Sign out"), { leaving = false }, s.vm::leaveAll)
    var shelf by rememberSaveable { mutableStateOf(false) }
    PageBody(first, leaf, s.lms, top = { OnBar(say("Account")) }) {
        Row(Modifier.padding(top = 18.dp, bottom = 16.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(56.dp).clip(CircleShape).background(Blue), contentAlignment = Alignment.Center) { Text(initials(name.orEmpty()), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, modifier = Modifier.clearAndSetSemantics {}) }
            Column(Modifier.weight(1f)) {
                Text(name.orEmpty(), color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp)
                Text(if (office) say("College office") else say("Teacher"), color = c.onSurfaceVariant, fontSize = 14.sp)
            }
        }
        Card(padding = 0) {
            if (!office) {
                AccountRow(AppIcons.Stack, say("Teachers' repository")) { s.lms.go("teachers") }
                AccountRow(AppIcons.School, say("Practice teaching")) { s.lms.go("learn/teaching") }
                if (read(leaf.sheet, Desk.serializer())?.google == true) AccountRow(AppIcons.Link, say("Google account")) { s.lms.go("learn/online") }
                AccountRow(AppIcons.Download, say("Files on this phone")) { shelf = true }
            }
            AccountRow(AppIcons.Language, if (Tongue.bangla) "English" else "বাংলা") { Tongue.turn(!Tongue.bangla) }
            AccountRow(AppIcons.Exit, if (parts.size > 1) say("Sign out of all") else say("Sign out")) { if (parts.size > 1) leaving = true else s.vm.leaveAll() }
        }
        if (!later.isNullOrEmpty()) Text(say("Points of a class still wait for the internet on this phone. Signing out loses them."), color = c.error, fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 12.dp))
    }
    if (shelf) Shelf(s.lms) { shelf = false }
}

@Composable
private fun AccountRow(icon: ImageVector, name: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 54.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
        Text(name, color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
    }
}

@Composable
private fun TasksPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Tasks.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = { WorkPills("learn/work", s) }) {
        Spacer(Modifier.height(18.dp))
        MainButton(say("New assignment"), { s.lms.go("learn/work/edit") }, icon = AppIcons.Plus)
        Spacer(Modifier.height(14.dp))
        if (all.rows.isEmpty()) Nothing(say("No assignments yet."), AppIcons.Pen) else Lines(all.rows, AppIcons.Pen, s.lms::go)
        More(path, leaf, s.lms)
    }
}

@Composable
private fun ExamsPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Exams.serializer()) ?: return Unreadable(path, s.lms)
    var asking by rememberSaveable { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = { WorkPills("learn/quizzes", s) }) {
        Spacer(Modifier.height(18.dp))
        if (all.subjects.isNotEmpty()) {
            MainButton(say("New quiz"), { if (all.subjects.size == 1) s.lms.go("learn/quizzes/edit?subject=${all.subjects[0].id}") else asking = true }, icon = AppIcons.Plus)
            Spacer(Modifier.height(10.dp))
        }
        QuietButton(say("Question bank"), { s.lms.go("learn/quizzes/bank") })
        Spacer(Modifier.height(14.dp))
        if (all.rows.isEmpty()) Nothing(say("No quizzes yet. First put questions in the bank."), AppIcons.Quiz) else Lines(all.rows, AppIcons.Quiz, s.lms::go)
        More(path, leaf, s.lms)
    }
    if (asking) {
        ListOf(say("Which subject?"), all.subjects.map { listOf("${it.id}", it.name) }, null, { asking = false }) {
            asking = false
            s.lms.go("learn/quizzes/edit?subject=$it")
        }
    }
}

@Composable
private fun WentPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Went.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = {
        Hero(one.title, one.sub, subjectColour(one.colour), action = { SoftIcon(AppIcons.Pen, say("Change")) { s.lms.go("learn/quizzes/edit/${one.id}") } }, card = {
            if (one.hidden) Text(say("Hidden from the trainees"), color = Yellow, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                if (one.attempts.isNotEmpty()) Ring(one.part, digits("${one.part}%"), null, 96, Yellow, Color.White)
                Text(one.average, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.weight(1f))
            }
        })
    }) {
        if (one.hard.isNotEmpty()) {
            Heading(say("How each question went"))
            Card {
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    one.hard.forEach {
                        Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
                            Text(it.name, color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp)
                            Text(it.got, color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.padding(top = 2.dp, bottom = 6.dp))
                            Meter(it.part, if (it.part < 50) c.error else toneInk("g"))
                        }
                    }
                }
            }
        }
        if (one.attempts.isNotEmpty()) {
            Heading(say("Who has taken it"))
            Lines(one.attempts, null, s.lms::go)
        }
        if (one.missing.isNotEmpty()) Missing(say("Not taken yet"), one.missing, s)
    }
}

/** Those who have not done it: open when pressed. */
@Composable
internal fun Missing(name: String, who: List<Line>, s: Place) {
    var open by rememberSaveable { mutableStateOf(false) }
    Heading(digits("$name (${who.size})"), if (open) say("Hide") else say("Show")) { open = !open }
    if (open) Lines(who, null, s.lms::go)
}

@Composable
private fun BankPage(path: String, first: Leaf, s: Place) {
    var subject by rememberSaveable { mutableLongStateOf(0) }
    var typed by rememberSaveable { mutableStateOf("") }
    var words by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(typed) {
        delay(500)
        words = typed.trim()
    }
    val query = listOfNotNull(subject.takeIf { it > 0 }?.let { "subject=$it" }, words.takeIf { it.isNotEmpty() }?.let { "q=" + URLEncoder.encode(it, "UTF-8") }).joinToString("&")
    val key = if (query.isEmpty()) "learn/quizzes/bank" else "learn/quizzes/bank?$query"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Bank.serializer())
    val subjects = (seen ?: read(first.sheet, Bank.serializer()))?.subjects.orEmpty()
    PageBody(key, leaf, s.lms, top = {
        Hero(say("Question bank")) { Search(typed, say("Search the questions")) { typed = it } }
    }) {
        if (subjects.size > 1) {
            Row(Modifier.padding(top = 14.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(say("All subjects"), subject == 0L) { subject = 0 }
                subjects.forEach { one -> Chip(one.name, subject == one.id) { subject = one.id } }
            }
        }
        Spacer(Modifier.height(14.dp))
        val of = seen?.of ?: subject.takeIf { it > 0 }
        if (of != null) MainButton(say("Add questions"), { s.lms.go("learn/quizzes/bank/$of") }, icon = AppIcons.Plus) else if (subjects.isNotEmpty()) Tip(say("Choose a subject to add questions to it."))
        Spacer(Modifier.height(14.dp))
        when {
            seen == null -> Waiting(key, leaf, s.lms)
            seen.rows.isEmpty() -> Nothing(if (words.isEmpty()) say("No questions here yet.") else say("Nothing found."), AppIcons.Quiz)
            else -> {
                Lines(seen.rows, AppIcons.Quiz, s.lms::go)
                More(key, leaf, s.lms)
            }
        }
    }
}

/** The roll of a class: everyone is here until it is said otherwise. */
@Composable
private fun CallPage(path: String, leaf: Leaf, s: Place) {
    val call = read(leaf.sheet, Call.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val typed = typed(s.lms, path)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    fun of(one: Call.One) = typed["${one.id}"] ?: one.state
    val states = call.states.filter { it.size == 2 }
    PageBody(path, leaf, s.lms, top = { Hero(call.title, call.sub, subjectColour(call.colour)) }, foot = if (call.students.isEmpty()) null else ({
        Text(states.joinToString(", ") { (key, name) -> digits("${call.students.count { of(it) == key }} ") + name }, color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
        FootButton(say("Save"), leaf.fresh, path in busy) {
            s.lms.send(path, JsonObject(mapOf("state" to JsonObject(call.students.associate { "${it.id}" to JsonPrimitive(of(it)) })))) {
                typed.clear()
                s.lms.leave(path)
            }
        }
    })) {
        Text(call.note, color = c.onSurfaceVariant, fontSize = 14.5.sp, lineHeight = 20.sp, modifier = Modifier.padding(vertical = 16.dp))
        if (call.unknown.isNotEmpty()) {
            Lines(call.unknown, AppIcons.Person, s.lms::go)
            Spacer(Modifier.height(16.dp))
        }
        if (call.students.isEmpty()) return@PageBody
        Card(padding = 0) {
            call.students.forEachIndexed { i, one ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                val now = of(one)
                Row(Modifier.fillMaxWidth().background(if (now == "p") Color.Transparent else toneInk(ROLL[now]?.first.orEmpty()).copy(alpha = 0.07f)).padding(start = 14.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                        Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
                    }
                    Row(Modifier.selectableGroup()) {
                        states.forEach { (key, name) ->
                            val on = now == key
                            val (tone, icon) = ROLL[key] ?: ("" to AppIcons.Check)
                            val ink = toneInk(tone)
                            Box(Modifier.size(48.dp).clip(CircleShape).selectable(on, role = Role.RadioButton) { typed["${one.id}"] = key }.semantics { contentDescription = "${one.title}: $name" }, contentAlignment = Alignment.Center) {
                                Box(Modifier.size(38.dp).clip(CircleShape).background(if (on) ink else c.surfaceVariant), contentAlignment = Alignment.Center) { Icon(icon, contentDescription = null, Modifier.size(18.dp), tint = if (on) c.surface else c.onSurfaceVariant) }
                            }
                        }
                    }
                }
            }
        }
    }
}

private val ROLL = mapOf("p" to ("g" to AppIcons.Check), "l" to ("y" to AppIcons.Clock), "a" to ("r" to AppIcons.Cross))

/** The button in a page's foot. */
@Composable
internal fun FootButton(text: String, can: Boolean, busy: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.heightIn(min = 52.dp).alpha(if (can || busy) 1f else 0.5f).clip(Round).background(c.inverseSurface).clickable(enabled = can && !busy, role = Role.Button, onClick = onClick).padding(horizontal = 22.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(text, color = c.inverseOnSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp)
        if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = c.inverseOnSurface, strokeWidth = 2.dp)
    }
}

/** The in-course marks: a card for each trainee, a box for each part. */
@Composable
private fun GradesPage(path: String, first: Leaf, s: Place) {
    var subject by rememberSaveable { mutableLongStateOf(0) }
    var batch by rememberSaveable { mutableLongStateOf(0) }
    val query = listOfNotNull(subject.takeIf { it > 0 }?.let { "subject=$it" }, batch.takeIf { it > 0 }?.let { "batch=$it" }).joinToString("&")
    val key = if (query.isEmpty()) "learn/marks" else "learn/marks?$query"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Gradebook.serializer())
    val all = seen ?: read(first.sheet, Gradebook.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val typed = typed(s.lms, key)
    val form = "learn/marks/${seen?.of}/${seen?.batch}"
    val rows = seen?.rows
    PageBody(key, leaf, s.lms, top = {
        WorkPills("learn/marks", s)
        Text(say("The office publishes the result."), color = c.onSurfaceVariant, fontSize = 14.5.sp, modifier = Modifier.padding(horizontal = Edge).padding(top = 14.dp))
    }, foot = if (rows.isNullOrEmpty() || !typed.any) null else ({
        Text(say("Not saved yet"), color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.weight(1f))
        FootButton(say("Save"), leaf.fresh, form in busy) {
            val changed = typed.names.map { it.substringBefore('/') }.toSet()
            val marks = rows.filter { "${it.id}" in changed }.associate { row ->
                "${row.id}" to JsonObject(seen.parts.withIndex().associate { (i, part) -> part.key to JsonPrimitive(latinDigits(typed["${row.id}/${part.key}"] ?: row.typed.getOrElse(i) { "" }).trim()) })
            }
            s.lms.send(form, JsonObject(mapOf("marks" to JsonObject(marks))), method = "PUT") {
                typed.clear()
                s.lms.load(key)
            }
        }
    })) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (all.subjects.isEmpty()) return@Column Nothing(say("The office has not given you a subject yet."), AppIcons.Book)
            Choice(say("Subject"), all.subjects.map { listOf("${it.id}", it.name) }, "${subject.takeIf { it > 0 } ?: all.of ?: ""}") {
                subject = it.toLong()
                batch = 0
            }
            if (all.batches.isNotEmpty()) Choice(say("Batch"), all.batches.map { listOf("${it.id}", it.name) }, "${batch.takeIf { it > 0 } ?: all.batch ?: ""}") {
                batch = it.toLong()
                if (subject == 0L) subject = all.of ?: 0
            }
            when {
                seen == null -> Waiting(key, leaf, s.lms)
                rows == null -> Nothing(say("Choose a subject and a batch."), AppIcons.Mark)
                rows.isEmpty() -> Nothing(say("Nobody is in it yet."), AppIcons.Person)
                else -> {
                    Text(say("The grey marks are counted from the assignments and quizzes. Write in a box to use your own."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
                    rows.forEach { row -> GradeCard(row, seen.parts, typed) }
                }
            }
        }
        if (seen != null) More(key, leaf, s.lms)
    }
}

@Composable
private fun GradeCard(row: Gradebook.Row, parts: List<Gradebook.Part>, typed: Typed) {
    val c = MaterialTheme.colorScheme
    Card {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                Text(row.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                Text(row.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
            }
            row.tag?.let { Tag(it, row.tone) }
            Text(row.total, color = c.primary, fontWeight = FontWeight.ExtraBold, fontSize = 21.sp)
        }
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            parts.forEachIndexed { i, part ->
                val key = "${row.id}/${part.key}"
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Bare(typed[key] ?: row.typed.getOrElse(i) { "" }, "${row.title}, ${part.name}", 5, KeyboardType.Decimal, row.counted.getOrElse(i) { "" }) { typed[key] = it }
                    Text(part.name, color = c.onSurfaceVariant, fontSize = 11.5.sp, lineHeight = 14.sp, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
                    Text("/ " + plain(part.most), color = c.onSurfaceVariant, fontSize = 11.5.sp)
                }
            }
        }
    }
}

/** 8.0 as "8", 8.5 as it is. */
internal fun plain(n: Double): String = digits(if (n % 1.0 == 0.0) "${n.toLong()}" else "$n")

@Composable
private fun TraineesPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Trainees.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val later by s.lms.later.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = { Hero(say("Practice teaching"), say("Open this page before you go to a school: what you need stays on the phone."), Blue) }) {
        Spacer(Modifier.height(18.dp))
        val kept = later.orEmpty().map { it.path }
        if (kept.isNotEmpty()) Said("y", AppIcons.Clock, say("{0} waiting for the internet", kept.size), say("The points are kept on this phone and go by themselves."))
        if (all.trainees.isEmpty()) return@PageBody Nothing(say("No trainees to observe. The office chooses who observes at which school."), AppIcons.School)
        Heading(say("Not observed yet"))
        val waiting = all.waiting.filter { it.to !in kept }
        if (waiting.isEmpty()) Nothing(say("No class is waiting."), AppIcons.School) else Lines(waiting, null, s.lms::go)
        Heading(say("Trainees"))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            all.trainees.forEach { one ->
                Card {
                    Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp)
                    Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp)
                    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        QuietButton(say("Diary"), { s.lms.go("learn/teaching/portfolio/${one.id}") }, Modifier.weight(1f))
                        QuietButton(say("Observe"), { s.lms.go("learn/teaching/observe/${one.id}") }, Modifier.weight(1f), soft = true)
                    }
                }
            }
        }
    }
}

/** The points of a class, given while it goes on. Without internet they wait on the phone. */
@Composable
private fun ObservePage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Watch.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val typed = typed(s.lms, path)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val later by s.lms.later.collectAsStateWithLifecycle()
    // Given already, but still on the phone.
    val kept = if (one.id == null) null else later.orEmpty().lastOrNull { it.path == path }?.fields
    fun was(i: Int): Int? = (kept?.get("points") as? JsonArray)?.getOrNull(i)?.let { (it as? JsonPrimitive)?.intOrNull } ?: one.points.getOrNull(i)
    val points = one.lines.indices.map { i -> typed["$i"]?.toIntOrNull() ?: was(i) }
    val comment = typed["comment"] ?: (kept?.get("comment") as? JsonPrimitive)?.contentOrNull ?: one.comment.orEmpty()
    val topic = typed["topic"].orEmpty()
    val grade = typed["class"].orEmpty()
    val day = typed["day"] ?: one.day
    val whole = points.none { it == null } && (one.id != null || (topic.isNotBlank() && grade.isNotBlank()))
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, Blue) }, foot = {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(digits("${points.sumOf { it ?: 0 }}"), color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 28.sp, lineHeight = 32.sp)
            Text(digits(" / ${one.lines.size * one.most}"), color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(bottom = 3.dp))
        }
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) { FootButton(say("Give to the trainee"), whole, path in busy) {
            val fields = buildMap {
                put("points", JsonArray(points.map { JsonPrimitive(it) }))
                put("comment", JsonPrimitive(comment.trim()))
                if (one.id == null) {
                    put("day", JsonPrimitive(day))
                    put("topic", JsonPrimitive(topic.trim()))
                    put("class", JsonPrimitive(grade.trim()))
                }
            }
            s.lms.give(path, JsonObject(fields)) {
                typed.clear()
                s.lms.leave(path)
            }
        } }
    }) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            if (kept != null) Tip(say("These points wait on the phone for the internet."))
            if (one.id == null) {
                Words(say("Topic"), topic, { typed["topic"] = it }, most = 200, single = true)
                Words(say("Class"), grade, { typed["class"] = it }, most = 100, single = true)
                DayField(say("Day"), day, { typed["day"] = it })
            }
            one.lines.forEachIndexed { i, line -> Score(line, points[i]?.toDouble(), one.most) { typed["$i"] = "$it" } }
            Words(say("Comment"), comment, { typed["comment"] = it }, most = 3000)
        }
        if (one.plan.isNotEmpty()) Heading(say("The plan"))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            one.plan.forEach { part ->
                Card {
                    Text(part.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(bottom = 6.dp))
                    Prose(part.text, s.vm::openLink)
                }
            }
        }
    }
}

/** Points from nothing to [most], one press each. */
@Composable
internal fun Score(name: String, now: Double?, most: Int, onPick: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    Column {
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(name, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
            Text((now?.let(::plain) ?: "–") + digits(" / $most"), color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 14.sp)
        }
        FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(7.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            (0..most).forEach { n ->
                val on = now == n.toDouble()
                val about = "$name: " + digits("$n")
                Box(
                    Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(if (on) c.primary else c.surface).border(1.dp, if (on) c.primary else c.outlineVariant, RoundedCornerShape(12.dp)).selectable(on, role = Role.RadioButton) { onPick(n) }.semantics { contentDescription = about },
                    contentAlignment = Alignment.Center,
                ) { Text(digits("$n"), color = if (on) c.onPrimary else c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.clearAndSetSemantics {}) }
            }
        }
    }
}
