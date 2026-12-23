package bd.edu.ittc.my.ui

import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Classes
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.LearnFiles
import bd.edu.ittc.my.learn.Line
import bd.edu.ittc.my.learn.Repo
import bd.edu.ittc.my.util.say
import java.net.URLEncoder
import kotlinx.coroutines.delay

// The teachers' repository: slides and other files of every class of every subject. What is saved on the phone opens
// without internet.

@Composable
internal fun RepoPage(path: String, first: Leaf, s: Place) {
    var course by rememberSaveable { mutableStateOf("") }
    var words by rememberSaveable { mutableStateOf("") }
    var typed by rememberSaveable { mutableStateOf("") }
    var shelf by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(typed) {
        delay(500)
        words = typed.trim()
    }
    val query = listOf("course" to course, "q" to words).filter { it.second.isNotEmpty() }.joinToString("&") { "${it.first}=" + URLEncoder.encode(it.second, "UTF-8") }
    val key = if (query.isEmpty()) path else "$path?$query"
    val leaf = s.leaf(key)
    val seen = read(leaf.sheet, Repo.serializer())
    val courses = (seen ?: read(first.sheet, Repo.serializer()))?.courses.orEmpty()
    PageBody(key, leaf, s.lms, top = {
        Hero(say("Teachers' repository"), say("Slides and files of every subject, class by class"), onBack = s.back, action = { RoundIcon(AppIcons.Download, say("Files on this phone")) { shelf = true } }) {
            Search(typed, say("Subject, class or file")) { typed = it }
        }
    }) {
        if (courses.size > 1) {
            Row(Modifier.padding(top = 14.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(say("All"), course.isEmpty()) { course = "" }
                courses.forEach { name -> Chip(name, name == course) { course = name } }
            }
        }
        Spacer(Modifier.height(14.dp))
        when {
            seen == null -> Waiting(key, leaf, s.lms)
            seen.found != null -> {
                if (seen.found.isEmpty()) Nothing(say("Nothing found."), AppIcons.Search) else Lines(seen.found, null, s.lms::go)
                seen.more?.let { Tip(it, Modifier.padding(top = 12.dp)) }
            }
            else -> {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    seen.asked.forEach { ask -> Lines(listOf(Line(to = ask.to, title = ask.title, sub = say("Press to add them"))), AppIcons.Bell, s.lms::go) }
                    if (seen.subjects.isEmpty()) Nothing(say("No subjects yet."), AppIcons.Book)
                    seen.subjects.forEach { SubjectShelf(it) { s.lms.go("teachers/${it.id}") } }
                }
                if (seen.late.isNotEmpty()) {
                    Heading(say("Added lately"))
                    Lines(seen.late, null, s.lms::go)
                }
            }
        }
    }
    if (shelf) Shelf(s.lms) { shelf = false }
}

/** A subject, and for each class a piece of the line below it: full with slides, half with other files only. */
@Composable
private fun SubjectShelf(one: Repo.Of, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(one.colour)
    Card(onClick = onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                Text(one.name, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 16.5.sp, lineHeight = 21.sp)
                if (one.courses.isNotEmpty()) Text(one.courses, color = c.onSurfaceVariant, fontSize = 13.sp)
            }
            if (one.mine) Tag(say("Yours"), "b")
        }
        if (one.states.isNotEmpty()) {
            val none = c.outlineVariant
            Canvas(Modifier.padding(top = 12.dp).fillMaxWidth().height(8.dp)) {
                val gap = if (one.states.size > 60) 0f else 2.dp.toPx()
                val wide = (size.width - gap * (one.states.size - 1)) / one.states.size
                one.states.forEachIndexed { i, state ->
                    drawRoundRect(when (state) { "slides" -> ink; "some" -> ink.copy(alpha = 0.4f); else -> none }, Offset(i * (wide + gap), 0f), Size(wide, size.height), CornerRadius(2.dp.toPx()))
                }
            }
        }
        Text(one.ready, color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
    }
}

/** A subject's classes; with "?class=3" that class and its files. Both come together from the website. */
@Composable
internal fun RepoSubjectPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Classes.serializer()) ?: return Unreadable(path, s.lms)
    val files = phoneFiles()
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    // Files come and go with what is brought, and on the list of files.
    var turn by remember { mutableStateOf(0) }
    val saved = remember(busy, turn) { files.inRepo() }
    val id = path.substringAfter("?class=", "").toLongOrNull()
    val at = all.classes.indexOfFirst { it.id == id }
    if (at >= 0) return ClassPage(path, leaf, all, at, saved, busy, files, s)
    var shelf by rememberSaveable { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = {
        Hero(all.name, listOfNotNull(all.courses.ifEmpty { null }, all.by).joinToString(", "), subjectColour(all.colour), s.back, action = { RoundIcon(AppIcons.Download, say("Files on this phone")) { shelf = true } }) {
            Text(all.ready, color = Yellow, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp))
        }
    }) {
        Spacer(Modifier.height(18.dp))
        if (all.classes.isEmpty()) return@PageBody Nothing(say("The office has not put the classes of this subject here yet."), AppIcons.Book)
        Lines(
            all.classes.map { one ->
                val there = one.items.mapNotNull { it.file?.id }
                val whole = there.isNotEmpty() && saved.containsAll(there)
                Line(to = "teachers/${all.id}?class=${one.id}", title = one.name, sub = one.sub, badge = one.n, colour = all.colour, tag = if (whole) say("On phone") else null, tone = "g")
            },
            null, s.lms::go,
        )
    }
    if (shelf) {
        Shelf(s.lms) {
            shelf = false
            turn++
        }
    }
}

@Composable
private fun ClassPage(path: String, leaf: Leaf, all: Classes, at: Int, saved: Set<Long>, busy: Set<String>, files: LearnFiles, s: Place) {
    val one = all.classes[at]
    val ink = subjectInk(all.colour)
    val c = MaterialTheme.colorScheme
    fun nameOf(item: Classes.Item) = "${all.name} ${one.n}. ${item.title}"
    PageBody(path, leaf, s.lms, top = {
        Hero(one.name, if (one.name == one.number) all.name else "${all.name}, ${one.number}", subjectColour(all.colour), s.back, action = { if (all.mine) RoundIcon(AppIcons.Pen, say("Change")) { s.lms.go("teachers/edit/class/${one.id}") } })
    }) {
        Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!one.about.isNullOrBlank()) Prose(one.about, s.vm::openLink)
            if (one.items.isEmpty()) Nothing(say("No files for this class yet."), AppIcons.Folder)
            one.items.forEach { item -> ItemCard(item, nameOf(item), all.mine, path, saved, busy, files, s) }
            if (all.mine) MainButton(say("Add files"), { s.lms.go("teachers/edit/files/${one.id}") }, icon = AppIcons.Plus)
            val rest = one.items.filter { it.file != null && it.file.id !in saved }
            if (rest.size > 1) {
                val coming = rest.any { it.file!!.url in busy }
                QuietButton(if (coming) say("Saving…") else say("Save the whole class on this phone"), {
                    s.lms.download(rest.map { it.file!!.url to files.toRepo(it.file, nameOf(it)) }) {
                        rest.forEach { files.dropOlder(it) }
                        s.lms.say(say("The class is saved. It also opens without internet."))
                    }
                }, enabled = !coming)
            }
            if (!one.tip.isNullOrBlank()) {
                Card {
                    Text(say("For the one who teaches it"), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, modifier = Modifier.padding(bottom = 6.dp))
                    Prose(one.tip, s.vm::openLink)
                }
            }
            all.classes.getOrNull(at + 1)?.let { next ->
                Row(Modifier.fillMaxWidth().clip(Soft).background(ink.copy(alpha = 0.11f)).clickable(role = Role.Button) { s.lms.follow("teachers/${all.id}?class=${next.id}") }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(say("Next class"), color = c.onSurfaceVariant, fontSize = 13.sp)
                        Text(next.name, color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 16.5.sp, lineHeight = 21.sp)
                    }
                    Icon(AppIcons.Arrow, contentDescription = null, Modifier.size(22.dp), tint = ink)
                }
            }
        }
    }
}

/** A newer version is on the phone: those before it are not needed there. */
private fun LearnFiles.dropOlder(item: Classes.Item) = item.versions.filter { it.file.id != item.file?.id }.forEach { dropRepo(it.file.id) }

/** A file or a link of a class. Pressed, it opens; the arrow saves it on the phone. */
@Composable
private fun ItemCard(item: Classes.Item, name: String, mine: Boolean, page: String, saved: Set<Long>, busy: Set<String>, files: LearnFiles, s: Place) {
    val c = MaterialTheme.colorScheme
    val file = item.file
    var reading by remember { mutableStateOf<Attached?>(null) }
    var older by rememberSaveable(item.id) { mutableStateOf(false) }
    val place = rememberLazyListState()

    fun save(one: Attached, open: Boolean) = s.lms.download(one.url, files.toRepo(one, name)) { here ->
        if (one.id == file?.id) files.dropOlder(item)
        if (!open) s.lms.say(say("Saved. It also opens without internet.")) else if (!files.open(here)) s.lms.say(say("Saved, but this phone has no app that opens it."))
    }

    fun open(one: Attached) {
        val here = files.ofRepo(one)
        when {
            one.kind == "pdf" || one.kind == "picture" -> reading = one
            here == null -> save(one, true)
            !files.open(here) -> s.lms.say(say("This phone has no app that opens it."))
        }
    }
    Card(padding = 0) {
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button) { if (item.link != null) s.vm.openLink(item.link) else if (file != null) open(file) }.heightIn(min = 68.dp).padding(start = 14.dp, top = 10.dp, bottom = 10.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(c.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Text(item.badge, color = c.primary, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, maxLines = 1) }
            Column(Modifier.weight(1f)) {
                Text(item.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                Text(item.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
            }
            when {
                file == null -> Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { Icon(AppIcons.Link, contentDescription = null, Modifier.size(21.dp), tint = c.primary) }
                file.url in busy -> Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) }
                file.id in saved -> {
                    val there = say("On this phone")
                    Box(Modifier.size(48.dp).semantics { contentDescription = there }, contentAlignment = Alignment.Center) { Icon(AppIcons.Check, contentDescription = null, Modifier.size(22.dp), tint = toneInk("g")) }
                }
                else -> {
                    val label = say("Save {0} on this phone", item.title)
                    Box(Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button) { save(file, false) }.semantics { contentDescription = label }, contentAlignment = Alignment.Center) { Icon(AppIcons.Download, contentDescription = null, Modifier.size(21.dp), tint = c.primary) }
                }
            }
        }
        if (file?.kind == "audio") Box(Modifier.padding(horizontal = 14.dp).padding(bottom = 12.dp)) { Voice(file, s.lms) }
        if (mine || item.versions.isNotEmpty()) {
            Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
            FlowRow(Modifier.padding(horizontal = 4.dp)) {
                if (mine) LinkButton(say("Change"), { s.lms.go("teachers/edit/item/${item.id}") })
                if (item.versions.isNotEmpty()) LinkButton(if (older) say("Hide the versions") else say("Earlier versions"), { older = !older })
            }
        }
        if (older) {
            item.versions.forEach { v ->
                Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { open(v.file) }.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(v.title, color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                        Text(v.sub, color = c.onSurfaceVariant, fontSize = 12.5.sp)
                    }
                    val form = "teachers/version/${v.file.id}"
                    when {
                        v.file.url in busy -> CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                        v.used -> Tag(say("In use"), "g")
                        mine -> LinkButton(say("Use this again"), { s.lms.send(form) { s.lms.load(page) } }, Modifier.offset(x = 12.dp), enabled = form !in busy)
                    }
                }
            }
        }
    }
    reading?.let { Reader(listOf(it), item.title, s.lms, emptyList(), place) { reading = null } }
}
