package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Asked
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Course
import bd.edu.ittc.my.learn.Courses
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Lesson
import bd.edu.ittc.my.learn.Material
import bd.edu.ittc.my.learn.Materials
import bd.edu.ittc.my.learn.Recorded
import bd.edu.ittc.my.learn.Step
import bd.edu.ittc.my.learn.Subject
import bd.edu.ittc.my.learn.Week
import bd.edu.ittc.my.learn.pathOf
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.net.URLEncoder
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The LMS's subjects, lessons, materials and routine.

@Composable
internal fun RoutinePage(path: String, s: Place) {
    var from by rememberSaveable { mutableStateOf(path.substringAfter("from=", "").take(10)) }
    val key = if (from.isEmpty()) "learn/routine" else "learn/routine?from=$from"
    val leaf = s.leaf(key)
    val week = read(leaf.sheet, Week.serializer())
    // The day pressed, and those after it; at first today.
    var day by rememberSaveable(key) { mutableStateOf<Int?>(null) }
    val shown = (day ?: week?.days?.indexOfFirst { it.today } ?: 0).coerceIn(0, (week?.days.orEmpty().size - 1).coerceAtLeast(0))
    PageBody(key, leaf, s.lms, top = {
        Hero(say("Routine")) {
            Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                SoftIcon(AppIcons.Before, say("The week before")) { week?.let { from = it.before } }
                Text(week?.title.orEmpty(), color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold, fontSize = 16.sp, textAlign = TextAlign.Center, modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite })
                SoftIcon(AppIcons.Next, say("The week after")) { week?.let { from = it.after } }
            }
            if (week != null && week.days.size > 1) DayStrip(week.days, shown) { day = it }
        }
    }) {
        when {
            week == null -> Waiting(key, leaf, s.lms)
            week.days.isEmpty() -> {
                Spacer(Modifier.height(18.dp))
                Nothing(say("No classes this week."), AppIcons.Calendar)
            }
            else -> week.days.drop(shown).forEach { day ->
                Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(day.title, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, modifier = Modifier.semantics { heading() })
                    Text(day.sub, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    if (day.today) Tag(say("Today"), "b")
                }
                Classes(day.classes, s.vm::openLink, s.lms::go) { s.lms.send(it, method = "DELETE") { s.lms.load(key) } }
            }
        }
    }
}

@Composable
internal fun SubjectsPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Courses.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = { Hero(if (s.lms.teacher) say("My subjects") else say("Subjects"), all.batch) }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        if (all.subjects.isEmpty()) Nothing(say("No subjects yet."), AppIcons.Book)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { all.subjects.forEach { CourseCard(it) { s.lms.go("learn/subjects/${it.id}") } } }
    }
}

private val TABS = listOf("lessons", "recordings", "materials", "work", "questions")

@Composable
internal fun SubjectPage(path: String, first: Leaf, s: Place) {
    val base = path.substringBefore('?')
    var tab by rememberSaveable { mutableStateOf(path.substringAfter("show=", "").takeIf { it in TABS } ?: "lessons") }
    val key = if (tab == "lessons") base else "$base?show=$tab"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Subject.serializer())
    // The top stays while another tab comes.
    val course = (seen ?: read(first.sheet, Subject.serializer()))?.subject ?: return Unreadable(path, s.lms)
    val names = listOf(say("Lessons"), say("Recordings"), say("Materials"), say("Assignments"), say("Questions"))
    PageBody(key, leaf, s.lms, top = {
        SubjectTop(course)
        Pills(Modifier.padding(top = 14.dp)) { names.forEachIndexed { i, name -> Chip(name, TABS[i] == tab) { tab = TABS[i] } } }
    }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        seen?.add?.let {
            MainButton(it.title, { s.lms.go(it.to) }, icon = AppIcons.Plus)
            Spacer(Modifier.height(14.dp))
        }
        when {
            seen == null -> Waiting(key, leaf, s.lms)
            tab == "recordings" -> {
                if (seen.missing.isNotEmpty()) {
                    Heading(say("Recording not added yet"))
                    Lines(seen.missing, AppIcons.Video, s.lms::go)
                    if (seen.rows.isNotEmpty()) Heading(say("Added"))
                }
                if (seen.rows.isNotEmpty()) Lines(seen.rows, AppIcons.Video, s.lms::go) else if (seen.missing.isEmpty()) Nothing(say("No recordings yet."), AppIcons.Video)
            }
            tab == "materials" -> if (seen.rows.isEmpty()) Nothing(say("No materials yet."), AppIcons.Folder) else Lines(seen.rows, null, s.lms::go)
            tab == "work" -> if (seen.rows.isEmpty()) Nothing(say("No assignments yet."), AppIcons.Pen) else Lines(seen.rows, AppIcons.Pen, s.lms::go)
            tab == "questions" -> {
                Questions(seen.questions, s.lms::go)
                if (!s.lms.teacher) {
                    Spacer(Modifier.height(12.dp))
                    QuietButton(say("Ask a question"), { s.lms.go("learn/questions/ask?subject=${course.id}") })
                }
            }
            seen.chapters.isEmpty() -> Nothing(say("No lessons yet."), AppIcons.Book)
            else -> Path(seen.chapters, course.colour, s.lms::go)
        }
    }
}

/** Whose subject it is, and how far the trainee is in it. */
@Composable
private fun SubjectTop(course: Course) {
    OnBar(course.name)
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(course.colour)
    val said = listOfNotNull(course.by, course.lessons)
    if (said.isEmpty() && course.done.isEmpty()) return
    Column(Modifier.fillMaxWidth().padding(horizontal = Edge).padding(top = 16.dp)) {
        Row(Modifier.semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(46.dp).clip(RoundedCornerShape(13.dp)).background(ink.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) { Icon(AppIcons.Book, contentDescription = null, Modifier.size(22.dp), tint = ink) }
            Column(Modifier.weight(1f)) {
                Text(said.joinToString(", ").ifEmpty { course.name }, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                if (course.done.isNotEmpty()) Text(course.done, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
            }
        }
        if (course.done.isNotEmpty()) Meter(course.part, ink, Modifier.padding(top = 12.dp))
    }
}

/** The days of the week that have classes: one is pressed and the list begins there. */
@Composable
private fun DayStrip(days: List<Week.Day>, on: Int, onPick: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.padding(top = 14.dp).fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        days.forEachIndexed { i, one ->
            val here = i == on
            val label = "${one.title}, ${one.sub}"
            Column(
                Modifier.weight(1f).widthIn(max = 72.dp).clip(RoundedCornerShape(12.dp)).background(if (here) c.primary else c.surface).border(1.dp, if (here) c.primary else c.outlineVariant, RoundedCornerShape(12.dp))
                    .selectable(here, role = Role.Tab) { onPick(i) }.semantics { contentDescription = label }.padding(vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                val ink = if (here) c.onPrimary else c.onSurface
                Fitting(shortDay(one.title), TextStyle(color = ink.copy(alpha = 0.8f)), 1, 7, 12, Modifier.clearAndSetSemantics {})
                Fitting(one.sub.substringBefore(' '), TextStyle(color = ink, fontWeight = FontWeight.ExtraBold), 1, 10, 16, Modifier.clearAndSetSemantics {})
            }
        }
    }
}

/** "Tue" of "Tuesday", and the Bangla name without its end. */
internal fun shortDay(name: String): String = if (name.all { it < '\u0100' }) name.take(3) else name.removeSuffix("বার")

/** The way through a subject: its chapters one under the other on a line, the one the trainee is in open. */
@Composable
private fun Path(chapters: List<Subject.Chapter>, colour: Int, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(colour)
    val here = chapters.indexOfFirst { it.here }.coerceAtLeast(0)
    // Pressed by the trainee: open or shut against what it would be.
    var turned by rememberSaveable { mutableStateOf(listOf<Int>()) }
    chapters.forEachIndexed { i, one ->
        val all = one.lessons.isNotEmpty() && one.done == one.lessons.size
        val open = (i == here || chapters.size < 3) != (i in turned)
        val passed = all && i < chapters.size - 1
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.width(38.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                val filled = all
                Box(
                    Modifier.padding(top = 6.dp).size(38.dp).clip(CircleShape).background(if (filled) subjectColour(colour) else c.surface).border(2.5.dp, if (filled || one.here) ink else c.outlineVariant, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    if (filled) Icon(AppIcons.Check, contentDescription = null, Modifier.size(18.dp), tint = Color.White) else Text(digits("${i + 1}"), color = if (one.here) ink else c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                }
                if (i < chapters.size - 1) Box(Modifier.weight(1f).width(2.5.dp).background(if (passed) ink else c.outlineVariant))
            }
            Column(Modifier.weight(1f).padding(bottom = 14.dp)) {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).toggleable(open, role = Role.Button) { turned = if (i in turned) turned - i else turned + i }
                        .semantics { stateDescription = if (open) say("Open") else say("Shut") }.heightIn(min = 50.dp).padding(vertical = 5.dp),
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(one.title, color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, lineHeight = 21.sp)
                    val n = one.lessons.size
                    Text(
                        listOfNotNull(if (n == 1) say("1 lesson") else say("{0} lessons", n), if (all) say("finished") else if (one.done > 0) say("{0} finished", one.done) else null).joinToString(", "),
                        color = c.onSurfaceVariant, fontSize = 13.5.sp,
                    )
                }
                if (open) Box(Modifier.padding(top = 6.dp)) { Steps(one.lessons, ink, onOpen) }
            }
        }
    }
}

/** Lessons on one card. */
@Composable
private fun Steps(lessons: List<Step>, ink: Color, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(padding = 0) {
        lessons.forEachIndexed { i, one ->
            if (i > 0) Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp).height(1.dp).background(c.outlineVariant))
            val open = one.opens == null
            Row(
                Modifier.fillMaxWidth().then(if (open) Modifier.clickable(role = Role.Button) { onOpen("learn/subjects/lesson/${one.id}") } else Modifier).background(if (one.here) ink.copy(alpha = 0.07f) else Color.Transparent)
                    .heightIn(min = 58.dp).padding(horizontal = 14.dp, vertical = 9.dp).semantics(mergeDescendants = true) {},
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                val icon = when {
                    !open -> AppIcons.Lock
                    one.done -> AppIcons.Check
                    one.kind == "video" -> AppIcons.Video
                    one.kind == "file" -> AppIcons.Document
                    else -> AppIcons.Book
                }
                Icon(icon, contentDescription = if (one.done) say("Finished") else null, Modifier.size(21.dp), tint = if (one.here || one.done) ink else c.onSurfaceVariant)
                Column(Modifier.weight(1f)) {
                    Text(one.title, color = if (one.here) ink else if (open) c.onSurface else c.onSurfaceVariant, fontWeight = if (one.here) FontWeight.ExtraBold else FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp)
                    Text(one.opens ?: one.sub, color = c.onSurfaceVariant, fontSize = 12.5.sp)
                }
                if (one.hidden) Tag(say("Hidden"), "")
                if (one.here) Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = ink)
            }
        }
    }
}

@Composable
internal fun LessonPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Lesson.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(one.subject.colour)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, subjectColour(one.subject.colour), action = { one.edit?.let { edit -> SoftIcon(AppIcons.Pen, say("Change")) { s.lms.go(edit) } } }) }) {
        Spacer(Modifier.height(18.dp))
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            one.video?.let { Film(it, one.title, s.vm.learnSite, s.vm::openLink) }
            one.file?.let {
                Shown(it, one.title, s.lms)
                Download(it, one.title, s.lms, busy)
            }
            if (!one.body.isNullOrBlank()) Card { Prose(one.body, s.vm::openLink) }
            val form = "learn/subjects/lesson/${one.id}/done"
            if (s.lms.teacher) {
                one.add?.let { QuietButton(say("Add a material"), { s.lms.go(it) }) }
            } else if (one.done) {
                DoneButton(form in busy) { s.lms.send(form, JsonObject(mapOf("done" to JsonPrimitive(0)))) { s.lms.load(path) } }
            } else {
                MainButton(say("Mark as finished"), { s.lms.send(form, JsonObject(mapOf("done" to JsonPrimitive(1)))) { s.lms.load(path) } }, busy = form in busy, icon = AppIcons.Check)
            }
            one.next?.let { next ->
                Row(
                    Modifier.fillMaxWidth().clip(Soft).background(ink.copy(alpha = 0.11f)).clickable(role = Role.Button) { pathOf(next.go)?.let(s.lms::follow) }.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(say("Next lesson"), color = c.onSurfaceVariant, fontSize = 13.sp)
                        Text(next.title, color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 16.5.sp, lineHeight = 21.sp)
                    }
                    Icon(AppIcons.Arrow, contentDescription = null, Modifier.size(22.dp), tint = ink)
                }
            }
        }
        if (!s.lms.teacher) {
            Heading(say("My notes"))
            MyNote("learn/subjects/lesson/${one.id}/note", one.note.orEmpty(), leaf, s.lms)
        }
        if (one.materials.isNotEmpty()) {
            Heading(say("Materials for this lesson"))
            Lines(one.materials, null, s.lms::go)
        }
        if (one.chapter.size > 1) {
            Heading(say("In this chapter"))
            Steps(one.chapter, ink) { if (it != path) s.lms.follow(it) }
        }
        Heading(say("Questions on this lesson"))
        Questions(one.questions, s.lms::go)
        if (!s.lms.teacher) {
            Spacer(Modifier.height(12.dp))
            QuietButton(say("Ask a question"), { s.lms.go("learn/questions/ask?lesson=${one.id}") })
        }
    }
}

/** The recording of a class: the video, and its parts to go to. */
@Composable
internal fun RecordingPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Recorded.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(one.subject.colour)
    // The part that was pressed; pressed again, it begins again.
    var part by remember(path) { mutableStateOf(-1) }
    var pressed by remember(path) { mutableStateOf(0) }
    PageBody(path, leaf, s.lms, top = { Hero(one.title, listOf(one.subject.name, one.sub).joinToString(", "), subjectColour(one.subject.colour), action = { one.edit?.let { edit -> SoftIcon(AppIcons.Pen, say("Change")) { s.lms.go(edit) } } }) }) {
        Spacer(Modifier.height(18.dp))
        one.video?.let { key(pressed) { Film(it, one.title, s.vm.learnSite, s.vm::openLink, from = one.parts.getOrNull(part)?.at) } }
        one.drive?.let { Film(it, one.title, s.vm.learnSite, s.vm::openLink, drive = true) }
        if (one.parts.isNotEmpty()) {
            Heading(say("Parts of the class"))
            Card(padding = 0) {
                one.parts.forEachIndexed { i, p ->
                    if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                    val on = i == part
                    Row(
                        Modifier.fillMaxWidth().background(if (on) ink.copy(alpha = 0.1f) else Color.Transparent).selectable(selected = on, role = Role.Button) {
                            part = i
                            pressed++
                        }.heightIn(min = 54.dp).padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Text(p.clock, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                        Text(p.name, color = c.onSurface, fontWeight = if (on) FontWeight.ExtraBold else FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        if (!s.lms.teacher) {
            Spacer(Modifier.height(16.dp))
            QuietButton(say("Ask a question"), { s.lms.go("learn/questions/ask?subject=${one.subject.id}") })
        }
        if (one.others.isNotEmpty()) {
            Heading(say("Other recordings"))
            Lines(one.others, AppIcons.Video, s.lms::follow)
        }
    }
}

/** Finished: pressed again it is not. */
@Composable
private fun DoneButton(busy: Boolean, onUndo: () -> Unit) {
    val green = toneInk("g")
    val undo = say("Press to undo")
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(Round).border(1.5.dp, green, Round).clickable(enabled = !busy, role = Role.Button, onClickLabel = undo, onClick = onUndo).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(AppIcons.Check, contentDescription = null, Modifier.size(22.dp), tint = green)
        Text(say("Finished"), color = green, fontWeight = FontWeight.Bold, fontSize = 17.sp, modifier = Modifier.weight(1f))
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = green, strokeWidth = 2.dp)
    }
}

/** The trainee's own note: it saves itself a moment after the last letter, and when the page is left. */
@Composable
private fun MyNote(form: String, saved: String, leaf: Leaf, lms: Academic) {
    val c = MaterialTheme.colorScheme
    // Null until something is typed here: what the website has is shown.
    var typed by remember(form) { mutableStateOf(lms.drafts[form]) }
    var state by remember(form) { mutableIntStateOf(if (typed != null) 2 else 0) }
    val busy by lms.busy.collectAsStateWithLifecycle()

    fun save() {
        val text = lms.drafts[form] ?: return
        lms.send(form, JsonObject(mapOf("note" to JsonPrimitive(text))), "PUT", failed = { state = 2 }) {
            // More may have been typed meanwhile.
            lms.wrote(form, text)
            if (lms.drafts[form] == text) {
                lms.drafts.remove(form)
                state = 1
            }
        }
    }
    LaunchedEffect(typed, form in busy) {
        if (typed == null || form in busy || lms.drafts[form] == null) return@LaunchedEffect
        delay(if (state == 2) 15_000 else 1200)
        save()
    }
    DisposableEffect(form) { onDispose { save() } }
    OutlinedTextField(
        value = typed ?: lms.textOf(form, saved, leaf),
        onValueChange = {
            typed = it.take(20_000)
            lms.drafts[form] = it.take(20_000)
            state = 0
        },
        placeholder = { Text(say("Write what you want to remember"), color = c.onSurfaceVariant) },
        minLines = 4,
        shape = Soft,
        // An old copy of the note would be written over a newer one.
        enabled = typed != null || !(leaf.kept || leaf.loading || leaf.error != null),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = c.surface, focusedContainerColor = c.surface, disabledContainerColor = c.surface, unfocusedBorderColor = c.outlineVariant, disabledBorderColor = c.outlineVariant, disabledTextColor = c.onSurface),
        modifier = Modifier.fillMaxWidth().semantics { contentDescription = say("My notes") },
    )
    Text(
        when (state) {
            1 -> say("Saved. Only you can see it.")
            2 -> say("Not saved. Please check the internet.")
            else -> say("Saved as you type. Only you can see it.")
        },
        color = if (state == 2) c.error else c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** Keeps [file] on the phone and opens it in the phone's own app. */
@Composable
internal fun Download(file: Attached, title: String, lms: Academic, busy: Set<String>) {
    if (!file.keep) return
    val files = phoneFiles()
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(Round).border(1.5.dp, c.outline, Round).clickable(enabled = file.url !in busy, role = Role.Button) {
            lms.download(file.url, files.toKeep(file, title)) { lms.say(if (files.open(it)) say("Saved. It also opens without internet.") else say("Saved, but this phone has no app that opens it.")) }
        }.padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(AppIcons.Download, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
        Text(say("Download"), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.weight(1f))
        if (file.url in busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(file.size, color = c.onSurfaceVariant, fontSize = 13.sp)
    }
}

/** Questions as cards, with the answer the college thinks best. */
@Composable
internal fun Questions(list: List<Asked>, onOpen: (String) -> Unit) {
    if (list.isEmpty()) return Nothing(say("No questions yet."), AppIcons.Chat)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { list.forEach { q -> QuestionCard(q) { onOpen("learn/questions/${q.id}") } } }
}

@Composable
internal fun QuestionCard(q: Asked, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(onClick = onOpen) {
        if (q.pinned) Box(Modifier.padding(bottom = 8.dp)) { Tag(say("Pinned"), "b") }
        Text(q.body, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 21.sp, maxLines = 4, overflow = TextOverflow.Ellipsis)
        Text(q.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 4.dp))
        q.answers.firstOrNull()?.let { a ->
            Row(Modifier.padding(top = 10.dp).fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.width(3.dp).fillMaxHeight().clip(CircleShape).background(toneInk("g")))
                Text(a.body ?: say("A spoken answer"), color = c.onSurface, fontSize = 14.5.sp, lineHeight = 20.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
        Text(
            when (q.count) {
                0 -> say("No answer yet")
                1 -> say("1 answer")
                else -> say("{0} answers", q.count)
            },
            color = if (q.count == 0) c.onSurfaceVariant else toneInk("g"), fontWeight = FontWeight.SemiBold, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp),
        )
    }
}

@Composable
internal fun MaterialsPage(path: String, first: Leaf, s: Place) {
    var kind by rememberSaveable { mutableStateOf("") }
    var words by rememberSaveable { mutableStateOf("") }
    var typed by rememberSaveable { mutableStateOf("") }
    var shelf by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(typed) {
        delay(500)
        words = typed.trim()
    }
    val query = listOfNotNull(kind.takeIf { it.isNotEmpty() }?.let { "kind=$it" }, words.takeIf { it.isNotEmpty() }?.let { "q=" + URLEncoder.encode(it, "UTF-8") }).joinToString("&")
    val key = if (query.isEmpty()) "learn/materials" else "learn/materials?$query"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Materials.serializer())
    val kinds = (seen ?: read(first.sheet, Materials.serializer()))?.kinds.orEmpty()
    PageBody(key, leaf, s.lms, top = {
        Hero(say("Materials"), say("Slides, notes, PDFs and more from all your subjects."), action = { SoftIcon(AppIcons.Download, say("Files on this phone")) { shelf = true } }) {
            Search(typed, say("Search by name or subject")) { typed = it }
        }
    }) {
        s.Fee(leaf)
        Row(Modifier.padding(top = 14.dp, bottom = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            kinds.filter { it.size == 2 }.forEach { (value, name) -> Chip(name, value == kind) { kind = value } }
        }
        when {
            seen == null -> Waiting(key, leaf, s.lms)
            seen.rows.isEmpty() -> Nothing(say("Nothing found."), AppIcons.Folder)
            else -> {
                Lines(seen.rows, null, s.lms::go)
                More(key, leaf, s.lms)
            }
        }
    }
    if (shelf) Shelf(s.lms) { shelf = false }
}

/** A search field on a page's top. */
@Composable
internal fun Search(value: String, hint: String, onChange: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val keyboard = LocalSoftwareKeyboardController.current
    BasicTextField(
        value, { onChange(it.take(80)) },
        Modifier.padding(top = 14.dp).fillMaxWidth().semantics { contentDescription = say("Search") },
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontSize = 15.5.sp),
        cursorBrush = SolidColor(c.primary),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { keyboard?.hide() }),
        decorationBox = { field ->
            Row(Modifier.clip(RoundedCornerShape(14.dp)).background(c.surface).border(1.dp, c.outline, RoundedCornerShape(14.dp)).heightIn(min = 50.dp).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(AppIcons.Search, contentDescription = null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
                Box(Modifier.weight(1f)) {
                    if (value.isEmpty()) Text(hint, color = c.onSurfaceVariant, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    field()
                }
                if (value.isNotEmpty()) {
                    val clear = say("Clear")
                    Box(Modifier.size(48.dp).clickable(role = Role.Button) { onChange("") }.semantics { contentDescription = clear }, contentAlignment = Alignment.Center) { Icon(AppIcons.Cross, contentDescription = null, Modifier.size(16.dp), tint = c.onSurfaceVariant) }
                }
            }
        },
    )
}

/** One of a few to choose from. */
@Composable
internal fun Chip(name: String, on: Boolean, side: Int = 16, onPick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        Modifier.heightIn(min = 44.dp).clip(CircleShape).background(if (on) c.primary else c.surface).border(1.dp, if (on) c.primary else c.outlineVariant, CircleShape).selectable(on, role = Role.Tab, onClick = onPick).padding(horizontal = side.dp),
        contentAlignment = Alignment.Center,
    ) { Text(name, color = if (on) c.onPrimary else c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
}

@Composable
internal fun MaterialPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Material.serializer()) ?: return Unreadable(path, s.lms)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val form = "learn/materials/${one.id}/star"
    PageBody(path, leaf, s.lms, top = {
        Hero(one.title, one.sub, subjectColour(one.colour), action = {
            if (s.lms.teacher) {
                one.edit?.let { edit -> SoftIcon(AppIcons.Pen, say("Change")) { s.lms.go(edit) } }
            } else SoftIcon(AppIcons.Star, if (one.starred) say("Saved for later. Press to undo") else say("Save for later"), on = one.starred) {
                s.lms.send(form, JsonObject(mapOf("on" to JsonPrimitive(if (one.starred) 0 else 1)))) { s.lms.load(path) }
            }
        })
    }) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (one.kind == "note") Card { Prose(one.body, s.vm::openLink) }
            one.link?.let { link -> MainButton(say("Open the link"), { s.vm.openLink(link) }) }
            one.file?.let { Shown(it, one.title, s.lms) }
            one.wait?.let { Tip(it) }
            one.download?.let { Download(it, one.title, s.lms, busy) }
        }
    }
}
