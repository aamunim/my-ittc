package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.Pillar
import bd.edu.ittc.my.PillarKind
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.Tone
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Helpline
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.brand.dialLink
import bd.edu.ittc.my.brand.webLink
import bd.edu.ittc.my.dueAlert
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Lecture
import bd.edu.ittc.my.learn.Line
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.Today
import bd.edu.ittc.my.payOptions
import bd.edu.ittc.my.pillars
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow

/** Room at the end of a page for the menu below it. */
val MenuSpace = 92.dp

/** Opens the helpline's numbers; null when the college gave none. */
private val LocalHelp = staticCompositionLocalOf<(() -> Unit)?> { null }

@Composable
fun HomeScreen(s: Screen.Home, vm: AppViewModel) {
    // Fees that fall due and news of the LMS.
    AskToTell()
    var helpline by remember { mutableStateOf(false) }
    CompositionLocalProvider(LocalHelp provides if (s.helplines.isEmpty()) null else ({ helpline = true })) {
        Box(Modifier.fillMaxSize()) {
            when (s.page) {
                Page.Dashboard -> Dashboard(s, vm)
                Page.Fees -> FeesPage(s, vm)
                Page.Profile -> ProfilePage(s, vm)
                Page.IdCard -> IdCardPage(s, vm)
                Page.Statement -> StatementPage(s, vm)
                Page.Learn -> AcademicPage(s, vm)
            }
            Menu(s.page, Modifier.align(Alignment.BottomCenter), vm::showPage)
        }
    }
    if (helpline) HelplineSheet(s.helplines) { helpline = false }
}

/** The menu at the foot of every page: five icons, each with its name. */
@Composable
private fun Menu(page: Page, modifier: Modifier, onOpen: (Page) -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth().background(c.surface).pointerInput(Unit) {}, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
        Row(Modifier.navigationBarsPadding().widthIn(max = 560.dp).fillMaxWidth().height(66.dp).padding(horizontal = 4.dp).selectableGroup()) {
            for ((target, mark, label) in listOf(
                Triple(Page.Dashboard, AppIcons.Home, say("Home")),
                Triple(Page.Learn, AppIcons.School, say("Academic")),
                Triple(Page.Fees, AppIcons.Card, say("Fees")),
                Triple(Page.IdCard, AppIcons.IdCard, say("ID card")),
                Triple(Page.Profile, AppIcons.Person, say("Profile")),
            )) {
                // The statement is opened from the fees.
                val on = page == target || (target == Page.Fees && page == Page.Statement)
                val ink = if (on) c.primary else c.onSurfaceVariant
                Column(
                    Modifier.weight(1f).fillMaxHeight().selectable(selected = on, role = Role.Tab) { onOpen(target) }.semantics { contentDescription = label },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    Icon(mark, contentDescription = null, Modifier.size(23.dp), tint = ink)
                    BasicText(
                        label,
                        style = TextStyle(color = ink, fontFamily = Bricolage, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center),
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

/** A round button on a page's own ground. */
@Composable
private fun SoftIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        Modifier.size(48.dp).clip(CircleShape).background(c.surfaceVariant).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.onSurface) }
}

/** The helpline, on every page of the app's own. */
@Composable
internal fun HelpButton() {
    LocalHelp.current?.let { SoftIcon(AppIcons.Phone, say("Helpline"), it) }
}

/** The logo, who is signed in, the helpline and the notices. */
@Composable
private fun StudentHeader(s: Screen.Home, unread: Int, onNotices: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Logo(40, round = 0.16)
        Column(Modifier.weight(1f)) {
            Text(s.student.fullName, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 18.sp, lineHeight = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
            val status = s.student.status?.takeIf { it.isNotEmpty() && it != "active" }?.let { say(it.replace('_', ' ').replaceFirstChar { f -> f.uppercase() }) }
            Text(listOfNotNull(listOfNotNull(s.student.course, s.student.batch).joinToString(" "), s.student.studentCode, status).filter { it.isNotEmpty() }.joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        HelpButton()
        if (s.learn) {
            Box {
                SoftIcon(AppIcons.Bell, if (unread > 0) say("Notices, {0} new", unread) else say("Notices"), onNotices)
                if (unread > 0) Count(unread, Modifier.align(Alignment.TopEnd).offset(4.dp, (-4).dp))
            }
        }
    }
}

/** Office's phone and website, the institute's name and the app's version. */
@Composable
private fun CollegeFooter(vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val brand = LocalBrand.current
    val uri = LocalUriHandler.current
    val dial = dialLink(brand.profile.phone)
    val web = webLink(brand.profile.web)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (dial != null || web != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // A tablet may have no dialer.
                if (dial != null) LinkButton(say("Call office"), { runCatching { uri.openUri(dial) } })
                if (web != null) LinkButton(say("Website"), { vm.openLink(web) })
            }
        }
        brand.name?.let { Text("© $it", fontSize = 11.sp, color = c.onSurfaceVariant, textAlign = TextAlign.Center) }
        Text(say("MY ITTC v{0} · Pull down to refresh", BuildConfig.VERSION_NAME), fontSize = 11.sp, color = c.onSurfaceVariant.copy(alpha = 0.7f))
    }
}

private fun savedAt(millis: Long): String = dateTime(Instant.ofEpochMilli(millis).toString())

// The dashboard: how far the student is with the classes, the lessons and the fees, what to do first, and
// today's classes.

@Composable
private fun Dashboard(s: Screen.Home, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val leaves by (vm.academic?.leaves ?: remember { MutableStateFlow(emptyMap()) }).collectAsStateWithLifecycle()
    val leaf = if (s.learn) leaves[TODAY] else null
    val shut = leaf?.sheet?.frame?.shut == true
    val today = if (shut) null else read(leaf?.sheet, Today.serializer())
    // The kept copy of another day: its classes are not today's.
    val old = leaf != null && Instant.ofEpochMilli(leaf.at).atZone(ZoneId.of("Asia/Dhaka")).toLocalDate() != LocalDate.now(ZoneId.of("Asia/Dhaka"))
    Pulled(s.loading, vm::refreshHome, Modifier.fillMaxSize().background(pale), updating(s)) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 24.dp, bottomEnd = 24.dp)).background(c.surface).statusBarsPadding().padding(start = Edge, end = Edge, top = 12.dp, bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                StudentHeader(s, leaf?.sheet?.frame?.unread ?: 0) { vm.openLearn("learn/notices") }
                if (s.notice != null) {
                    LaunchedEffect(s.notice) { delay(4000); vm.noticeShown() }
                    Tip(s.notice, mark = "✓", tint = Good)
                }
                Dials(dials(s.fees, today, lms = s.learn && !shut), s, vm)
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = Edge).navigationBarsPadding()) {
                if (s.error != null) Box(Modifier.padding(top = 14.dp)) { ErrorText(s.error) }
                if (s.stale && (!s.loading || s.error != null)) Text(savedText(s), color = c.onSurfaceVariant, fontSize = 12.5.sp, modifier = Modifier.padding(top = 10.dp))
                Heading(say("Do these first"))
                ToDo(s, today, leaf, vm)
                TodaysClasses(s, today, shut, old, leaf, vm)
                today?.news?.let {
                    Spacer(Modifier.height(14.dp))
                    NewsRow(it, vm::openLearn)
                }
                Spacer(Modifier.height(20.dp))
                CollegeFooter(vm)
                Spacer(Modifier.height(MenuSpace))
            }
        }
    }
}

private fun savedText(s: Screen.Home) = say("Saved information from {0}", savedAt(s.feesAt))

private fun updating(s: Screen.Home) = if (s.stale && s.error == null) say("Updating… saved {0}", savedAt(s.feesAt)) else null

/** A figure of how far the student is. [part]: 0 to 100, or null when it is not known; [low]: less than it should be. */
internal data class Dial(val name: String, val big: String, val sub: String, val part: Int?, val opens: String?, val low: Boolean = false)

/** The classes, the lessons and the fees; without the LMS only the fees. */
internal fun dials(fees: Fees?, today: Today?, lms: Boolean): List<Dial> {
    fun percent(n: Int?) = if (n == null) "–" else digits("$n%")
    val came = today?.attendance
    val done = today?.finished
    val lessons = done?.takeIf { it.all > 0 }?.let { 100 * it.done / it.all }
    // What is to be paid in all: a student with a full discount has paid it.
    val whole = fees?.let { it.totals.charged - it.totals.discounted } ?: 0.0
    // 100 only when nothing is left.
    val paid = fees?.takeIf { it.installments.isNotEmpty() || it.totals.charged > 0 }?.let { if (it.totals.balance <= 0) 100 else (100 * it.totals.paid / whole).toInt().coerceIn(0, 99) }
    // With nothing to pay now, the day of the next installment.
    val next = fees?.takeIf { it.totals.payable <= 0 }?.installments?.filter { it.balance > 0 && !it.dueOn.isNullOrBlank() }?.minByOrNull { it.dueOn.orEmpty() }
        ?.let { say("Next: {0}", shortDate(it.dueOn).substringBeforeLast(' ')) }
    return listOfNotNull(
        Dial(
            say("Attendance"), percent(came?.part),
            when {
                came == null -> ""
                came.part == null -> say("No roll call yet")
                else -> say("{0}% needed", came.need)
            },
            came?.part, "learn/attendance", low = came?.part != null && came.part < came.need,
        ).takeIf { lms },
        Dial(say("Lessons"), percent(lessons), if (done == null) "" else if (done.all == 0) say("None yet") else say("{0} of {1}", done.done, done.all), lessons, "learn/subjects").takeIf { lms },
        Dial(say("Fees paid"), percent(paid), if (fees == null || paid == null) "" else if (lms) next ?: taka(fees.totals.paid) else listOfNotNull(say("{0} of {1} paid", taka(fees.totals.paid), taka(whole)), next).joinToString("\n"), paid, null),
    )
}

/** The rings side by side; a single one with its words beside it. */
@Composable
private fun Dials(list: List<Dial>, s: Screen.Home, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    fun open(one: Dial) = if (one.opens != null) vm.openLearn(one.opens) else vm.showPage(Page.Fees)
    @Composable
    fun ring(one: Dial) = Ring(one.part ?: 0, one.big, null, 78, if (one.low) c.error else if (one.opens == null) c.onSurface else c.primary, c.onSurface)
    val alone = list.singleOrNull()
    if (alone != null) {
        Row(
            Modifier.fillMaxWidth().clip(Soft).clickable(role = Role.Button) { open(alone) },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            ring(alone)
            Column(Modifier.weight(1f)) {
                Text(alone.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                if (alone.sub.isNotEmpty()) Text(alone.sub, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            }
        }
        return
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        list.forEach { one ->
            Column(
                Modifier.weight(1f).clip(Soft).clickable(role = Role.Button) { open(one) }.padding(vertical = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ring(one)
                Spacer(Modifier.height(8.dp))
                BasicText(
                    one.name,
                    style = TextStyle(color = c.onSurface, fontFamily = Bricolage, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
                    maxLines = 1,
                    softWrap = false,
                    autoSize = TextAutoSize.StepBased(minFontSize = 9.sp, maxFontSize = 14.sp),
                )
                Text(one.sub, color = if (one.low) c.error else c.onSurfaceVariant, fontSize = 12.5.sp, lineHeight = 16.sp, textAlign = TextAlign.Center)
            }
        }
    }
}

/** What waits, the most pressing first: a fee to pay, late work, quizzes and assignments. */
@Composable
private fun ToDo(s: Screen.Home, today: Today?, lms: Leaf?, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    val work = waiting(today)
    val pay = fees?.takeIf { it.totals.payable > 0 }
    if (pay == null && work.isEmpty()) {
        val coming = s.loading || lms?.loading == true
        val known = !s.learn || today != null || lms?.sheet?.frame?.shut == true
        return if (fees != null && known) Nothing(say("Nothing is waiting. Well done.")) else Nothing(if (coming) say("Loading") else say("Could not load. Pull down to try again."), AppIcons.Clock)
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (pay != null) {
            val alert = dueAlert(pay)
            val late = alert?.tone == Tone.Bad
            // Straight to paying where it is open; else the fees page says why it is not.
            val ready = pay.online.enabled && !s.stale && payOptions(pay).isNotEmpty()
            JobRow(AppIcons.Card, say("Pay {0}", taka(pay.totals.payable)), (if (late) alert.title else alert?.sub).orEmpty(), if (ready) say("Pay") else say("See"), late, main = true) { if (ready) vm.openPay() else vm.showPage(Page.Fees) }
        }
        // Few enough that today's classes stay near.
        val some = work.take(if (pay != null) 2 else 3)
        some.forEach { (row, quiz) ->
            JobRow(if (quiz) AppIcons.Quiz else AppIcons.Pen, row.title, row.sub, if (quiz) row.tag ?: say("Start") else say("Open"), row.late) { vm.openLearn(row.path) }
        }
        val all = (today?.tasks?.count ?: 0) + (today?.quizzes?.count ?: 0)
        if (all > some.size) LinkButton(say("See all {0}", all), { vm.openLearn(null) }, Modifier.align(Alignment.CenterHorizontally))
    }
}

/** The work of the LMS, late first; true for a quiz. */
internal fun waiting(today: Today?): List<Pair<Line, Boolean>> =
    (today?.quizzes?.rows.orEmpty().map { it to true } + today?.tasks?.rows.orEmpty().map { it to false }).sortedByDescending { it.first.late }

/** Something to do: the whole row does what its button says. */
@Composable
private fun JobRow(icon: ImageVector, title: String, sub: String, act: String, late: Boolean, main: Boolean = false, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ink = if (late) c.error else c.primary
    Row(
        Modifier.fillMaxWidth().clip(Soft).background(c.surface).clickable(role = Role.Button, onClick = onOpen).heightIn(min = 68.dp).padding(start = 14.dp, end = 12.dp, top = 11.dp, bottom = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(23.dp), tint = ink)
        Column(Modifier.weight(1f)) {
            Text(title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (sub.isNotEmpty()) Text(sub, color = if (late) c.error else c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
        }
        Box(
            Modifier.widthIn(min = 68.dp).heightIn(min = 40.dp).clip(RoundedCornerShape(10.dp)).background(if (main) c.primary else c.primaryContainer).padding(horizontal = 12.dp, vertical = 6.dp),
            contentAlignment = Alignment.Center,
        ) { Text(act, color = if (main) c.onPrimary else c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 96.dp)) }
    }
}

/** What is left of today's classes as tiles, or why there are none. */
@Composable
private fun TodaysClasses(s: Screen.Home, today: Today?, shut: Boolean, old: Boolean, lms: Leaf?, vm: AppViewModel) {
    if (!s.learn) {
        Heading(say("Academic"))
        return Nothing(say("Opening soon. The college will tell you."), AppIcons.School)
    }
    if (shut) {
        Heading(say("Academic"))
        return Nothing(say("Locked. It opens when the fee is paid."), AppIcons.Lock)
    }
    Heading(say("Classes today"), say("Routine")) { vm.openLearn("learn/routine") }
    val all = today?.classes.orEmpty()
    val left = all.filter { !it.off && !it.past }
    when {
        today == null || old -> Nothing(if (lms?.loading == true) say("Loading") else say("Could not load. Pull down to try again."), AppIcons.Calendar)
        left.isEmpty() -> Nothing(if (all.isEmpty()) say("No classes today.") else say("No more classes today"), AppIcons.Calendar)
        else -> {
            val across = if (LocalDensity.current.fontScale > 1.25f) 1 else 2
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                left.chunked(across).forEach { pair ->
                    Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        pair.forEach { one -> ClassTile(one, Modifier.weight(1f)) { if (one.join != null) vm.openLink(one.join) else vm.openLearn("learn/routine") } }
                    }
                }
            }
        }
    }
}

/** A class: dark while it runs. One that can be joined online opens its room. */
@Composable
private fun ClassTile(one: Lecture, modifier: Modifier, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ground = if (one.now) (if (isSystemInDarkTheme()) Color(0xFF23415B) else Ink) else c.surface
    val soft = if (one.now) Color(0xFFC4D8E7) else c.onSurfaceVariant
    Column(
        modifier.fillMaxHeight().clip(Soft).background(ground).clickable(role = Role.Button, onClick = onOpen).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(if (one.now) say("Now, until {0}", one.to) else one.from, color = if (one.now) soft else c.primary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
        Text(one.title, color = if (one.now) Color.White else c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 20.sp)
        Text(one.sub, color = soft, fontSize = 13.sp, lineHeight = 17.sp)
        if (one.join != null) Text(say("Join"), color = if (one.now) Color.White else c.primary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
    }
}

/** The newest notice not read yet. */
@Composable
private fun NewsRow(one: Line, onOpen: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(Soft).background(c.surface).clickable(role = Role.Button) { onOpen(one.path ?: "learn/notices") }.heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(AppIcons.Bell, contentDescription = null, Modifier.size(23.dp), tint = c.primary)
        Column(Modifier.weight(1f)) {
            Text(one.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (one.sub.isNotEmpty()) Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.sp)
        }
        Icon(AppIcons.Next, contentDescription = null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
    }
}

/** What is due now, and the most pressing thing about the fees as the server's rules say. */
@Composable
private fun DueNow(s: Screen.Home, fees: Fees) {
    val c = MaterialTheme.colorScheme
    val alert = dueAlert(fees)
    Column(Modifier.fillMaxWidth().padding(bottom = 18.dp)) {
        BasicText(
            if (fees.totals.payable > 0) taka(fees.totals.payable) else say("Nothing due"),
            style = TextStyle(color = c.onBackground, fontFamily = Bricolage, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.03).em),
            maxLines = 1,
            autoSize = TextAutoSize.StepBased(minFontSize = 24.sp, maxFontSize = if (fees.totals.payable > 0) 66.sp else 40.sp),
            modifier = Modifier.semantics { contentDescription = say("Due now: {0}", taka(fees.totals.payable)) },
        )
        if (alert != null) {
            // The figure above already says how much is due; only an overdue or a coming one is named.
            if (alert.tone != Tone.Warn) {
                Text(alert.title, color = if (alert.tone == Tone.Bad) c.error else c.onBackground, fontWeight = FontWeight.Bold, fontSize = 17.sp)
            }
            Text(alert.sub, color = if (alert.tone == Tone.Warn) c.error else c.onSurfaceVariant, fontWeight = if (alert.tone == Tone.Warn) FontWeight.Bold else FontWeight.Normal, fontSize = 15.sp)
            if (alert.lateFee != null) Text(alert.lateFee, color = c.onSurfaceVariant, fontSize = 13.5.sp)
        } else {
            Text(say("Nothing is due now"), color = c.onSurfaceVariant, fontSize = 15.sp)
        }
        if (s.stale && (!s.loading || s.error != null)) {
            Text(savedText(s), color = c.onSurfaceVariant, fontSize = 12.5.sp, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

/**
 * Every installment as a pillar under the logo's beam: blue as far as it is paid, red if it is to be
 * paid now, pale if it comes later. The logo's white curve runs through the ones up to now. Those
 * that do not fit are scrolled sideways, starting at the first one owing.
 */
@Composable
private fun PillarChart(list: List<Pillar>) {
    if (list.isEmpty()) return
    val c = MaterialTheme.colorScheme
    val pale = c.primaryContainer
    val owing = list.indexOfFirst { it.kind != PillarKind.Paid }
    val reach = if (owing < 0) list.lastIndex else owing
    val summary = say("{0} of {1} installments paid", list.count { it.kind == PillarKind.Paid }, list.size)
    val scroll = rememberScrollState()
    BoxWithConstraints(
        Modifier
            .fillMaxWidth()
            .clearAndSetSemantics { contentDescription = summary },
    ) {
        val gap = 10.dp
        val side = 12.dp
        // A pillar must hold its number, whatever the size of the letters.
        val room = (maxWidth - side * 2 - gap * (list.size - 1)) / list.size
        val least = 34.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
        val many = room < least
        val each = if (many) maxOf(50.dp, least) else room
        val step = with(LocalDensity.current) { (each + gap).roundToPx() }
        LaunchedEffect(list.size, reach) { if (many) scroll.scrollTo((reach - 1).coerceAtLeast(0) * step) }
        Column {
            Box(Modifier.fillMaxWidth().height(15.dp).clip(RoundedCornerShape(3.dp)).background(Blue))
            Column(if (many) Modifier.horizontalScroll(scroll) else Modifier) {
                Row(
                    Modifier
                        .padding(horizontal = side)
                        .height(150.dp)
                        .drawWithContent {
                            drawContent()
                            if (reach > 0) {
                                // Ends inside the last pillar it reaches, as the curve in the logo does.
                                val end = reach * (each + gap).toPx() + each.toPx() * 0.72f
                                val curve = Path().apply {
                                    moveTo(-8.dp.toPx(), size.height * 0.66f)
                                    cubicTo(end * 0.22f, size.height * 0.36f, end * 0.6f, size.height * 0.26f, end, size.height * 0.28f)
                                }
                                drawPath(curve, c.background, style = Stroke(7.dp.toPx(), cap = StrokeCap.Round))
                            }
                        },
                    horizontalArrangement = Arrangement.spacedBy(gap),
                ) {
                    list.forEach { p -> PillarBar(p, pale, Modifier.width(each)) }
                }
                Row(Modifier.padding(start = side, end = side, top = 6.dp), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    list.forEach { p ->
                        val now = p.kind == PillarKind.Now
                        Text(
                            p.month,
                            fontSize = 12.5.sp,
                            maxLines = 1,
                            textAlign = TextAlign.Center,
                            color = if (now) c.error else c.onSurfaceVariant,
                            fontWeight = if (now) FontWeight.Bold else FontWeight.Normal,
                            modifier = Modifier.width(each),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PillarBar(p: Pillar, pale: Color, modifier: Modifier) {
    val rest = if (p.kind == PillarKind.Now) Red else pale
    Column(
        modifier
            .fillMaxHeight()
            // The red pillar stands clear of the beam, as in the logo.
            .padding(top = if (p.kind == PillarKind.Now) 9.dp else 0.dp)
            .clip(RoundedCornerShape(bottomStart = 3.dp, bottomEnd = 3.dp))
            .drawBehind {
                drawRect(rest)
                drawRect(Blue, size = Size(size.width, size.height * p.part))
            }
            .padding(bottom = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.Bottom),
    ) {
        if (p.kind == PillarKind.Paid) Icon(AppIcons.Check, contentDescription = null, Modifier.size(18.dp), tint = Color.White)
        Text(
            p.mark,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
            color = if (p.kind == PillarKind.Later) MaterialTheme.colorScheme.onSurfaceVariant else Color.White,
        )
    }
}

@Composable
private fun Paper(icon: ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        modifier.fillMaxWidth().heightIn(min = 56.dp).clip(Round).background(c.surfaceVariant).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(21.dp), tint = c.primary)
        Text(label, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, color = c.onSurface, maxLines = 1)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HelplineSheet(numbers: List<Helpline>, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    ModalBottomSheet(onDismissRequest = onClose, containerColor = c.surface) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(horizontal = Edge).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(say("Helpline"), fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, letterSpacing = (-0.6).sp, color = c.onSurface)
            numbers.forEach { n ->
                // A tablet may have no dialer.
                Panel(onClick = { runCatching { uri.openUri("tel:${n.phone}") } }, padding = 12) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(n.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.onSurface)
                            if (!n.name.isNullOrBlank()) Text(n.name, fontSize = 12.5.sp, color = c.onSurfaceVariant)
                            Text(n.phone, fontSize = 12.5.sp, color = c.onSurfaceVariant)
                        }
                        Box(Modifier.size(40.dp).clip(CircleShape).background(Red), contentAlignment = Alignment.Center) {
                            Icon(AppIcons.Phone, contentDescription = say("Call"), Modifier.size(20.dp), tint = Color.White)
                        }
                    }
                }
            }
        }
    }
}

// The fees: what is due now in the largest letters, every installment as a pillar, the way to pay, the
// papers, and the installments one by one.

@Composable
private fun FeesPage(s: Screen.Home, vm: AppViewModel) {
    BackHandler { vm.showPage(Page.Dashboard) }
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    Column(Modifier.fillMaxSize()) {
        PageBar(say("Fees"), onBack = { vm.showPage(Page.Dashboard) }) { HelpButton() }
        Pulled(s.loading, vm::loadFees, Modifier.fillMaxSize(), updating(s)) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Edge).navigationBarsPadding()) {
                when {
                    fees == null && s.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    fees == null -> Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        ErrorText(s.error)
                        QuietButton(say("Try again"), vm::loadFees)
                    }
                    else -> {
                        val pillars = pillars(fees)
                        DueNow(s, fees)
                        if (s.error != null) Box(Modifier.padding(bottom = 12.dp)) { ErrorText(s.error) }
                        PillarChart(pillars)
                        Spacer(Modifier.height(16.dp))
                        PayHere(s, fees, vm::openPay)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Paper(AppIcons.Receipt, say("Receipts"), Modifier.weight(1f), vm::openReceipts)
                            Paper(AppIcons.Document, say("Statement"), Modifier.weight(1f)) { vm.showPage(Page.Statement) }
                        }
                        Heading(say("Installments"))
                        val t = fees.totals
                        Text(
                            listOfNotNull(say("{0} of {1} paid", taka(t.paid), taka(t.charged - t.discounted)), say("{0} left", taka(t.balance)).takeIf { t.balance > 0 }).joinToString(", "),
                            color = c.onSurfaceVariant,
                            fontSize = 14.sp,
                            modifier = Modifier.padding(bottom = 6.dp),
                        )
                        if (fees.installments.isEmpty()) Text(say("No installments yet."), color = c.onSurfaceVariant, modifier = Modifier.padding(vertical = 20.dp))
                        fees.installments.forEachIndexed { i, one ->
                            if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                            InstallmentRow(one, pillars[i])
                        }
                    }
                }
                Spacer(Modifier.height(MenuSpace))
            }
        }
    }
}

/** Pay now, or why paying is not open. */
@Composable
private fun PayHere(s: Screen.Home, fees: Fees, onPay: () -> Unit) {
    if (fees.totals.payable <= 0) return
    Box(Modifier.padding(bottom = 10.dp)) {
        when {
            // Never pay against the kept copy.
            s.stale -> Tip(say("Paying opens once the latest amount is in. Pull down to refresh."))
            fees.online.enabled -> MainButton(say("Pay {0}", taka(fees.totals.payable)), onPay)
            else -> Tip(say("Online payment is off right now. Please pay at the office."))
        }
    }
}

@Composable
private fun InstallmentRow(i: Installment, p: Pillar) {
    val c = MaterialTheme.colorScheme
    val due = if (i.dueOn.isNullOrBlank()) null else shortDate(i.dueOn)
    val line = when (i.status) {
        "paid" -> say("Paid")
        "overdue" -> if (due != null) say("Overdue since {0}", due) else say("Overdue")
        "partly_paid" -> listOfNotNull(say("Part paid"), due?.let { say("due {0}", it) }).joinToString(" · ")
        else -> if (due != null) say("Due {0}", due) else say("Due")
    }
    val now = p.kind == PillarKind.Now
    val ink = if (now) c.error else c.primary
    Row(
        Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(vertical = 12.dp).semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(ink.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(if (p.kind == PillarKind.Paid) AppIcons.Check else if (now) AppIcons.Card else AppIcons.Calendar, contentDescription = null, Modifier.size(20.dp), tint = ink)
        }
        Column(Modifier.weight(1f)) {
            Text(i.label, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 20.sp, color = c.onBackground)
            Text(line, fontSize = 13.5.sp, color = if (now) c.error else c.onSurfaceVariant)
            if (i.discounted > 0) Text(say("Discount {0}", taka(i.discounted)), fontSize = 13.sp, color = c.onSurfaceVariant)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(taka(i.charged - i.discounted), fontWeight = FontWeight.Bold, fontSize = 17.sp, color = if (now) c.error else c.onBackground)
            if (i.balance > 0 && i.paid > 0) Text(say("{0} left", taka(i.balance)), fontSize = 13.sp, color = c.onSurfaceVariant)
        }
    }
}
