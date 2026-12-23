package bd.edu.ittc.my.ui

import android.content.ActivityNotFoundException
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Exam
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Quiz
import bd.edu.ittc.my.learn.Quizzes
import bd.edu.ittc.my.learn.Score
import bd.edu.ittc.my.learn.Work
import bd.edu.ittc.my.learn.Works
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// The LMS's assignments and quizzes.

@Composable
internal fun WorksPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Works.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = { Hero(say("Assignments"), if (all.waiting.isEmpty()) say("You have done them all.") else say("{0} to do", all.waiting.size), onBack = s.back) }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        if (all.waiting.isEmpty() && all.rows.isEmpty()) Nothing(say("No assignments yet."), AppIcons.Pen)
        if (all.waiting.isNotEmpty()) Lines(all.waiting, AppIcons.Pen, s.lms::go)
        if (all.rows.isNotEmpty()) {
            if (all.waiting.isNotEmpty()) Heading(say("Submitted and older"))
            Lines(all.rows, AppIcons.Pen, s.lms::go)
            More(path, leaf, s.lms)
        }
    }
}

@Composable
internal fun WorkPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Work.serializer()) ?: return Unreadable(path, s.lms)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    val ink = subjectInk(one.colour)
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, subjectColour(one.colour), s.back) }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        when (one.state) {
            "sent" -> Said("g", AppIcons.Check, say("Submitted, {0}", one.sent?.at.orEmpty()), say("Receipt {0}. The marks come when the teacher publishes them.", one.sent?.number.orEmpty()))
            "back" -> Said("y", AppIcons.Pen, say("The teacher sent it back"), say("Please read the comment and do it again."))
            "hidden" -> Said("r", AppIcons.Lock, say("It is marked"), say("The marks show when the overdue fee is paid."))
            else -> Unit
        }
        val result = one.result
        if (result?.score != null) {
            Card {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(result.score, color = toneInk("g"), fontWeight = FontWeight.ExtraBold, fontSize = 44.sp, lineHeight = 48.sp)
                    Text(" / ${one.points}", color = c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 20.sp, modifier = Modifier.padding(bottom = 5.dp))
                }
                Points(one.rubric, ink)
                result.cut?.let { Text(it, color = c.error, fontSize = 13.5.sp, modifier = Modifier.padding(top = 10.dp)) }
            }
        }
        if (result != null) {
            Heading(say("Teacher's comment"))
            if (!result.comment.isNullOrBlank()) Card { Prose(result.comment, s.vm::openLink) }
            result.voice?.let {
                if (!result.comment.isNullOrBlank()) Spacer(Modifier.height(10.dp))
                Voice(Attached(url = it, name = "comment.m4a", kind = "audio"), s.lms)
            }
            if (result.comment.isNullOrBlank() && result.voice == null) Text(say("No comment."), color = c.onSurfaceVariant, fontSize = 15.sp)
        }
        if (one.submit.open) {
            Heading(if (one.sent == null) say("Your answer") else say("Submit again"))
            HandIn(path, one, s)
        } else if (one.submit.shut) {
            Spacer(Modifier.height(12.dp))
            Said("r", AppIcons.Lock, say("Closed until the fee is paid"), say("You can submit when the overdue fee is paid."))
        } else if (one.state == "none") {
            Said("r", AppIcons.Clock, say("It is not taken any more"), say("The last day is over."))
        }
        one.sent?.pages?.takeIf { it.isNotEmpty() }?.let { pages ->
            Heading(if (result?.pins.isNullOrEmpty()) say("Your pages") else say("Your paper, marked"))
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                pages.forEachIndexed { i, page -> Shown(page, say("Page {0}", i + 1), s.lms, result?.pins.orEmpty().filter { it.f == page.id }) }
            }
        }
        Heading(say("What to do"))
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!one.body.isNullOrBlank()) Card { Prose(one.body, s.vm::openLink) }
            one.file?.let {
                Shown(it, one.title, s.lms)
                Download(it, one.title, s.lms, busy)
            }
            if (result?.score == null && one.rubric.isNotEmpty()) {
                Card {
                    Text(say("How it is marked, out of {0}", one.points), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Points(one.rubric, null)
                }
            }
        }
    }
}

/** How an assignment stands, in a few words. */
@Composable
internal fun Said(tone: String, icon: ImageVector, title: String, text: String) {
    val ink = toneInk(tone)
    Row(Modifier.padding(bottom = 12.dp).fillMaxWidth().clip(Soft).background(ink.copy(alpha = 0.12f)).padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Icon(icon, contentDescription = null, Modifier.size(24.dp), tint = ink)
        Column(Modifier.weight(1f)) {
            Text(title, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.5.sp)
            Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
        }
    }
}

/** What the marks are for. With [ink] also how many each got. */
@Composable
internal fun Points(points: List<Work.Point>, ink: Color?) {
    val c = MaterialTheme.colorScheme
    points.forEach { one ->
        Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 6.dp).semantics(mergeDescendants = true) {}) {
            Text(one.name, color = c.onSurface, fontSize = 15.sp, modifier = Modifier.weight(1f))
            Text(if (ink == null) one.most else "${one.got ?: 0} / ${one.most}", color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
        if (ink != null) Meter(one.part, ink)
    }
}

/** The pages to hand in: photos taken now or before, or a PDF, in their order. */
@Composable
private fun HandIn(path: String, one: Work, s: Place) {
    val c = MaterialTheme.colorScheme
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var paths by rememberSaveable { mutableStateOf(listOf<String>()) }
    // The phone may have thrown them away while the app slept.
    val pages = paths.map(::File).filter { it.isFile }
    var bringing by remember { mutableIntStateOf(0) }
    var shot by rememberSaveable { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val most = one.submit.most

    fun add(from: List<Uri>) {
        problem = null
        val room = most - pages.size
        if (from.size > room) problem = say("Please add your pages: at most {0} files.", most)
        scope.launch {
            bringing++
            from.take(maxOf(0, room)).forEach { uri ->
                val page = files.page(uri)
                if (page == null) problem = say("This file cannot be used. Please add a photo or a PDF.") else paths = paths + page.path
            }
            bringing--
        }
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val picture = shot?.let(::File)
        shot = null
        if (taken && picture != null && picture.length() > 0) add(listOf(files.address(picture)))
    }
    val chooser = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { add(it) }
    one.submit.late?.let { Text(it, color = toneInk("y"), fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.padding(bottom = 10.dp)) }
    if (one.state == "sent") Text(say("You can still change it until the last day. The new pages take the place of the old ones."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(bottom = 10.dp))
    val sending = path in busy
    Card {
        pages.forEachIndexed { i, page ->
            PageRow(
                page, i, !sending,
                onUp = if (i == 0) null else ({ paths = pages.map { it.path }.toMutableList().apply { add(i - 1, removeAt(i)) } }),
                onOut = {
                    paths = paths - page.path
                    page.delete()
                },
            )
        }
        if (bringing > 0) Box(Modifier.fillMaxWidth().padding(14.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp) }
        if (pages.isEmpty() && bringing == 0) {
            Text(say("Take a photo of each page, or add a PDF."), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp)
            Text(say("In the order of the pages. Up to {0} MB in all.", one.submit.mb), color = c.onSurfaceVariant, fontSize = 13.5.sp, modifier = Modifier.padding(top = 2.dp, bottom = 12.dp))
        }
        Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val more = !sending && pages.size < most
            Bring(AppIcons.Camera, say("Camera"), more, Modifier.weight(1f)) {
                val place = files.newShot()
                shot = place.path
                try {
                    camera.launch(files.address(place))
                } catch (_: ActivityNotFoundException) {
                    problem = say("This phone has no camera app.")
                }
            }
            Bring(AppIcons.Folder, say("Photos or PDF"), more, Modifier.weight(1f)) {
                try {
                    chooser.launch(arrayOf("image/*", "application/pdf"))
                } catch (_: ActivityNotFoundException) {
                    problem = say("This phone has no app that opens it.")
                }
            }
        }
        problem?.let { Text(it, color = c.error, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Assertive }) }
    }
    if (pages.isNotEmpty()) {
        Spacer(Modifier.height(12.dp))
        MainButton(if (sending) say("Sending") else say("Submit"), {
            problem = null
            if (pages.sumOf { it.length() } > one.submit.mb * 1048576L) {
                problem = say("The pages are too large together. At most {0} MB.", one.submit.mb)
            } else {
                s.lms.send(path, files = pages.map { "pages[]" to it }, failed = { problem = it }) { done ->
                    // With a notice it was not taken.
                    if (done.notice == null) {
                        pages.forEach { it.delete() }
                        paths = emptyList()
                    }
                    s.lms.load(path)
                }
            }
        }, enabled = bringing == 0, busy = sending)
    }
}

@Composable
private fun PageRow(page: File, i: Int, can: Boolean, onUp: (() -> Unit)?, onOut: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val small by produceState<Bitmap?>(null, page) { value = if (page.extension == "pdf") null else withContext(Dispatchers.IO) { readPicture(page, 200) } }
    Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(width = 46.dp, height = 58.dp).clip(RoundedCornerShape(8.dp)).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
            small?.let { Image(it.asImageBitmap(), contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } ?: if (page.extension == "pdf") Text("PDF", color = c.error, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp) else Unit
        }
        Column(Modifier.weight(1f)) {
            Text(say("Page {0}", i + 1), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Text(sizeOf(page.length()), color = c.onSurfaceVariant, fontSize = 13.sp)
        }
        if (onUp != null) Small(AppIcons.Arrow, say("Move page {0} up", i + 1), can, turned = -90f, onUp)
        Small(AppIcons.Cross, say("Remove page {0}", i + 1), can, turned = 0f, onOut)
    }
}

@Composable
internal fun Small(icon: ImageVector, label: String, can: Boolean, turned: Float, onClick: () -> Unit) = Box(
    Modifier.size(48.dp).clip(CircleShape).clickable(enabled = can, role = Role.Button, onClick = onClick).semantics { contentDescription = label },
    contentAlignment = Alignment.Center,
) { Icon(icon, contentDescription = null, Modifier.size(20.dp).rotate(turned), tint = MaterialTheme.colorScheme.onSurfaceVariant) }

@Composable
private fun Bring(icon: ImageVector, name: String, can: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        modifier.fillMaxHeight().alpha(if (can) 1f else 0.5f).clip(Soft).background(c.primary.copy(alpha = 0.10f)).clickable(enabled = can, role = Role.Button, onClick = onClick).padding(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(24.dp), tint = c.primary)
        Text(name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 14.sp, textAlign = TextAlign.Center)
    }
}

@Composable
internal fun QuizzesPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Quizzes.serializer()) ?: return Unreadable(path, s.lms)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = { Hero(say("Quizzes"), onBack = s.back) }) {
        s.Fee(leaf)
        Heading(say("Open now"))
        if (all.open.isEmpty()) Nothing(say("No quiz is open now."), AppIcons.Quiz) else Lines(all.open, AppIcons.Quiz, s.lms::go)
        if (all.practice.isNotEmpty()) {
            Heading(say("Practice"))
            Text(say("As often as you like. It is not counted."), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.padding(bottom = 10.dp))
            Card(padding = 0) {
                all.practice.forEachIndexed { i, one ->
                    val form = "learn/quizzes/practice/${one.id}"
                    if (i > 0) Box(Modifier.fillMaxWidth().padding(start = 16.dp).height(1.dp).background(MaterialTheme.colorScheme.outlineVariant))
                    Row(
                        Modifier.fillMaxWidth().clickable(enabled = busy.isEmpty(), role = Role.Button) { s.lms.send(form) { done -> done.to?.let(s.lms::go) } }.heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(Modifier.size(width = 5.dp, height = 36.dp).clip(CircleShape).background(subjectInk(one.colour)))
                        Column(Modifier.weight(1f)) {
                            Text(one.name, color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                            Text(one.sub, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                        }
                        if (form in busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(say("Practise"), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
                    }
                }
            }
        }
        if (all.rows.isNotEmpty()) {
            Heading(say("Before and later"))
            Lines(all.rows, AppIcons.Quiz, s.lms::go)
            More(path, leaf, s.lms)
        }
    }
}

/** Before a quiz: what to know, and Start. */
@Composable
internal fun QuizPage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Quiz.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    val form = "learn/quizzes/${one.id}/start"
    var started by remember { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, onBack = s.back) }) {
        Spacer(Modifier.height(18.dp))
        Card {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                one.rules.forEach { rule ->
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(if (one.open) AppIcons.Check else AppIcons.Clock, contentDescription = null, Modifier.padding(top = 1.dp).size(20.dp), tint = c.primary)
                        Text(rule, color = c.onSurface, fontSize = 15.sp, lineHeight = 21.sp, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        if (one.open) {
            Spacer(Modifier.height(16.dp))
            // Not with an old copy: it may have been taken since.
            MainButton(say("Start"), { s.lms.send(form) { started = true; s.lms.load(path) } }, enabled = !leaf.kept, busy = form in busy || (started && leaf.loading), icon = AppIcons.Play)
        }
    }
}

/** During it: one question at a time, on a dark page, with the time that is left. */
@Composable
internal fun AnswerPage(path: String, leaf: Leaf, s: Place) {
    val paper = read(leaf.sheet, Exam.serializer())?.takeIf { it.questions.isNotEmpty() } ?: return Unreadable(path, s.lms)
    // A copy kept on the phone may have older answers than the website: they would be written over the newer ones.
    if (leaf.kept) return if (leaf.error == null) Coming(path, s) else DidNotCome(leaf.error, path, s.lms)
    val quiz = remember(paper.attempt) { s.lms.answering(path, paper, leaf) }
    val chosen by quiz.chosen.collectAsStateWithLifecycle()
    val trouble by quiz.trouble.collectAsStateWithLifecycle()
    val ending by quiz.ending.collectAsStateWithLifecycle()
    val all = paper.questions
    var at by rememberSaveable(paper.attempt) { mutableIntStateOf(all.indices.firstOrNull { it !in chosen } ?: 0) }
    var asking by rememberSaveable { mutableStateOf(false) }
    val scroll = rememberScrollState()
    LaunchedEffect(at) { scroll.scrollTo(0) }
    LightStatusIcons()
    Column(Modifier.fillMaxSize().background(Night)) {
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = Edge, end = Edge, top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            RoundIcon(AppIcons.Back, say("Back"), s.back)
            Text(paper.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            quiz.ends?.let { TimeLeft(it) }
        }
        Row(Modifier.fillMaxWidth().padding(start = Edge, end = Edge, top = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            all.indices.forEach { i ->
                val name = say("Question {0} of {1}", i + 1, all.size)
                Box(Modifier.weight(1f).height(32.dp).selectable(i == at, role = Role.Tab) { at = i }.semantics { contentDescription = name }, contentAlignment = Alignment.Center) {
                    Box(Modifier.fillMaxWidth().height(if (i == at) 7.dp else 5.dp).clip(CircleShape).background(if (i == at) Yellow else if (i in chosen) Sky else Color.White.copy(alpha = 0.22f)))
                }
            }
        }
        trouble?.let { Text(say("Not saved yet: {0} It is tried again by itself.", it), color = Yellow, fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(horizontal = Edge, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
        // It has ended, and only the result did not come.
        if (ending && leaf.error != null && trouble == null) {
            Row(Modifier.padding(horizontal = Edge), verticalAlignment = Alignment.CenterVertically) {
                Text(leaf.error, color = Yellow, fontSize = 13.5.sp, modifier = Modifier.weight(1f))
                NightButton(say("Try again"), true, true, Modifier.height(IntrinsicSize.Min)) { s.lms.load(path) }
            }
        }
        Column(Modifier.weight(1f).verticalScroll(scroll).padding(horizontal = Edge)) {
            val q = all[at.coerceIn(all.indices)]
            Text(say("Question {0} of {1}", at + 1, all.size), color = Color.White.copy(alpha = 0.72f), fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
            Text(q.body, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, lineHeight = 30.sp, modifier = Modifier.padding(top = 6.dp, bottom = 20.dp).semantics { heading() })
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                q.options.forEachIndexed { j, option -> OptionRow(option, chosen[at] == j, !ending) { quiz.choose(at, j) } }
            }
            Row(Modifier.padding(top = 24.dp).height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (at > 0) NightButton(say("Before"), false, !ending, Modifier.weight(1f)) { at-- }
                if (at < all.size - 1) {
                    NightButton(say("Next question"), true, !ending, Modifier.weight(1.6f)) { at++ }
                } else {
                    NightButton(if (ending) say("Sending") else say("Finish"), true, !ending, Modifier.weight(1.6f)) { if (chosen.size < all.size) asking = true else quiz.finish() }
                }
            }
            Spacer(Modifier.navigationBarsPadding().height(MenuSpace))
        }
    }
    if (asking) {
        AlertDialog(
            onDismissRequest = { asking = false },
            text = { Text(say("Some questions have no answer yet. Finish anyway?"), fontSize = 16.sp) },
            confirmButton = {
                LinkButton(say("Finish"), {
                    asking = false
                    quiz.finish()
                })
            },
            dismissButton = {
                LinkButton(say("Go on answering"), {
                    asking = false
                    at = all.indices.firstOrNull { it !in chosen } ?: at
                })
            },
        )
    }
}

private val Night = Color(0xFF0A1A2B)
private val Sky = Color(0xFF8CC4F0)

@Composable
private fun TimeLeft(ends: Long) {
    val left by produceState(leftOf(ends), ends) {
        while (value > 0) {
            delay(250)
            value = leftOf(ends)
        }
    }
    Row(Modifier.clip(CircleShape).background(if (left <= 60) MaterialTheme.colorScheme.error else Yellow).padding(horizontal = 12.dp, vertical = 7.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        val ink = if (left <= 60) Color.White else Ink
        Icon(AppIcons.Clock, contentDescription = say("Time left"), Modifier.size(16.dp), tint = ink)
        Text(clock(left * 1000), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
    }
}

private fun leftOf(ends: Long): Int = ((ends - System.currentTimeMillis() + 999) / 1000).coerceIn(0, 24 * 3600).toInt()

@Composable
private fun OptionRow(text: String, on: Boolean, can: Boolean, onPick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(Soft).background(if (on) Sky.copy(alpha = 0.22f) else Color.White.copy(alpha = 0.08f)).border(1.5.dp, if (on) Sky else Color.White.copy(alpha = 0.16f), Soft)
            .selectable(on, enabled = can, role = Role.RadioButton, onClick = onPick).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(text, color = Color.White, fontWeight = if (on) FontWeight.Bold else FontWeight.Medium, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.weight(1f))
        Box(Modifier.size(24.dp).border(2.dp, if (on) Sky else Color.White.copy(alpha = 0.5f), CircleShape), contentAlignment = Alignment.Center) { if (on) Box(Modifier.size(12.dp).clip(CircleShape).background(Sky)) }
    }
}

@Composable
private fun NightButton(text: String, sun: Boolean, can: Boolean, modifier: Modifier, onClick: () -> Unit) = Box(
    modifier.fillMaxHeight().heightIn(min = 54.dp).alpha(if (can) 1f else 0.6f).clip(Round).background(if (sun) Yellow else Color.White.copy(alpha = 0.12f)).clickable(enabled = can, role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
    contentAlignment = Alignment.Center,
) { Text(text, color = if (sun) Ink else Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, textAlign = TextAlign.Center) }

/** After it. */
@Composable
internal fun ScorePage(path: String, leaf: Leaf, s: Place) {
    val one = read(leaf.sheet, Score.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = {
        Hero(one.words, one.title, if (one.part >= 50) Color(0xFF12633F) else Color(0xFF8A3B12), s.back) {
            Row(Modifier.fillMaxWidth().padding(top = 18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                Ring(one.part, one.score, one.of, 104, Yellow, Color.White)
                Column(Modifier.weight(1f)) {
                    one.later?.let { Text(it, color = Color.White, fontSize = 14.5.sp, lineHeight = 20.sp) }
                    one.practice?.let { subject ->
                        val form = "learn/quizzes/practice/$subject"
                        NightButton(say("Practise again"), true, busy.isEmpty(), Modifier.height(IntrinsicSize.Min)) { s.lms.send(form) { done -> done.to?.let(s.lms::follow) } }
                    }
                }
            }
        }
    }) {
        if (one.answers.isNotEmpty()) Heading(say("Your answers"))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            one.answers.forEachIndexed { i, a ->
                val ink = if (a.ok) toneInk("g") else c.error
                Card {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.size(30.dp).clip(CircleShape).background(ink.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                            if (a.ok) Icon(AppIcons.Check, contentDescription = say("Right"), Modifier.size(17.dp), tint = ink) else Text(digits("${i + 1}"), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(a.body, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 21.sp)
                            when {
                                a.ok -> Given(a.right, say("Your answer, right"), ink, false)
                                a.mine == null -> Text(say("You did not answer it."), color = c.onSurfaceVariant, fontSize = 14.sp)
                                else -> Given(a.mine, say("Your answer"), ink, true)
                            }
                            if (!a.ok) Given(a.right, say("The right answer"), toneInk("g"), false)
                            if (!a.why.isNullOrBlank()) Prose(a.why, s.vm::openLink)
                            a.lesson?.let { LinkButton(say("Read the lesson again: {0}", it.name), { s.lms.go("learn/subjects/lesson/${it.id}") }) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Given(text: String, what: String, ink: Color, struck: Boolean) {
    Column(Modifier.semantics(mergeDescendants = true) {}) {
        Text(what, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
        Text(text, color = ink, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, textDecoration = if (struck) TextDecoration.LineThrough else null)
    }
}

/** [text], and [of] under it, in a ring that is full to [part] per cent. */
@Composable
internal fun Ring(part: Int, text: String, of: String?, size: Int, on: Color, ink: Color) {
    Box(
        Modifier.size(size.dp).drawBehind {
            val line = Stroke((size * 0.105f).dp.toPx(), cap = StrokeCap.Round)
            val edge = line.width / 2
            val room = Size(this.size.width - line.width, this.size.height - line.width)
            drawArc(ink.copy(alpha = 0.18f), 0f, 360f, false, Offset(edge, edge), room, style = line)
            if (part > 0) drawArc(on, -90f, 3.6f * part.coerceAtMost(100), false, Offset(edge, edge), room, style = line)
        }.semantics(mergeDescendants = true) {},
        contentAlignment = Alignment.Center,
    ) {
        // It stays inside the ring, also with large letters.
        val large = LocalDensity.current.fontScale.coerceAtLeast(1f)
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(text, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = (size * 0.27f / large).sp, lineHeight = (size * 0.3f / large).sp)
            if (of != null) Text("/ $of", color = ink.copy(alpha = 0.85f), fontWeight = FontWeight.Bold, fontSize = (size * 0.135f / large).sp, lineHeight = (size * 0.16f / large).sp)
        }
    }
}
