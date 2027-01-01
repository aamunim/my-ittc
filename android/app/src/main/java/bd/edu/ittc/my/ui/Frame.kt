package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.learn.ACCOUNT
import bd.edu.ittc.my.learn.OFFICE
import bd.edu.ittc.my.learn.OFFICE_LMS
import bd.edu.ittc.my.learn.OFFICE_SITE
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.util.say

// What stays where it is while the pages change: the bar above, the tabs under it and the menu below.

/** What a page puts on the bar. Without an [action] the bell is there. */
internal data class Top(val title: String, val sub: String? = null, val action: (@Composable RowScope.() -> Unit)? = null)

/** Where the page puts it; null takes back what it put there, but the title stays for the next time. */
internal val LocalTop = staticCompositionLocalOf<(Top?) -> Unit> { {} }

/** This page's words on the bar over it. */
@Composable
internal fun OnBar(title: String, sub: String? = null, action: (@Composable RowScope.() -> Unit)? = null) {
    val put = LocalTop.current
    SideEffect { put(Top(title, sub, action)) }
    DisposableEffect(put) { onDispose { put(null) } }
}

/** The bar: as high and as white on every page. [onBack] null: the logo is there instead of the arrow. [under]: in place of [sub]. */
@Composable
internal fun TopBar(title: String, sub: String? = null, onBack: (() -> Unit)? = null, line: Boolean = true, under: (@Composable () -> Unit)? = null, action: @Composable RowScope.() -> Unit = {}) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().background(c.surface).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { if (onBack != null) SoftIcon(AppIcons.Back, say("Back"), onClick = onBack) else Logo(44, round = 0.16) }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.Center) {
                Fitting(title, TextStyle(color = c.onSurface, fontWeight = FontWeight.ExtraBold), if (sub == null && under == null) 2 else 1, 13, 19, Modifier.semantics { heading() })
                if (under != null) under() else if (sub != null) Fitting(sub, TextStyle(color = c.onSurfaceVariant), 1, 10, 13)
            }
            action()
        }
        if (line) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
    }
}

/** Words that become smaller where they do not fit. */
@Composable
internal fun Fitting(text: String, style: TextStyle, lines: Int, least: Int, most: Int, modifier: Modifier = Modifier) = BasicText(
    text,
    modifier,
    style = style.copy(fontFamily = Bricolage, lineHeight = 1.18.em),
    maxLines = lines,
    overflow = TextOverflow.Ellipsis,
    autoSize = TextAutoSize.StepBased(minFontSize = least.sp, maxFontSize = most.sp, stepSize = 0.5.sp),
)

/** A round button on the bar, or on a page's own ground. */
@Composable
internal fun SoftIcon(icon: ImageVector, label: String, on: Boolean = false, strong: Boolean = false, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        Modifier.size(48.dp).clip(CircleShape).background(if (on) Yellow else if (strong) c.primary else c.surfaceVariant).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = if (on) Ink else if (strong) c.onPrimary else c.onSurface) }
}

/** The notices, and how many are new. */
@Composable
internal fun Bell(unread: Int, onOpen: () -> Unit) {
    Box {
        SoftIcon(AppIcons.Bell, if (unread > 0) say("Notices, {0} new", unread) else say("Notices"), onClick = onOpen)
        if (unread > 0) Count(unread, Modifier.align(Alignment.TopEnd).offset(4.dp, (-4).dp))
    }
}

/** A place in the tabs or the menu. */
internal class Foot(val path: String, val icon: ImageVector, val label: String)

@Composable
internal fun studentTabs() = listOf(
    Foot(TODAY, AppIcons.Home, say("Today")),
    Foot("learn/subjects", AppIcons.Book, say("Subjects")),
    Foot("learn/work", AppIcons.Pen, say("Work")),
    Foot("learn/routine", AppIcons.Calendar, say("Routine")),
)

@Composable
internal fun teacherMenu() = studentTabs() + Foot(ACCOUNT, AppIcons.Person, say("Account"))

@Composable
internal fun officeMenu() = listOf(
    Foot(OFFICE, AppIcons.Home, say("To do")),
    Foot(OFFICE_SITE, AppIcons.Board, say("Website")),
    Foot(OFFICE_LMS, AppIcons.School, say("LMS")),
    Foot("$OFFICE/messages", AppIcons.Mail, say("Messages")),
    Foot(ACCOUNT, AppIcons.Person, say("Account")),
)

/** Under which tab or place of the menu the [open] pages are; a page that has none is where it was opened from. */
internal fun placeOf(open: List<String>, teacher: Boolean): String = open.asReversed().firstNotNullOfOrNull { page ->
    val path = page.substringBefore('?')
    fun under(root: String) = path == root || path.startsWith("$root/")
    when {
        path == TODAY || path == OFFICE || path == ACCOUNT || path == OFFICE_SITE || path == OFFICE_LMS || path == "learn/routine" -> path
        under("learn/subjects") || under("learn/recordings") -> "learn/subjects"
        under("learn/work") || under("learn/quizzes") || teacher && path == "learn/marks" -> "learn/work"
        under("$OFFICE/messages") -> "$OFFICE/messages"
        under("$OFFICE/lms") -> OFFICE_LMS
        under(OFFICE) -> OFFICE_SITE
        else -> null
    }
} ?: open.first()

/** The page's name while it is on its way. */
internal fun nameOf(path: String): String {
    fun at(root: String) = path == root || path.startsWith("$root/") || path.startsWith("$root?")
    return when {
        path == ACCOUNT -> say("Account")
        path == OFFICE -> say("College office")
        path == OFFICE_SITE -> say("Website")
        path == OFFICE_LMS || at("$OFFICE/lms") -> say("LMS")
        at("$OFFICE/messages") -> say("Messages")
        at(OFFICE) -> say("Website")
        at("teachers") -> say("Teachers' repository")
        at("learn/routine") -> say("Routine")
        at("learn/subjects/lesson") -> say("Lesson")
        at("learn/subjects") -> say("Subjects")
        at("learn/recordings") -> say("Recordings")
        at("learn/materials") -> say("Materials")
        at("learn/work") -> say("Work")
        at("learn/quizzes") -> say("Quizzes")
        at("learn/questions") -> say("Questions and answers")
        at("learn/marks") -> say("Marks")
        at("learn/teaching") -> say("Practice teaching")
        at("learn/attendance") -> say("Attendance")
        at("learn/notices") -> say("Notices")
        else -> say("Academic")
    }
}

/** The tabs of the LMS, side by side under the bar. */
@Composable
internal fun TabRow(tabs: List<Foot>, on: String, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().background(c.surface)) {
        Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 10.dp).selectableGroup()) {
            tabs.forEach { tab ->
                val here = tab.path == on
                Column(Modifier.weight(1f).fillMaxHeight().selectable(here, role = Role.Tab) { onOpen(tab.path) }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.weight(1f).padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                        // Large letters stop growing here, so that all four are of one size.
                        Fitting(tab.label, TextStyle(color = if (here) c.onSurface else c.onSurfaceVariant, fontWeight = if (here) FontWeight.ExtraBold else FontWeight.SemiBold, textAlign = TextAlign.Center), 1, 9, (15 * minOf(1f, 1.1f / LocalDensity.current.fontScale)).toInt())
                    }
                    Box(Modifier.fillMaxWidth().height(3.dp).background(if (here) c.primary else Color.Transparent))
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
    }
}

/** How high [FootMenu] is, without the phone's own bar below it. */
internal val FootHeight = 67.dp

/** The menu at the foot of every page: icons, each with its name. [middle]: a round button between them, for what is done most. */
@Composable
internal fun FootMenu(places: List<Foot>, on: String, modifier: Modifier = Modifier, middle: Foot? = null, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth().background(c.surface).pointerInput(Unit) {}, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
        Row(Modifier.navigationBarsPadding().widthIn(max = 560.dp).fillMaxWidth().height(FootHeight - 1.dp).padding(horizontal = 4.dp).selectableGroup()) {
            places.forEachIndexed { i, one ->
                if (middle != null && i == places.size / 2) Box(Modifier.width(72.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(56.dp).clip(CircleShape).background(Blue).clickable(role = Role.Button) { onOpen(middle.path) }.semantics { contentDescription = middle.label }, contentAlignment = Alignment.Center) {
                        Icon(middle.icon, contentDescription = null, Modifier.size(26.dp), tint = Color.White)
                    }
                }
                val here = one.path == on
                val ink = if (here) c.primary else c.onSurfaceVariant
                Column(
                    Modifier.weight(1f).fillMaxHeight().selectable(selected = here, role = Role.Tab) { onOpen(one.path) }.semantics { contentDescription = one.label },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    Icon(one.icon, contentDescription = null, Modifier.size(23.dp), tint = ink)
                    BasicText(
                        one.label,
                        style = TextStyle(color = ink, fontFamily = Bricolage, fontWeight = if (here) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center),
                        maxLines = 1,
                        softWrap = false,
                        autoSize = TextAutoSize.StepBased(minFontSize = 7.sp, maxFontSize = 12.sp),
                        modifier = Modifier.padding(horizontal = 2.dp).clearAndSetSemantics {},
                    )
                }
            }
        }
    }
}
