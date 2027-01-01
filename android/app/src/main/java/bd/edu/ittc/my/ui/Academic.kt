package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.add
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.ACCOUNT
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.FeeNote
import bd.edu.ittc.my.learn.Frame
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Line
import bd.edu.ittc.my.learn.OFFICE
import bd.edu.ittc.my.learn.OFFICE_LMS
import bd.edu.ittc.my.learn.OFFICE_SITE
import bd.edu.ittc.my.learn.Sheet
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.isDrawn
import bd.edu.ittc.my.learn.wholeOf
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.say
import java.time.Instant
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.serialization.KSerializer

// The LMS, drawn by the app: the pages one over the other, and what they are all made of.

/** Rounder than the rest of the app, as the LMS is on the web. */
internal val Soft = RoundedCornerShape(16.dp)

/** Each subject has its own colour everywhere (learn.css, c0 to c4). */
private val SubjectColours = listOf(Color(0xFF7A3F8F), Blue, Color(0xFF0B7D79), Color(0xFFA3490B), Color(0xFF3F4FA8))

internal fun subjectColour(n: Int?): Color = SubjectColours[(n ?: 1).mod(SubjectColours.size)]

/** The same colour for words and signs on the page: lighter in the dark. */
@Composable
internal fun subjectInk(n: Int?): Color = subjectColour(n).let { if (isSystemInDarkTheme()) lerp(it, Color.White, 0.5f) else it }

/** Behind the LMS's white cards. */
internal val pale: Color
    @Composable get() = if (isSystemInDarkTheme()) MaterialTheme.colorScheme.background else Color(0xFFF3F7FB)

@Composable
internal fun toneInk(tone: String): Color = when (tone) {
    "g" -> if (isSystemInDarkTheme()) Color(0xFF7FD6A8) else Good
    "y" -> if (isSystemInDarkTheme()) Yellow else Color(0xFF8A5300)
    "r" -> MaterialTheme.colorScheme.error
    "b" -> MaterialTheme.colorScheme.primary
    else -> MaterialTheme.colorScheme.onSurfaceVariant
}

@Composable
fun AcademicPage(s: Screen.Home, vm: AppViewModel) {
    val lms = vm.academic
    BackHandler { if (lms?.back() != true) vm.showPage(Page.Dashboard) }
    if (!s.learn || lms == null) return NotYet { vm.showPage(Page.Dashboard) }
    Pages(s, vm, lms)
}

private val WORK = listOf("learn/quizzes", "learn/marks")

/** The open pages, the last one seen. [s] is null for a teacher. */
@Composable
internal fun Pages(s: Screen.Home?, vm: AppViewModel, lms: Academic) {
    if (!lms.office) AskToTell()
    // The language changed: the pages again, in it.
    val bangla = Tongue.bangla
    LaunchedEffect(bangla) { lms.again() }
    val open by lms.open.collectAsStateWithLifecycle()
    val leaves by lms.leaves.collectAsStateWithLifecycle()
    val said by lms.said.collectAsStateWithLifecycle()
    val unread = leaves[TODAY]?.sheet?.frame?.unread ?: 0
    // Where a page was scrolled to is found again on coming back to it.
    val places = rememberSaveableStateHolder()
    // What the pages put on the bar, which stays where it is while they change.
    val tops = remember { mutableStateMapOf<String, Top>() }
    val path = open.last()
    val here = remember(vm, lms, leaves) { Place(vm, lms, leaves) }
    val menu = if (s != null) emptyList() else if (lms.office) officeMenu() else teacherMenu()
    val place = placeOf(open, lms.teacher)
    val first = path.substringBefore('?').let { p -> if (s != null) open.size == 1 else menu.any { it.path == p } || p in WORK }
    Column(Modifier.fillMaxSize().background(pale)) {
        val top = tops[path] ?: Top(nameOf(path))
        val part = if (path == OFFICE) Part.Website else if (s == null && path == TODAY) Part.Teacher else null
        TopBar(top.title, top.sub, if (first) null else here.back, line = s == null, under = part?.let { partPill(vm, it) }) {
            top.action?.invoke(this) ?: if (!lms.office && !path.startsWith("learn/notices")) Bell(unread) { lms.go("learn/notices") } else Unit
        }
        if (s != null) TabRow(studentTabs(), place, lms::begin)
        // The bar has kept clear of the phone's own above, and the menu of the one below.
        val below = if (s == null) WindowInsets.navigationBars.add(WindowInsets(bottom = FootHeight)) else WindowInsets(0)
        Box(Modifier.fillMaxWidth().weight(1f).consumeWindowInsets(WindowInsets.statusBars.add(below))) {
            // In its place, no way to the side: only a light change.
            AnimatedContent(open, transitionSpec = { fadeIn(tween(140)) togetherWith fadeOut(tween(90)) }, contentKey = { it.last() }, label = "pages") { list ->
                val one = list.last()
                val put = remember(one) { { top: Top? -> tops[one]?.copy(action = null).let { had -> (top ?: had)?.let { tops[one] = it } } ?: Unit } }
                places.SaveableStateProvider(one) {
                    CompositionLocalProvider(LocalTop provides put) {
                        when {
                            one == ACCOUNT -> AccountPlace(here)
                            one == OFFICE_SITE || one == OFFICE_LMS -> OfficePart(one, here)
                            isDrawn(one) -> Drawn(one, leaves[wholeOf(one)] ?: Leaf(loading = true), s, vm, lms, leaves)
                            else -> LearnPage(vm, lms, one)
                        }
                    }
                }
            }
            said?.let { words ->
                LaunchedEffect(words) { delay(5000); lms.saidIt() }
                Row(
                    Modifier.align(Alignment.TopCenter).padding(Edge, 14.dp).fillMaxWidth().clip(Soft).background(MaterialTheme.colorScheme.inverseSurface).clickable { lms.saidIt() }.padding(16.dp, 13.dp).semantics { liveRegion = LiveRegionMode.Polite },
                ) { Text(words, color = MaterialTheme.colorScheme.inverseOnSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp) }
            }
        }
        if (s == null) FootMenu(menu, place, onOpen = lms::begin)
    }
}

/** The page at [path], by its kind. */
@Composable
private fun Drawn(path: String, leaf: Leaf, s: Screen.Home?, vm: AppViewModel, lms: Academic, leaves: Map<String, Leaf>) {
    val one = Place(vm, lms, leaves)
    val sheet = leaf.sheet
    if (sheet == null) {
        if (leaf.loading || leaf.error == null) Coming(path) else DidNotCome(leaf.error, path, lms, onLeave = if (path == OFFICE || lms.teacher && path == TODAY) vm::leaveAll else null)
        return
    }
    if (sheet.frame.shut) return Closed(path, sheet.frame, leaf, vm, lms)
    if (sheet.frame.page.startsWith("office.")) return OfficePage(path, leaf, one)
    if (sheet.frame.page == "blocks" || sheet.frame.page.removePrefix("teacher.") == "held") return BlocksPage(path, leaf, one)
    if (sheet.frame.page == "portfolio") return PortfolioPage(path, leaf, one)
    if (s == null && staffPage(path, leaf, one)) return
    when (path.substringBefore('?')) {
        TODAY -> if (s != null) TodayPage(path, leaf, one)
        "learn/routine" -> RoutinePage(path, one)
        "learn/subjects" -> SubjectsPage(path, leaf, one)
        "learn/materials" -> MaterialsPage(path, leaf, one)
        "learn/work" -> WorksPage(path, leaf, one)
        "learn/quizzes" -> QuizzesPage(path, leaf, one)
        "learn/questions" -> QuestionsPage(path, leaf, one)
        "learn/questions/ask" -> AskPage(path, leaf, one)
        "learn/questions/common" -> CommonPage(path, leaf, one)
        "learn/marks" -> MarksPage(path, leaf, one)
        "learn/marks/sheet" -> ResultSheetPage(path, leaf, one)
        "learn/attendance" -> AttendancePage(path, leaf, one)
        "learn/teaching" -> TeachingPage(path, leaf, one)
        "learn/notices" -> NoticesPage(path, leaf, one)
        else -> when {
            path.startsWith("learn/notices/") -> NoticePage(path, leaf, one)
            path.startsWith("learn/questions/") -> QuestionPage(path, leaf, one)
            path.startsWith("learn/teaching/edit") -> EditTaughtPage(path, leaf, one)
            path.startsWith("learn/teaching/") -> TaughtPage(path, leaf, one)
            path.startsWith("learn/work/") -> WorkPage(path, leaf, one)
            path.startsWith("learn/quizzes/") -> when (sheet.frame.page) {
                "answer" -> AnswerPage(path, leaf, one)
                "result" -> ScorePage(path, leaf, one)
                else -> QuizPage(path, leaf, one)
            }
            path.startsWith("learn/subjects/lesson/") -> LessonPage(path, leaf, one)
            path.startsWith("learn/subjects/") -> SubjectPage(path, leaf, one)
            path.startsWith("learn/recordings/") -> RecordingPage(path, leaf, one)
            path.startsWith("learn/materials/") -> MaterialPage(path, leaf, one)
        }
    }
}

/** While a page comes that the phone does not have: its shape, so that what comes finds its place. The LMS's first page has a greeting. */
@Composable
internal fun Coming(path: String) {
    val c = MaterialTheme.colorScheme
    // A copy kept on the phone is here in a moment: nothing blinks before it.
    val late = later(200, path)
    val seen by animateFloatAsState(if (late) 1f else 0f, tween(200), label = "coming")
    if (path == TODAY || path == OFFICE) return Box(Modifier.fillMaxSize().background(pale).alpha(seen)) { Opening() }
    val wait = say("Loading")
    Column(Modifier.fillMaxSize().background(pale).semantics { contentDescription = wait }) {
        Column(Modifier.alpha(seen).padding(horizontal = Edge, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            repeat(4) {
                Card {
                    Box(Modifier.fillMaxWidth(0.6f).height(14.dp).clip(CircleShape).background(c.outlineVariant))
                    Spacer(Modifier.height(12.dp))
                    Box(Modifier.fillMaxWidth(0.85f).height(10.dp).clip(CircleShape).background(c.outlineVariant.copy(alpha = 0.6f)))
                }
            }
        }
    }
}

/** What to say over a kept copy while the new one is on its way; what went wrong is said in the page itself. */
@Composable
private fun since(leaf: Leaf): String? = if (leaf.kept && leaf.error == null) say("Updating… saved {0}", dateTime(Instant.ofEpochMilli(leaf.at).toString())) else null

/** What every page of the LMS works with. */
internal class Place(val vm: AppViewModel, val lms: Academic, private val leaves: Map<String, Leaf>) {
    val back: () -> Unit = { if (!lms.back() && !lms.teacher) vm.showPage(Page.Dashboard) }

    /** What is at [key]: a tab, a week or a search of the page. Asked again on coming back to it. */
    @Composable
    fun leaf(key: String): Leaf {
        val bangla = Tongue.bangla
        LaunchedEffect(key, bangla) { lms.load(key) }
        return leaves[key] ?: Leaf(loading = true)
    }

    @Composable
    fun Fee(leaf: Leaf) {
        leaf.sheet?.frame?.fee?.let { FeeCard(it, vm::showFees) }
    }
}

/** The page is not on the phone and did not come. The files saved on the phone still open. */
@Composable
internal fun DidNotCome(why: String, path: String, lms: Academic, onLeave: (() -> Unit)? = null) {
    val files = phoneFiles()
    var shelf by rememberSaveable { mutableStateOf(false) }
    NotOpen(why, hasFiles = remember(shelf) { files.all().isNotEmpty() }, onFiles = { shelf = true }, onAgain = { lms.load(path) }, onLeave = onLeave)
    if (shelf) Shelf(lms) { shelf = false }
}

/** The files saved on the phone, over the page. */
@Composable
internal fun Shelf(lms: Academic, onClose: () -> Unit) {
    val files = phoneFiles()
    FilesOnPhone(remember { files.all() }, onOpen = { if (!files.open(it)) lms.say(say("This phone has no app that opens it.")) }, onClose = onClose)
}

/** While a part of a page comes, or why it did not. */
@Composable
internal fun Waiting(key: String, leaf: Leaf, lms: Academic) {
    if (leaf.error == null) {
        Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(32.dp), strokeWidth = 3.dp) }
    } else {
        // The words are above already (Kept).
        LinkButton(say("Try again"), { lms.load(key) })
    }
}

@Composable
internal fun Unreadable(path: String, lms: Academic) = NotOpen(errorText("unreadable"), false, {}, { lms.load(path) }, null)

/** The next part of a long list comes when this is reached by hand. */
@Composable
internal fun More(key: String, leaf: Leaf, lms: Academic) {
    if (leaf.sheet?.more == null) return
    Spacer(Modifier.height(12.dp))
    QuietButton(if (leaf.loading) say("Loading") else say("Show more"), { lms.more(key) }, enabled = !leaf.loading, soft = true)
}

/** [sheet] as [kind], or null when the website's answer is not what this app knows. */
@Composable
internal fun <T> read(sheet: Sheet?, kind: KSerializer<T>): T? = remember(sheet, kind) { runCatching { sheet?.read(kind) }.getOrNull() }

/**
 * The scrolling body of a page: pulled down it is asked again. [top] is over the first part, edge to edge;
 * [foot] stays below, above the keyboard.
 */
@Composable
internal fun PageBody(path: String, leaf: Leaf, lms: Academic, top: @Composable ColumnScope.() -> Unit, foot: (@Composable RowScope.() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        Pulled(leaf.loading, { lms.load(path) }, Modifier.fillMaxWidth().weight(1f), since(leaf)) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                top()
                Column(Modifier.fillMaxWidth().padding(horizontal = Edge)) {
                    Kept(leaf)
                    content()
                    if (foot != null) Spacer(Modifier.height(24.dp)) else Spacer(Modifier.navigationBarsPadding().then(if (lms.teacher) Modifier.imePadding() else Modifier).height(if (lms.teacher) 40.dp else MenuSpace))
                }
            }
        }
        if (foot != null) {
            Column(Modifier.fillMaxWidth().background(c.surface)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                Row(Modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(horizontal = Edge, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp), content = foot)
            }
        }
    }
}

/** Above what is seen: why no newer one came, and from when it is. */
@Composable
internal fun Kept(leaf: Leaf) {
    if (leaf.error == null) return
    val since = if (leaf.kept) dateTime(Instant.ofEpochMilli(leaf.at).toString()) else null
    Box(Modifier.padding(top = 14.dp)) { ErrorText(if (since == null) leaf.error else leaf.error + " " + say("This is from {0}.", since)) }
}

/**
 * What stands over a page's first part. Its name and [action] go to the bar; [sub] says a little more, beside its
 * subject's [colour], and [below] comes under it. With [card] both are on a card of that colour, in white.
 */
@Composable
internal fun Hero(title: String, sub: String? = null, colour: Color? = null, action: (@Composable RowScope.() -> Unit)? = null, card: (@Composable ColumnScope.() -> Unit)? = null, below: (@Composable ColumnScope.() -> Unit)? = null) {
    OnBar(title, action = action)
    Column(Modifier.fillMaxWidth().padding(horizontal = Edge)) {
        if (card != null) {
            Column(Modifier.padding(top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(colour ?: Ink).padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (!sub.isNullOrEmpty()) Text(sub, color = Color.White.copy(alpha = 0.85f), fontSize = 14.5.sp, lineHeight = 20.sp)
                card()
            }
        } else if (!sub.isNullOrEmpty()) {
            Row(Modifier.padding(top = 14.dp).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (colour != null) Box(Modifier.width(4.dp).fillMaxHeight().clip(CircleShape).background(if (isSystemInDarkTheme()) lerp(colour, Color.White, 0.5f) else colour))
                Text(sub, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.5.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
            }
        }
        below?.invoke(this)
    }
}

/** The work of a subject and its tests, one beside the other; for a teacher the marks too. */
@Composable
internal fun WorkPills(on: String, s: Place) {
    OnBar(say("Work"))
    Pills(Modifier.padding(top = 16.dp)) {
        Chip(say("Assignments"), on == "learn/work") { s.lms.follow("learn/work") }
        Chip(say("Quizzes"), on == "learn/quizzes") { s.lms.follow("learn/quizzes") }
        if (s.lms.teacher) Chip(say("Marks"), on == "learn/marks") { s.lms.follow("learn/marks") }
    }
}

/** Chips at a page's top, on as many lines as they need. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Pills(modifier: Modifier = Modifier, content: @Composable () -> Unit) = FlowRow(modifier.fillMaxWidth().padding(horizontal = Edge).selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }

/** A round button on the dark top. */
@Composable
internal fun RoundIcon(icon: ImageVector, label: String, onClick: () -> Unit) = RoundIcon(icon, label, false, onClick)

@Composable
internal fun RoundIcon(icon: ImageVector, label: String, on: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).clip(CircleShape).background(if (on) Yellow else Color.White.copy(alpha = 0.14f)).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = if (on) Ink else Color.White) }
}

@Composable
internal fun Heading(text: String, more: String? = null, onMore: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(top = 18.dp).heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, modifier = Modifier.weight(1f).semantics { heading() })
        if (more != null) LinkButton(more, onMore, Modifier.offset(x = 12.dp))
    }
}

/** A white card. */
@Composable
internal fun Card(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, padding: Int = 16, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        modifier.fillMaxWidth().clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).padding(padding.dp),
        content = content,
    )
}

/** Lines of a list on one card, a thin line between them. */
@Composable
internal fun Lines(lines: List<Line>, icon: ImageVector?, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(padding = 0) {
        lines.forEachIndexed { i, line ->
            if (i > 0) Box(Modifier.fillMaxWidth().padding(start = 68.dp).height(1.dp).background(c.outlineVariant))
            LineRow(line, icon, onOpen)
        }
    }
}

@Composable
internal fun LineRow(line: Line, icon: ImageVector?, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val path = line.path
    val ink = subjectInk(line.colour)
    Row(
        Modifier.fillMaxWidth().then(if (path != null) Modifier.clickable(role = Role.Button) { onOpen(path) } else Modifier).heightIn(min = 68.dp).padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(ink.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            if (icon != null) Icon(icon, contentDescription = null, Modifier.size(20.dp), tint = ink) else Text(line.badge.orEmpty(), color = ink, fontWeight = FontWeight.ExtraBold, fontSize = if (line.badge.orEmpty().length < 3) 18.sp else 12.sp, maxLines = 1)
        }
        Column(Modifier.weight(1f)) {
            Text(line.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (line.sub.isNotEmpty()) Text(line.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
        }
        line.tag?.let { Tag(it, line.tone) }
    }
}

/** A word or two about how something stands. */
@Composable
internal fun Tag(text: String, tone: String) {
    val ink = toneInk(tone)
    Text(text, color = ink, fontWeight = FontWeight.Bold, fontSize = 12.5.sp, maxLines = 1, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(ink.copy(alpha = 0.12f)).padding(horizontal = 9.dp, vertical = 5.dp))
}

/** Nothing in this list. */
@Composable
internal fun Nothing(text: String, icon: ImageVector = AppIcons.Check) {
    val c = MaterialTheme.colorScheme
    Card {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
            Text(text, color = c.onSurfaceVariant, fontSize = 14.5.sp, lineHeight = 20.sp)
        }
    }
}

/** How much of something, as a line. */
@Composable
internal fun Meter(part: Int, colour: Color, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(7.dp).clip(CircleShape).background(MaterialTheme.colorScheme.outlineVariant)) {
        Box(Modifier.fillMaxWidth(part.coerceIn(0, 100) / 100f).fillMaxHeight().clip(CircleShape).background(colour))
    }
}

/** An overdue fee, and the way to pay it. */
@Composable
internal fun FeeCard(fee: FeeNote, onFees: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.padding(top = 16.dp).fillMaxWidth().clip(Soft).background(c.error.copy(alpha = 0.10f)).clickable(role = Role.Button, onClick = onFees).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(AppIcons.Card, contentDescription = null, Modifier.size(24.dp), tint = c.error)
        Column(Modifier.weight(1f)) {
            Text(fee.title, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Text(fee.text, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
        }
        Text(say("Fees"), color = c.error, fontWeight = FontWeight.Bold, fontSize = 14.sp)
    }
}

/** Closed until the fee is paid: the whole LMS, or this page of it. */
@Composable
private fun Closed(path: String, frame: Frame, leaf: Leaf, vm: AppViewModel, lms: Academic) {
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    Pulled(leaf.loading, { lms.load(path) }, Modifier.fillMaxSize(), since(leaf)) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Edge), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(44.dp))
            Box(Modifier.size(84.dp).clip(CircleShape).background(c.error.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Icon(AppIcons.Lock, contentDescription = null, Modifier.size(36.dp), tint = c.error) }
            Text(frame.title.orEmpty(), color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 28.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 20.dp).semantics { heading() })
            Text(frame.text.orEmpty(), color = c.onSurfaceVariant, fontSize = 15.sp, lineHeight = 21.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp, bottom = 24.dp))
            MainButton(say("Go to Fees"), vm::showFees)
            frame.phone?.let { p -> LinkButton(say("Call the office: {0}", p.text), { runCatching { uri.openUri("tel:${p.dial}") } }, Modifier.padding(top = 8.dp)) }
            Kept(leaf)
            Spacer(Modifier.navigationBarsPadding().height(MenuSpace))
        }
    }
}

/** The college has not opened the LMS to this student. */
@Composable
private fun NotYet(onHome: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().background(pale)) {
        TopBar(say("Academic"))
        Box(Modifier.fillMaxSize().padding(bottom = MenuSpace), contentAlignment = Alignment.Center) {
            Centered {
                Pillars(busy = false)
                Text(say("Opening soon"), color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, textAlign = TextAlign.Center)
                Text(say("Your lessons, classes and quizzes will be here. The college will tell you when it opens."), color = c.onSurfaceVariant, fontSize = 15.sp, lineHeight = 21.sp, textAlign = TextAlign.Center)
                LinkButton(say("Home"), onHome)
            }
        }
    }
}
