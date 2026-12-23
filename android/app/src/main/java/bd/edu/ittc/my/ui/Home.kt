package bd.edu.ittc.my.ui

import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.say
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
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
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
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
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
import bd.edu.ittc.my.learn.TODAY
import bd.edu.ittc.my.learn.Today
import bd.edu.ittc.my.pillars
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import androidx.lifecycle.compose.collectAsStateWithLifecycle

/** Room at the end of a page for the menu floating over it. */
val MenuSpace = 104.dp

@Composable
fun HomeScreen(s: Screen.Home, vm: AppViewModel) {
    var helpline by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        when (s.page) {
            Page.Dashboard -> Dashboard(s, vm)
            Page.Fees -> FeesPage(s, vm)
            Page.Profile -> ProfilePage(s, vm)
            Page.IdCard -> IdCardPage(s, vm)
            Page.Statement -> StatementPage(s, vm)
            Page.Learn -> AcademicPage(s, vm)
        }
        Row(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = Edge, vertical = 16.dp).widthIn(max = 480.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Menu(s.page, Modifier.weight(1f), vm::showPage)
            if (s.helplines.isNotEmpty() && s.page != Page.Learn) {
                Box(
                    Modifier
                        .size(60.dp)
                        .shadow(8.dp, CircleShape)
                        .clip(CircleShape)
                        .background(Red)
                        .clickable(role = Role.Button) { helpline = true }
                        .semantics { contentDescription = say("Helpline") },
                    contentAlignment = Alignment.Center,
                ) { Icon(AppIcons.Phone, contentDescription = null, Modifier.size(24.dp), tint = Color.White) }
            }
        }
    }
    if (helpline) HelplineSheet(s.helplines) { helpline = false }
}

/**
 * The menu floating over the bottom of every page: the open page is named, the others are icons.
 * With too little room for the name (a narrow phone, large letters) all are icons.
 */
@Composable
private fun Menu(page: Page, modifier: Modifier, onOpen: (Page) -> Unit) {
    val dark = isSystemInDarkTheme()
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val nameStyle = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold, fontSize = 14.sp)
    BoxWithConstraints(
        modifier
            .height(60.dp)
            .shadow(8.dp, CircleShape)
            .clip(CircleShape)
            .background(if (dark) Color(0xFF23415B) else Ink)
            .padding(8.dp),
    ) {
        val room = maxWidth
        Row(Modifier.selectableGroup()) {
            for ((target, mark, label) in listOf(
                Triple(Page.Dashboard, AppIcons.Home, say("Home")),
                Triple(Page.Learn, AppIcons.School, say("Academic")),
                Triple(Page.Fees, AppIcons.Card, say("Fees")),
                Triple(Page.IdCard, AppIcons.IdCard, say("ID card")),
                Triple(Page.Profile, AppIcons.Person, say("Profile")),
            )) {
                // The statement is opened from the fees.
                val on = page == target || (target == Page.Fees && page == Page.Statement)
                // The name, if the other icons still have room beside it.
                val named = on && room >= with(density) { measurer.measure(label, nameStyle).size.width.toDp() } + 58.dp + 36.dp * 4
                Row(
                    Modifier
                        .fillMaxHeight()
                        .then(if (named) Modifier else Modifier.weight(1f))
                        .clip(CircleShape)
                        .background(if (on) Color.White else Color.Transparent)
                        .selectable(selected = on, role = Role.Tab) { onOpen(target) }
                        .semantics { contentDescription = label }
                        .padding(horizontal = if (named) 14.dp else 0.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterHorizontally),
                ) {
                    Icon(mark, contentDescription = null, Modifier.size(22.dp), tint = if (on) Ink else Color(0xFFB4CADB))
                    if (named) Text(label, color = Ink, style = nameStyle, maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
                }
            }
        }
    }
}

/** The institute's logo, name and address; the student's photo opens the account menu. */
@Composable
private fun CollegeHeader(s: Screen.Home, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val brand = LocalBrand.current
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Logo(44, round = 0.16)
        Column(Modifier.weight(1f)) {
            Text(brand.name ?: "MY ITTC", color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            brand.profile.address?.takeIf { it.isNotBlank() }?.let {
                Text(it, color = c.onSurfaceVariant, fontSize = 12.sp, lineHeight = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Box {
            Box(
                Modifier.clip(CircleShape).clickable(role = Role.Button) { menu = true }.semantics { contentDescription = say("Account menu") },
            ) { Avatar(s.student.fullName, s.photo, 48) }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text(say("Profile")) }, onClick = { menu = false; vm.showPage(Page.Profile) })
                if (s.canChangePassword) DropdownMenuItem(text = { Text(say("Change password")) }, onClick = { menu = false; vm.changePasswordFromMenu() })
                DropdownMenuItem(text = { Text(if (Tongue.bangla) "English" else "বাংলা") }, onClick = { menu = false; Tongue.turn(!Tongue.bangla) })
                DropdownMenuItem(text = { Text(say("Sign out")) }, onClick = { menu = false; vm.signOut() })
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

// The dashboard: the institute, its two doors (the LMS and the fees) as pillars of its logo, and what
// waits in either.

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Dashboard(s: Screen.Home, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    val leaves by (vm.academic?.leaves ?: remember { MutableStateFlow(emptyMap()) }).collectAsStateWithLifecycle()
    val leaf = if (s.learn) leaves[TODAY] else null
    val shut = leaf?.sheet?.frame?.shut == true
    val today = if (shut) null else read(leaf?.sheet, Today.serializer())
    // The kept copy of another day: its classes are not today's.
    val old = leaf != null && Instant.ofEpochMilli(leaf.at).atZone(ZoneId.of("Asia/Dhaka")).toLocalDate() != LocalDate.now(ZoneId.of("Asia/Dhaka"))
    PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::refreshHome, modifier = Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().navigationBarsPadding().padding(horizontal = Edge),
        ) {
            CollegeHeader(s, vm)
            Spacer(Modifier.height(20.dp))
            if (s.notice != null) {
                LaunchedEffect(s.notice) { delay(4000); vm.noticeShown() }
                Tip(s.notice, Modifier.padding(bottom = 12.dp), mark = "✓", tint = Good)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(greeting(LocalTime.now(ZoneId.of("Asia/Dhaka")).hour), color = c.onSurfaceVariant, fontSize = 15.sp)
                if (!s.student.status.isNullOrEmpty() && s.student.status != "active") {
                    Pill(say(s.student.status.replace('_', ' ').replaceFirstChar { it.uppercase() }), c.onSurfaceVariant)
                }
            }
            Text(s.student.fullName, color = c.onBackground, fontWeight = FontWeight.ExtraBold, fontSize = 25.sp, lineHeight = 29.sp, letterSpacing = (-0.5).sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
            Spacer(Modifier.height(16.dp))
            Gate(academicDoor(s.learn, shut, today, old), feesDoor(fees, s.loading), { vm.showPage(Page.Learn) }, { vm.showPage(Page.Fees) })
            if (s.error != null) Box(Modifier.padding(top = 14.dp)) { ErrorText(s.error) }
            if (s.stale) Text(savedText(s), color = c.onSurfaceVariant, fontSize = 12.5.sp, modifier = Modifier.padding(top = 10.dp))
            Heading(say("To do"))
            ToDo(s, if (old) today?.copy(classes = emptyList()) else today, leaf, vm)
            Spacer(Modifier.height(20.dp))
            IdCardRow(s) { vm.showPage(Page.IdCard) }
            Spacer(Modifier.height(20.dp))
            CollegeFooter(vm)
            Spacer(Modifier.height(MenuSpace))
        }
    }
}

private fun savedText(s: Screen.Home) = if (s.loading) say("Updating… saved {0}", savedAt(s.feesAt)) else say("Saved information from {0}", savedAt(s.feesAt))

/** What stands on a door: a figure or a few words, and a line under it. */
internal data class DoorSign(val big: String, val small: String, val alarm: Boolean = false)

internal fun academicDoor(open: Boolean, shut: Boolean, today: Today?, old: Boolean = false): DoorSign {
    if (!open) return DoorSign(say("Opening soon"), say("The college will tell you"))
    if (shut) return DoorSign(say("Locked"), say("Opens when the fee is paid"))
    if (today == null) return DoorSign(say("Your lessons"), say("Classes and quizzes"))
    val next = today.classes.firstOrNull { !it.off && !it.past }
    val classLine = when {
        old -> say("Classes and quizzes")
        next == null -> say("No more classes today")
        next.now -> say("Class now: {0}", next.title)
        else -> say("Next class {0}", next.from)
    }
    val waiting = today.tasks.count + today.quizzes.count
    return DoorSign(if (waiting > 0) say("{0} waiting", waiting) else say("All done"), classLine)
}

internal fun feesDoor(fees: Fees?, loading: Boolean): DoorSign {
    if (fees == null) return DoorSign(if (loading) "…" else "–", say(if (loading) "Loading" else "Could not load"))
    val alert = dueAlert(fees)
    if (fees.totals.payable > 0) return DoorSign(taka(fees.totals.payable), say(if (alert?.tone == Tone.Bad) "Overdue" else "Due now"), alarm = true)
    val next = fees.installments.filter { it.balance > 0 }.minByOrNull { it.dueOn ?: "9999" } ?: return DoorSign(say("All paid"), say("Thank you!"))
    return DoorSign(say("Nothing due"), if (next.dueOn.isNullOrBlank()) say("Next: {0}", taka(next.balance)) else say("Next: {0}, {1}", shortDate(next.dueOn), taka(next.balance)))
}

/** The two doors under the logo's beam, its white curve through both. The fees' one is red while something is to be paid. */
@Composable
private fun Gate(academic: DoorSign, fees: DoorSign, onAcademic: () -> Unit, onFees: () -> Unit) {
    val back = MaterialTheme.colorScheme.background
    val calm = if (isSystemInDarkTheme()) Color(0xFF23415B) else Ink
    Column {
        Box(Modifier.fillMaxWidth().height(16.dp).clip(RoundedCornerShape(3.dp)).background(Blue))
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp).height(IntrinsicSize.Min).heightIn(min = 232.dp).drawWithContent {
                drawContent()
                val curve = Path().apply {
                    moveTo(-16.dp.toPx(), 152.dp.toPx())
                    cubicTo(size.width * 0.2f, 106.dp.toPx(), size.width * 0.5f, 95.dp.toPx(), size.width * 0.84f, 102.dp.toPx())
                }
                drawPath(curve, back, style = Stroke(9.dp.toPx(), cap = StrokeCap.Round))
            },
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Door(AppIcons.School, say("Academic"), academic, Blue, Modifier.weight(1f), onAcademic)
            Door(AppIcons.Card, say("Fees"), fees, if (fees.alarm) Bad else calm, Modifier.weight(1f).padding(top = 9.dp), onFees)
        }
    }
}

@Composable
private fun Door(icon: ImageVector, name: String, sign: DoorSign, colour: Color, modifier: Modifier, onOpen: () -> Unit) {
    Column(
        modifier
            .fillMaxHeight()
            .clip(RoundedCornerShape(bottomStart = 5.dp, bottomEnd = 5.dp))
            .background(colour)
            .clickable(role = Role.Button, onClick = onOpen)
            .semantics(mergeDescendants = true) {}
            .padding(start = 14.dp, end = 12.dp, top = 16.dp, bottom = 14.dp),
    ) {
        // The curve runs below these.
        Column(Modifier.height(138.dp)) {
            Icon(icon, contentDescription = null, Modifier.size(26.dp), tint = Color.White)
            BasicText(
                name,
                style = TextStyle(color = Color.White, fontFamily = Bricolage, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.02).em),
                maxLines = 1,
                softWrap = false,
                autoSize = TextAutoSize.StepBased(minFontSize = 10.sp, maxFontSize = 22.sp),
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        Spacer(Modifier.weight(1f))
        Text(sign.big, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 22.sp)
        Text(sign.small, color = Color.White, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
    }
}

/** What waits, the most pressing first: a fee to pay, today's classes, quizzes and assignments. */
@Composable
private fun ToDo(s: Screen.Home, today: Today?, lms: Leaf?, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    val classes = today?.classes.orEmpty().filter { !it.off && !it.past }
    val work = today?.quizzes?.rows.orEmpty().map { it to AppIcons.Quiz } + today?.tasks?.rows.orEmpty().map { it to AppIcons.Pen }
    val pay = fees?.takeIf { it.totals.payable > 0 }
    if (pay == null && classes.isEmpty() && work.isEmpty()) {
        val coming = s.loading || lms?.loading == true
        return when {
            fees != null && s.learn && (today != null || lms?.sheet?.frame?.shut == true) -> Nothing(say("Nothing is waiting. Well done."))
            fees != null && !s.learn -> Nothing(say("Your classes and work will show here."))
            else -> Nothing(if (coming) say("Loading") else say("Could not load. Pull down to try again."), AppIcons.Calendar)
        }
    }
    fun open(path: String) {
        vm.openLearn(path)
    }
    Card(padding = 0) {
        var first = true
        @Composable
        fun line() {
            if (!first) Box(Modifier.fillMaxWidth().padding(start = 68.dp).height(1.dp).background(c.outlineVariant))
            first = false
        }
        if (pay != null) {
            val alert = dueAlert(pay)
            val bad = alert?.tone == Tone.Bad
            line()
            ToDoRow(AppIcons.Card, say("Pay {0}", taka(pay.totals.payable)), (if (bad) alert.title else alert?.sub).orEmpty(), if (bad) say("Overdue") else say("Due now"), "r", c.error) { vm.showPage(Page.Fees) }
        }
        classes.take(3).forEach { one ->
            line()
            ToDoRow(AppIcons.Calendar, one.title, one.sub, if (one.now) say("Now") else one.from, if (one.now) "y" else "", subjectInk(one.colour)) { vm.openLearn(null) }
        }
        work.take(6).forEach { (row, icon) ->
            line()
            LineRow(row, icon, ::open)
        }
    }
}

@Composable
private fun ToDoRow(icon: ImageVector, title: String, sub: String, tag: String, tone: String, ink: Color, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).heightIn(min = 68.dp).padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(ink.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Icon(icon, contentDescription = null, Modifier.size(20.dp), tint = ink) }
        Column(Modifier.weight(1f)) {
            Text(title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
            if (sub.isNotEmpty()) Text(sub, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
        }
        Tag(tag, tone)
    }
}

@Composable
private fun IdCardRow(s: Screen.Home, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(Soft).background(c.surfaceVariant).clickable(role = Role.Button, onClick = onOpen).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(AppIcons.IdCard, contentDescription = null, Modifier.size(24.dp), tint = c.primary)
        Column(Modifier.weight(1f)) {
            Text(say("ID card"), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Text(listOfNotNull(s.student.studentCode, s.student.course, s.student.batch).joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.sp)
        }
        Icon(AppIcons.Next, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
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
        if (s.stale) {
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeesPage(s: Screen.Home, vm: AppViewModel) {
    BackHandler { vm.showPage(Page.Dashboard) }
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    Column(Modifier.fillMaxSize()) {
        PageBar(say("Fees"), onBack = { vm.showPage(Page.Dashboard) })
        PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::loadFees, modifier = Modifier.fillMaxSize()) {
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
