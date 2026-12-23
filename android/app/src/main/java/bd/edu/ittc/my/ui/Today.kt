package bd.edu.ittc.my.ui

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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Course
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Lecture
import bd.edu.ittc.my.learn.Today
import bd.edu.ittc.my.learn.pathOf
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.say
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

private val Dhaka = ZoneId.of("Asia/Dhaka")

/** "Sun" to "Sat". */
internal fun dayName(day: LocalDate): String = when (day.dayOfWeek.value) {
    1 -> say("Mon")
    2 -> say("Tue")
    3 -> say("Wed")
    4 -> say("Thu")
    5 -> say("Fri")
    6 -> say("Sat")
    else -> say("Sun")
}

/** The LMS's first page: the week, the lesson to go on with, all its parts, and what waits. */
@Composable
internal fun TodayPage(path: String, leaf: Leaf, s: Screen.Home, vm: AppViewModel, lms: Academic) {
    val today = read(leaf.sheet, Today.serializer()) ?: return Unreadable(path, lms)
    val frame = leaf.sheet!!.frame
    PageBody(path, leaf, lms, top = { Top(today, frame.unread, s, lms) }) {
        frame.fee?.let { FeeCard(it, vm::showFees) }
        Parts(studentParts(today), lms::go)
        Heading(say("Today's classes"), say("Whole week")) { lms.go("learn/routine") }
        if (today.classes.isEmpty()) Nothing(say("No classes today."), AppIcons.Calendar) else Classes(today.classes, vm::openLink, lms::go)
        Heading(say("Due soon"))
        if (today.quizzes.rows.isEmpty() && today.tasks.rows.isEmpty()) {
            Nothing(say("Nothing is waiting. Well done."))
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (today.quizzes.rows.isNotEmpty()) Lines(today.quizzes.rows, AppIcons.Quiz, lms::go)
                if (today.tasks.rows.isNotEmpty()) Lines(today.tasks.rows, AppIcons.Pen, lms::go)
            }
        }
        if (today.subjects.isNotEmpty()) {
            Heading(say("My subjects"), say("See all")) { lms.go("learn/subjects") }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { today.subjects.take(4).forEach { CourseCard(it) { lms.go("learn/subjects/${it.id}") } } }
        }
        if (today.materials.isNotEmpty()) {
            Heading(say("New materials"), say("See all")) { lms.go("learn/materials") }
            Lines(today.materials, null, lms::go)
        }
    }
}

@Composable
private fun Top(today: Today, unread: Int, s: Screen.Home, lms: Academic) {
    LightStatusIcons()
    Box {
        Box(Modifier.matchParentSize().padding(bottom = 84.dp).clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)).background(Ink))
        Column(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = Edge).padding(top = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(greeting(LocalTime.now(Dhaka).hour), color = Color(0xFFA9C4D8), fontSize = 14.sp)
                    Text(today.name.ifEmpty { s.student.fullName }, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 27.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
                }
                Box {
                    RoundIcon(AppIcons.Bell, if (unread > 0) say("Notices, {0} new", unread) else say("Notices")) { lms.go("learn/notices") }
                    if (unread > 0) Count(unread, Modifier.align(Alignment.TopEnd).offset(4.dp, (-4).dp))
                }
            }
            Week(today)
            Continue(today) { lms.go(it) }
        }
    }
}

/** A small red number. */
@Composable
internal fun Count(n: Int, modifier: Modifier) {
    Box(modifier.heightIn(min = 21.dp).widthIn(min = 21.dp).clip(CircleShape).background(Bad).padding(horizontal = 5.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Text(digits(if (n > 99) "99+" else "$n"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp, lineHeight = 15.sp)
    }
}

/** The days of this week, yellow below when a lesson was done. */
@Composable
private fun Week(today: Today) {
    val now = LocalDate.now(Dhaka)
    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 18.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        today.week.forEach { one ->
            val day = runCatching { LocalDate.parse(one.day) }.getOrNull() ?: return@forEach
            val on = day == now
            val name = dayName(day)
            val large = LocalDensity.current.fontScale > 1.15f
            val did = if (one.did) say("a lesson done") else ""
            Column(
                Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(if (on) Color.White else Color.White.copy(alpha = 0.10f)).clearAndSetSemantics { contentDescription = "$name ${day.dayOfMonth} $did" }.padding(top = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(if (large) name.take(1) else name, color = if (on) Ink else Color(0xFFA9C4D8), fontSize = 11.5.sp, maxLines = 1)
                Text(digits("${day.dayOfMonth}"), color = if (on) Ink else Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                Box(Modifier.padding(top = 5.dp).fillMaxWidth().height(4.dp).background(if (one.did) Yellow else Color.Transparent))
            }
        }
    }
}

/** The next lesson, in its subject's colour. */
@Composable
private fun Continue(today: Today, onOpen: (String) -> Unit) {
    val next = today.next
    val path = next?.let { pathOf(it.go) }
    Row(
        Modifier.fillMaxWidth().height(IntrinsicSize.Min).heightIn(min = 140.dp).clip(RoundedCornerShape(20.dp)).background(subjectColour(next?.subject?.colour))
            .then(if (path != null) Modifier.clickable(role = Role.Button) { onOpen(path) } else Modifier).padding(start = 18.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f).padding(vertical = 18.dp)) {
            if (next == null) {
                Text(if (today.lessonsShut) say("Lessons are closed until the fee is paid.") else say("You have finished every lesson there is. Well done."), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 23.sp)
            } else {
                Text(say("Continue learning"), color = Color.White.copy(alpha = 0.85f), fontSize = 13.sp)
                Text(next.title, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 24.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                Text(listOf(next.subject.name, next.sub).filter { it.isNotEmpty() }.joinToString(", "), color = Color.White.copy(alpha = 0.85f), fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 5.dp))
            }
        }
        if (next != null) {
            if (LocalDensity.current.fontScale < 1.3f) Bars(next.subject.parts, Modifier.align(Alignment.Bottom))
            Box(Modifier.size(48.dp).clip(CircleShape).background(Color.White), contentAlignment = Alignment.Center) { Icon(AppIcons.Play, contentDescription = null, Modifier.size(20.dp), tint = subjectColour(next.subject.colour)) }
        }
    }
}

internal class Part(val path: String, val icon: ImageVector, val label: String, val count: Int = 0)

@Composable
private fun studentParts(today: Today) = listOf(
    Part("learn/subjects", AppIcons.Book, say("Subjects")),
    Part("learn/materials", AppIcons.Folder, say("Materials")),
    Part("learn/work", AppIcons.Pen, say("Assignments"), today.tasks.count),
    Part("learn/quizzes", AppIcons.Quiz, say("Quizzes"), today.quizzes.count),
    Part("learn/questions", AppIcons.Chat, say("Q&A")),
    Part("learn/marks", AppIcons.Mark, say("Marks")),
    Part("learn/teaching", AppIcons.School, say("Teaching")),
    Part("learn/attendance", AppIcons.Calendar, say("Attendance")),
)

/** The LMS's parts, four in a row. */
@Composable
internal fun Parts(parts: List<Part>, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // Three with large letters, which then stop growing.
        val letters = LocalDensity.current.fontScale
        val across = if (letters > 1.2f) 3 else 4
        parts.chunked(across).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                row.forEach { p ->
                    val label = if (p.count > 0) say("{0}, {1} waiting", p.label, p.count) else p.label
                    Column(
                        Modifier.weight(1f).clip(Soft).clickable(role = Role.Button) { onOpen(p.path) }.semantics { contentDescription = label }.padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box {
                            Box(Modifier.size(56.dp).clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft), contentAlignment = Alignment.Center) { Icon(p.icon, contentDescription = null, Modifier.size(24.dp), tint = c.primary) }
                            if (p.count > 0) Count(p.count, Modifier.align(Alignment.TopEnd).offset(6.dp, (-6).dp))
                        }
                        Text(p.label, color = c.onBackground, fontWeight = FontWeight.SemiBold, fontSize = (12.5f * minOf(1f, 1.1f / letters)).sp, lineHeight = (15f * minOf(1f, 1.1f / letters)).sp, textAlign = TextAlign.Center, maxLines = 2, modifier = Modifier.clearAndSetSemantics {})
                    }
                }
                repeat(across - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** The classes of one day, by the clock. */
@Composable
internal fun Classes(classes: List<Lecture>, onJoin: (String) -> Unit, onCall: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(padding = 0) {
        classes.forEachIndexed { i, one ->
            if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
            Row(
                Modifier.fillMaxWidth().height(IntrinsicSize.Min).background(if (one.now) subjectInk(one.colour).copy(alpha = 0.08f) else Color.Transparent).padding(horizontal = 14.dp, vertical = 12.dp).semantics(mergeDescendants = true) {},
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                val dim = Modifier.alpha(if (one.past && !one.now) 0.62f else 1f)
                Column(Modifier.widthIn(min = 64.dp).then(dim), horizontalAlignment = Alignment.End) {
                    Text(one.from, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1)
                    Text(one.to, color = c.onSurfaceVariant, fontSize = 12.5.sp, maxLines = 1)
                }
                Box(Modifier.width(4.dp).fillMaxHeight().clip(CircleShape).background(if (one.off) c.outline else subjectInk(one.colour)))
                Column(Modifier.weight(1f).then(dim)) {
                    Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, textDecoration = if (one.off) TextDecoration.LineThrough else null)
                    if (one.sub.isNotEmpty()) Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
                }
                if (one.join != null) {
                    Box(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(Blue).clickable(role = Role.Button) { onJoin(one.join) }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                        Text(say("Join"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    }
                }
                if (one.call != null) {
                    Box(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(c.primary.copy(alpha = 0.12f)).clickable(role = Role.Button, onClickLabel = say("Call the roll")) { onCall(one.call) }.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                        Text(say("Roll"), color = c.primary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    }
                } else if (one.join == null) {
                    one.tag?.let { Tag(it, one.tone) }
                }
            }
        }
    }
}

/** A subject and how far the trainee is in it. */
@Composable
internal fun CourseCard(one: Course, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(onClick = onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(46.dp).clip(RoundedCornerShape(13.dp)).background(subjectColour(one.colour)), contentAlignment = Alignment.Center) { Icon(AppIcons.Book, contentDescription = null, Modifier.size(22.dp), tint = Color.White) }
            Column(Modifier.weight(1f)) {
                Text(one.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                Text(listOfNotNull(one.by, one.lessons).joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
            }
        }
        // How far they are: not for a teacher.
        if (one.done.isEmpty()) return@Card
        Spacer(Modifier.height(12.dp))
        Meter(one.part, subjectInk(one.colour))
        Text(one.done, color = c.onSurfaceVariant, fontSize = 12.5.sp, modifier = Modifier.padding(top = 5.dp))
    }
}
