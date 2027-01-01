package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Asking
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Common
import bd.edu.ittc.my.learn.Diary
import bd.edu.ittc.my.learn.Forum
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Marks
import bd.edu.ittc.my.learn.Notices
import bd.edu.ittc.my.learn.Notified
import bd.edu.ittc.my.learn.Presence
import bd.edu.ittc.my.learn.Talk
import bd.edu.ittc.my.learn.Taught
import bd.edu.ittc.my.learn.TaughtForm
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import java.io.File
import java.net.URLEncoder
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The LMS's questions, marks, attendance, practice teaching and notices.

/** What is typed in a form stays while other pages are looked at, until it is sent. [saved]: what the website has. */
@Composable
internal fun draft(lms: Academic, name: String, saved: String = ""): MutableState<String> {
    val typed = remember(name) { mutableStateOf(lms.drafts[name]) }
    return remember(name, saved) {
        object : MutableState<String> {
            override var value: String
                get() = typed.value ?: saved
                set(value) {
                    typed.value = value
                    lms.drafts[name] = value
                }

            override fun component1() = value
            override fun component2(): (String) -> Unit = { value = it }
        }
    }
}

/** A field for many words. */
@Composable
internal fun Words(label: String, value: String, onChange: (String) -> Unit, lines: Int = 4, most: Int = 5000, single: Boolean = false, keyboard: KeyboardType = KeyboardType.Text) {
    val c = MaterialTheme.colorScheme
    Column {
        Text(label, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.padding(bottom = 6.dp).clearAndSetSemantics {})
        OutlinedTextField(
            value, { onChange(it.take(most)) },
            Modifier.fillMaxWidth().semantics { contentDescription = label },
            minLines = if (single) 1 else lines, singleLine = single, shape = Soft,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, keyboardType = keyboard),
            colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = c.surface, focusedContainerColor = c.surface, unfocusedBorderColor = c.outlineVariant),
        )
    }
}

@Composable
internal fun QuestionsPage(path: String, first: Leaf, s: Place) {
    var subject by rememberSaveable { mutableLongStateOf(0) }
    var typed by rememberSaveable { mutableStateOf("") }
    var words by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(typed) {
        delay(500)
        words = typed.trim()
    }
    val query = listOfNotNull(subject.takeIf { it > 0 }?.let { "subject=$it" }, words.takeIf { it.isNotEmpty() }?.let { "q=" + URLEncoder.encode(it, "UTF-8") }).joinToString("&")
    val key = if (query.isEmpty()) "learn/questions" else "learn/questions?$query"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Forum.serializer())
    val subjects = (seen ?: read(first.sheet, Forum.serializer()))?.subjects.orEmpty()
    PageBody(key, leaf, s.lms, top = {
        Hero(say("Questions and answers")) { Search(typed, say("Search the questions")) { typed = it } }
    }) {
        s.Fee(leaf)
        Row(Modifier.padding(top = 14.dp, bottom = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Chip(say("All subjects"), subject == 0L) { subject = 0 }
            subjects.forEach { one -> Chip(one.name, subject == one.id) { subject = one.id } }
        }
        if (!s.lms.teacher) {
            MainButton(say("Ask a question"), { s.lms.go("learn/questions/ask" + if (subject > 0) "?subject=$subject" else "") }, icon = AppIcons.Chat)
            Spacer(Modifier.height(14.dp))
        }
        val common = (seen ?: read(first.sheet, Forum.serializer()))?.common ?: 0
        if (common > 0) {
            Card(onClick = { s.lms.go("learn/questions/common") }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(say("Common questions"), color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                        Text(if (common == 1) say("1 answer from the college") else say("{0} answers from the college", common), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                    }
                    Icon(AppIcons.Next, contentDescription = null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.primary)
                }
            }
            Spacer(Modifier.height(14.dp))
        }
        when {
            seen == null -> Waiting(key, leaf, s.lms)
            seen.rows.isEmpty() -> Nothing(if (words.isEmpty()) say("No questions yet.") else say("Nothing found."), AppIcons.Chat)
            else -> {
                Questions(seen.rows, s.lms::go)
                More(key, leaf, s.lms)
            }
        }
    }
}

/** The questions many ask. All of them are on the phone, so searching needs no internet. */
@Composable
internal fun CommonPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Common.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    var typed by rememberSaveable { mutableStateOf("") }
    var open by rememberSaveable { mutableStateOf(listOf<Long>()) }
    val words = typed.trim().lowercase()
    val groups = all.with(words)
    PageBody(path, leaf, s.lms, top = { Hero(say("Common questions")) { Search(typed, say("Search the questions")) { typed = it } } }) {
        if (groups.isEmpty()) {
            Spacer(Modifier.height(18.dp))
            Nothing(if (words.isEmpty()) say("No common questions yet.") else say("Nothing found."), AppIcons.Chat)
        }
        groups.forEach { group ->
            Heading(group.title)
            Card(padding = 0) {
                group.rows.forEachIndexed { i, one ->
                    // What is looked for may be in the answer.
                    val shown = one.id in open || words.isNotEmpty()
                    if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                    val how = if (shown) say("Answer shown") else say("Answer hidden")
                    Row(
                        Modifier.fillMaxWidth().clickable(role = Role.Button, enabled = words.isEmpty()) { open = if (one.id in open) open - one.id else open + one.id }
                            .semantics { stateDescription = how }.heightIn(min = 56.dp).padding(16.dp, 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 21.sp, modifier = Modifier.weight(1f))
                        if (words.isEmpty()) Icon(if (shown) AppIcons.Minus else AppIcons.Plus, contentDescription = null, Modifier.size(18.dp), tint = c.primary)
                    }
                    if (shown) Prose(one.text, s.vm::openLink, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp))
                }
            }
        }
        if (!s.lms.teacher) {
            Spacer(Modifier.height(18.dp))
            QuietButton(say("Ask a question"), { s.lms.go("learn/questions/ask") })
        }
    }
}

@Composable
internal fun QuestionPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Talk.serializer()) ?: return Unreadable(path, s.lms)
    val q = all.question
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var answer by draft(s.lms, path)
    PageBody(path, leaf, s.lms, top = { Hero(say("Question")) }) {
        Spacer(Modifier.height(18.dp))
        Card {
            if (q.pinned) Box(Modifier.padding(bottom = 8.dp)) { Tag(say("Pinned"), "b") }
            SelectionContainer { Text(q.body, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 26.sp) }
            Text(q.sub, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 6.dp))
            if (s.lms.teacher) {
                if (q.others > 0) Others(q.others)
                val pin = "learn/questions/${q.id}/pin"
                LinkButton(if (q.pinned) say("Unpin") else say("Pin for all"), { s.lms.send(pin) { s.lms.load(path) } }, Modifier.offset(x = (-12).dp), enabled = pin !in busy)
            } else if (!q.mine) {
                val form = "learn/questions/${q.id}/same"
                Row(
                    Modifier.padding(top = 12.dp).clip(CircleShape).background(if (q.same) c.primary else c.primary.copy(alpha = 0.10f))
                        .toggleable(q.same, enabled = form !in busy, role = Role.Switch) { s.lms.send(form) { s.lms.load(path) } }.heightIn(min = 46.dp).padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val ink = if (q.same) c.onPrimary else c.primary
                    Icon(if (q.same) AppIcons.Check else AppIcons.Plus, contentDescription = null, Modifier.size(17.dp), tint = ink)
                    Text(say("I ask this too"), color = ink, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    if (q.others > 0) Text(digits("${q.others}"), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
            } else if (q.others > 0) {
                Others(q.others)
            }
        }
        Heading(if (q.answers.isEmpty()) say("No answer yet") else say("Answers"))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            q.answers.forEach { a ->
                Card {
                    if (a.best) Box(Modifier.padding(bottom = 8.dp)) { Tag(say("Best answer"), "g") }
                    Prose(a.body, s.vm::openLink)
                    a.voice?.let {
                        if (!a.body.isNullOrBlank()) Spacer(Modifier.height(10.dp))
                        Voice(Attached(url = it, name = "answer.m4a", kind = "audio"), s.lms)
                    }
                    Text(a.sub, color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                    if (s.lms.teacher) {
                        val best = "learn/questions/${q.id}/best/${a.id}"
                        FlowRow(Modifier.offset(x = (-12).dp), verticalArrangement = Arrangement.Center) {
                            LinkButton(if (a.best) say("Not the best after all") else say("Mark as best"), { s.lms.send(best) { s.lms.load(path) } }, enabled = best !in busy)
                            Sure(say("Delete"), say("Delete this answer?"), "learn/questions/${q.id}/${a.id}", path, s, stays = true)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(22.dp))
        Words(if (q.mine) say("Add to your question") else say("Your answer"), answer, { answer = it })
        Spacer(Modifier.height(10.dp))
        var voice by draft(s.lms, "$path#voice")
        if (s.lms.teacher) {
            Speak(voice, null, s.lms) { voice = it.orEmpty() }
            Spacer(Modifier.height(12.dp))
        }
        val spoken = File(voice).takeIf { voice.isNotEmpty() && it.isFile }
        MainButton(say("Send"), {
            s.lms.send(path, JsonObject(mapOf("body" to JsonPrimitive(answer.trim()))), files = listOfNotNull(spoken?.let { "voice" to it })) {
                answer = ""
                voice = ""
                s.lms.drafts.remove(path)
                s.lms.drafts.remove("$path#voice")
                s.lms.load(path)
            }
        }, enabled = answer.isNotBlank() || spoken != null, busy = path in busy)
        if (all.canDelete) Sure(say("Delete the question"), say("Delete this question?"), "learn/questions/${q.id}" + if (s.lms.teacher) "" else "/mine", path, s)
    }
}

@Composable
private fun Others(n: Int) = Text(if (n == 1) say("1 more asks this") else say("{0} more ask this", n), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, modifier = Modifier.padding(top = 8.dp))

/** A button that deletes, after asking once more. [stays]: only a part of the page goes. */
@Composable
internal fun Sure(name: String, ask: String, form: String, page: String, s: Place, stays: Boolean = false, press: String = say("Delete")) {
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var asking by rememberSaveable { mutableStateOf(false) }
    if (!stays) Spacer(Modifier.height(10.dp))
    LinkButton(name, { asking = true }, enabled = form !in busy, muted = true)
    if (asking) {
        AlertDialog(
            onDismissRequest = { asking = false },
            text = { Text(ask, fontSize = 16.sp) },
            confirmButton = {
                LinkButton(press, {
                    asking = false
                    // With a notice it stays, and the notice says why.
                    s.lms.send(form, method = "DELETE") { done -> if (done.notice == null && !stays) s.lms.follow(done.to, page) else s.lms.load(page) }
                })
            },
            dismissButton = { LinkButton(say("Keep it"), { asking = false }) },
        )
    }
}

@Composable
internal fun AskPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Asking.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val form = "learn/questions/ask"
    var body by draft(s.lms, path)
    var subject by rememberSaveable { mutableLongStateOf(all.subject ?: 0) }
    var hidden by rememberSaveable { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = { Hero(say("Ask a question"), all.lesson?.name) }) {
        Spacer(Modifier.height(18.dp))
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (all.lesson == null) {
                Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(say("Subject"), color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        all.subjects.forEach { one -> Chip(one.name, one.id == subject) { subject = one.id } }
                    }
                }
            }
            Words(say("Your question"), body, { body = it }, lines = 5, most = 2000)
            if (all.anonymous) Turn(say("Hide my name from classmates"), say("Your teacher will still see it."), hidden) { hidden = it }
            MainButton(say("Send"), {
                val fields = buildMap {
                    put("subject_id", JsonPrimitive(subject))
                    all.lesson?.let { put("lesson_id", JsonPrimitive(it.id)) }
                    put("body", JsonPrimitive(body.trim()))
                    if (hidden) put("is_anonymous", JsonPrimitive(1))
                }
                s.lms.send(form, JsonObject(fields)) { done ->
                    s.lms.drafts.remove(path)
                    s.lms.follow(done.to, path)
                }
            }, enabled = body.isNotBlank() && subject > 0, busy = form in busy)
            if (subject == 0L && body.isNotBlank()) Text(say("Please choose the subject."), color = c.onSurfaceVariant, fontSize = 14.sp)
        }
    }
}

@Composable
internal fun MarksPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Marks.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = { Hero(say("Marks"), say("Only what has been published.")) }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        if (all.sheet) {
            QuietButton(say("Result sheet"), { s.lms.go("learn/marks/sheet") })
            Spacer(Modifier.height(14.dp))
        }
        if (all.grades.isEmpty() && all.tasks.isEmpty() && all.quizzes.isEmpty()) Nothing(say("No marks yet."), AppIcons.Mark)
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            all.grades.forEach { g ->
                val ink = subjectInk(g.colour)
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(g.subject, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 22.sp)
                            Text(g.on, color = c.onSurfaceVariant, fontSize = 13.sp)
                        }
                        Ring(g.part, g.total, digits("100"), 76, ink, c.onSurface)
                    }
                    Points(g.parts, ink)
                }
            }
        }
        if (all.tasks.isNotEmpty()) {
            Heading(say("Assignments"))
            Lines(all.tasks, AppIcons.Pen, s.lms::go)
        }
        if (all.quizzes.isNotEmpty()) {
            Heading(say("Quizzes"))
            Lines(all.quizzes, AppIcons.Quiz, s.lms::go)
        }
    }
}

@Composable
internal fun AttendancePage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Presence.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val none = all.subjects.isEmpty()
    PageBody(path, leaf, s.lms, top = {
        Hero(say("My attendance"), colour = if (all.low) Color(0xFF8A3B12) else Color(0xFF12633F), card = if (none) null else ({
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    Ring(all.part, "${all.percent}%", null, 104, Yellow, Color.White)
                    Text(all.words, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.weight(1f))
                }
        }))
    }) {
        Spacer(Modifier.height(18.dp))
        if (none) Nothing(say("No roll call yet."), AppIcons.Calendar)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            all.subjects.forEach { one ->
                Card {
                    Row(Modifier.padding(bottom = 10.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(one.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                            Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
                        }
                        Tag("${one.percent}%", if (one.low) "r" else "g")
                    }
                    Meter(one.part, if (one.low) c.error else subjectInk(one.colour))
                }
            }
        }
        if (all.online.isNotEmpty()) {
            Heading(say("Online classes"))
            Lines(all.online, AppIcons.Video, s.lms::go)
        }
        if (all.google) {
            Spacer(Modifier.height(12.dp))
            QuietButton(say("Google account"), { s.lms.go("learn/online") })
        }
        if (all.missed.isNotEmpty()) {
            Heading(say("Classes missed"))
            Card {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    all.missed.forEach { one ->
                        Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
                            Text(one.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun TeachingPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Diary.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = {
        Hero(say("Practice teaching"), listOfNotNull(all.school, all.observer).joinToString(", "), Blue, card = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                Ring(all.part, all.count, all.goal, 104, Yellow, Color.White)
                Text(say("Add each class on the day you teach it, while you remember it."), color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 21.sp, modifier = Modifier.weight(1f))
            }
        })
    }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        MainButton(say("Add a class"), { s.lms.go("learn/teaching/edit") }, icon = AppIcons.Plus)
        Spacer(Modifier.height(14.dp))
        if (all.rows.isEmpty()) {
            Nothing(say("No classes yet. Add one after each class you teach."), AppIcons.School)
        } else {
            Lines(all.rows, AppIcons.School, s.lms::go)
            More(path, leaf, s.lms)
            Spacer(Modifier.height(12.dp))
            QuietButton(say("Portfolio PDF"), { s.lms.go("learn/teaching/portfolio") })
        }
    }
}

/** What the observer gave. */
@Composable
internal fun Observed(seen: Taught.Seen, s: Place) {
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.Bottom) {
        Text(seen.score, color = toneInk("g"), fontWeight = FontWeight.ExtraBold, fontSize = 40.sp, lineHeight = 44.sp)
        Text(" / ${seen.most}", color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 19.sp, modifier = Modifier.padding(bottom = 4.dp))
    }
    Text(seen.by, color = c.onSurfaceVariant, fontSize = 13.sp)
    Points(seen.lines, c.primary)
    if (!seen.comment.isNullOrBlank()) {
        Spacer(Modifier.height(16.dp))
        Prose(seen.comment, s.vm::openLink)
    }
}

@Composable
internal fun TaughtPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Taught.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, Blue, action = { if (!s.lms.teacher) SoftIcon(AppIcons.Pen, say("Change")) { s.lms.go("learn/teaching/edit/${one.id}") } }) }) {
        Spacer(Modifier.height(18.dp))
        one.observe?.let {
            MainButton(if (one.seen == null) say("Observe") else say("Change the points"), { s.lms.go(it) }, icon = AppIcons.School)
            Spacer(Modifier.height(14.dp))
        }
        one.seen?.let { Card { Observed(it, s) } }
        one.plan.forEach { part ->
            Heading(part.title)
            Card { Prose(part.text, s.vm::openLink) }
        }
        if (one.plan.isEmpty() && one.seen == null) Nothing(say("The lesson plan is not written yet."), AppIcons.Pen)
        if (one.canDelete) Sure(say("Delete the class"), say("Delete this class from the diary?"), path, path, s)
    }
}

@Composable
internal fun EditTaughtPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, TaughtForm.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var topic by draft(s.lms, "$path#topic", one.topic.orEmpty())
    var form by draft(s.lms, "$path#class", one.grade.orEmpty())
    var day by draft(s.lms, "$path#day", one.day)
    val plan = one.plan.map { it to draft(s.lms, "$path#${it.field}", it.text.orEmpty()) }
    PageBody(path, leaf, s.lms, top = { Hero(if (one.id == null) say("Add a class") else say("Change the class"), say("Fill this in and the lesson plan becomes a neat PDF."), Blue) }) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (one.fixed) {
                Tip(listOfNotNull(one.topic, one.grade, shortDate(one.day)).joinToString(", ") + ". " + say("It was observed, so these stay as they are."))
            } else {
                Words(say("Topic"), topic, { topic = it }, most = 200, single = true)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Words(say("Class"), form, { form = it }, most = 100, single = true)
                    if (one.classes.isNotEmpty()) {
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) { one.classes.forEach { name -> Chip(name, name == form) { form = name } } }
                    }
                }
                DayField(say("Day"), day, { day = it })
            }
            plan.forEach { (part, text) -> Words(part.title, text.value, { text.value = it }, lines = if (part.field == "steps") 6 else 3) }
            MainButton(say("Save"), {
                val fields = buildMap {
                    if (!one.fixed) {
                        put("topic", topic)
                        put("class", form)
                        put("day", day)
                    }
                    plan.forEach { (part, text) -> put(part.field, text.value) }
                }
                s.lms.send(path, JsonObject(fields.mapValues { JsonPrimitive(it.value.trim()) })) { done ->
                    s.lms.drafts.keys.removeAll { it.startsWith("$path#") }
                    s.lms.follow(done.to, path)
                }
                // Words that are older than the website's would be written over them.
            }, enabled = !leaf.kept && !leaf.loading && leaf.error == null && (one.fixed || (topic.isNotBlank() && form.isNotBlank())), busy = path in busy, icon = AppIcons.Check)
        }
    }
}

@Composable
internal fun NoticesPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Notices.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = { Hero(say("What is new")) }) {
        Spacer(Modifier.height(18.dp))
        if (all.rows.isEmpty()) return@PageBody Nothing(say("Nothing new."), AppIcons.Bell)
        Card(padding = 0) {
            all.rows.forEachIndexed { i, one ->
                if (i > 0) Box(Modifier.fillMaxWidth().padding(start = 68.dp).height(1.dp).background(c.outlineVariant))
                val to = one.path
                Row(
                    Modifier.fillMaxWidth().background(if (one.new) c.primary.copy(alpha = 0.07f) else Color.Transparent).then(if (to == null) Modifier else Modifier.clickable(role = Role.Button) { s.lms.go(to) }).heightIn(min = 66.dp).padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {},
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(c.primary.copy(alpha = if (one.new) 0.18f else 0.08f)), contentAlignment = Alignment.Center) { Icon(noticeIcon(one.icon), contentDescription = null, Modifier.size(20.dp), tint = c.primary) }
                    Column(Modifier.weight(1f)) {
                        Text(one.title, color = c.onSurface, fontWeight = if (one.new) FontWeight.ExtraBold else FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp)
                        Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
                    }
                    if (one.new) {
                        val fresh = say("New")
                        Box(Modifier.size(9.dp).clip(CircleShape).background(c.error).semantics { contentDescription = fresh })
                    }
                }
            }
        }
        More(path, leaf, s.lms)
    }
}

/** A notice from the college, whole, with its file. Opening it is reading it. */
@Composable
internal fun NoticePage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Notified.serializer()) ?: return Unreadable(path, s.lms)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = { Hero(one.title.ifEmpty { say("Notice") }, one.sub.ifEmpty { null }) }) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            // Taken back, or not for this one.
            one.notice?.let { Nothing(it, AppIcons.Bell) }
            if (!one.body.isNullOrBlank()) Card { SelectionContainer { Prose(one.body, s.vm::openLink) } }
            one.file?.let {
                Shown(it, one.title, s.lms)
                if (it.kind == "other") Text(it.name, color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Download(it, one.title, s.lms, busy)
            }
        }
    }
}

private fun noticeIcon(name: String?): ImageVector = when (name) {
    "film" -> AppIcons.Video
    "pen", "back" -> AppIcons.Pen
    "quiz" -> AppIcons.Quiz
    "chat" -> AppIcons.Chat
    "mark" -> AppIcons.Mark
    "clock" -> AppIcons.Clock
    "book" -> AppIcons.Book
    "folder" -> AppIcons.Folder
    "school" -> AppIcons.School
    "calendar" -> AppIcons.Calendar
    "done" -> AppIcons.Check
    else -> AppIcons.Bell
}
