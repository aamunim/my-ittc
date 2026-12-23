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
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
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
import bd.edu.ittc.my.lateFeeNote
import bd.edu.ittc.my.pillars
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.delay

/** Room at the end of a page for the menu floating over it. */
val MenuSpace = 104.dp

@Composable
fun HomeScreen(s: Screen.Home, vm: AppViewModel) {
    LaunchedEffect(s.learn) { if (!s.learn && s.page == Page.Learn) vm.leaveLearn() }
    var helpline by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        when (s.page) {
            Page.Dashboard -> Dashboard(s, vm)
            Page.Fees -> FeesPage(s, vm)
            Page.Profile -> ProfilePage(s, vm)
            Page.IdCard -> IdCardPage(s, vm)
            Page.Statement -> StatementPage(s, vm)
            Page.Learn -> Unit
        }
        // Once opened it stays, so that coming back finds the same page.
        var learning by remember(s.student.id) { mutableStateOf(false) }
        if (s.page == Page.Learn) learning = true
        if (learning && s.learn) LearnPage(vm, shown = s.page == Page.Learn)
        Row(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = Edge, vertical = 16.dp).widthIn(max = 480.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Menu(s.page, s.learn, Modifier.weight(1f), vm::showPage)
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
private fun Menu(page: Page, learn: Boolean, modifier: Modifier, onOpen: (Page) -> Unit) {
    val dark = isSystemInDarkTheme()
    val letters = LocalDensity.current.fontScale
    BoxWithConstraints(
        modifier
            .height(60.dp)
            .shadow(8.dp, CircleShape)
            .clip(CircleShape)
            .background(if (dark) Color(0xFF23415B) else Ink)
            .padding(8.dp),
    ) {
        // The name's pill at its widest, beside the other icons easy to touch.
        val roomForName = maxWidth >= 60.dp + (if (Tongue.bangla) 76.dp else 60.dp) * letters + 44.dp * if (learn) 4 else 3
        Row(Modifier.selectableGroup()) {
            for ((target, mark, label) in listOfNotNull(
                Triple(Page.Dashboard, AppIcons.Home, say("Home")),
                Triple(Page.Learn, AppIcons.Book, say("Learn")).takeIf { learn },
                Triple(Page.Fees, AppIcons.Card, say("Fees")),
                Triple(Page.IdCard, AppIcons.IdCard, say("ID card")),
                Triple(Page.Profile, AppIcons.Person, say("Profile")),
            )) {
                // The statement is opened from the dashboard: it belongs to Home.
                val on = page == target || (target == Page.Dashboard && page == Page.Statement)
                val named = on && roomForName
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
                    if (named) Text(label, color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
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

// The dashboard: the institute, what is due now in the largest letters, every installment as a pillar
// of the institute's logo, the way to pay, and the student's papers.

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Dashboard(s: Screen.Home, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::loadFees, modifier = Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().navigationBarsPadding().padding(horizontal = Edge),
        ) {
            CollegeHeader(s, vm)
            Spacer(Modifier.height(22.dp))
            if (s.notice != null) {
                LaunchedEffect(s.notice) { delay(4000); vm.noticeShown() }
                Tip(s.notice, Modifier.padding(bottom = 12.dp), mark = "✓", tint = Good)
            }
            val hour = LocalTime.now(ZoneId.of("Asia/Dhaka")).hour
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${greeting(hour)}, ${s.student.fullName}", color = c.onSurfaceVariant, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                if (!s.student.status.isNullOrEmpty() && s.student.status != "active") {
                    Pill(say(s.student.status.replace('_', ' ').replaceFirstChar { it.uppercase() }), c.onSurfaceVariant)
                }
            }
            if (fees != null) {
                DueNow(s, fees)
                PillarChart(pillars(fees)) { vm.showPage(Page.Fees) }
                Spacer(Modifier.height(16.dp))
                // Never pay against the kept copy.
                if (fees.totals.payable > 0 && fees.online.enabled && !s.stale) {
                    MainButton(say("Pay {0}", taka(fees.totals.payable)), vm::openPay)
                } else {
                    QuietButton(say("View installments"), { vm.showPage(Page.Fees) })
                }
            } else if (s.loading) {
                Box(Modifier.fillMaxWidth().padding(vertical = 60.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
            if (s.error != null || (fees == null && !s.loading)) {
                Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    ErrorText(s.error)
                    if (fees == null) QuietButton(say("Try again"), vm::loadFees)
                }
            }
            Spacer(Modifier.height(12.dp))
            Papers(s, vm)
            Spacer(Modifier.height(20.dp))
            CollegeFooter(vm)
            Spacer(Modifier.height(MenuSpace))
        }
    }
}

/** What is due now, and the most pressing thing about the fees as the server's rules say. */
@Composable
private fun DueNow(s: Screen.Home, fees: Fees) {
    val c = MaterialTheme.colorScheme
    val alert = dueAlert(fees)
    Column(Modifier.fillMaxWidth().padding(bottom = 18.dp)) {
        BasicText(
            taka(fees.totals.payable),
            style = TextStyle(color = c.onBackground, fontFamily = Bricolage, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.03).em),
            maxLines = 1,
            autoSize = TextAutoSize.StepBased(minFontSize = 30.sp, maxFontSize = 66.sp),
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
            Text(
                if (s.loading) say("Updating… saved {0}", savedAt(s.feesAt)) else say("Saved information from {0}", savedAt(s.feesAt)),
                color = c.onSurfaceVariant,
                fontSize = 12.5.sp,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
    }
}

/**
 * Every installment as a pillar under the logo's beam: blue as far as it is paid, red if it is to be
 * paid now, pale if it comes later. The logo's white curve runs through the ones up to now. Those
 * that do not fit are scrolled sideways, starting at the first one owing.
 */
@Composable
private fun PillarChart(list: List<Pillar>, onOpen: () -> Unit) {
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
            .clickable(role = Role.Button, onClickLabel = say("See all installments"), onClick = onOpen)
            .clearAndSetSemantics {
                contentDescription = summary
                role = Role.Button
                onClick(say("See all installments")) { onOpen(); true }
            },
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

/** The student's papers: the ID card large, with the roll and batch on it, and the two others. */
@Composable
private fun Papers(s: Screen.Home, vm: AppViewModel) {
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(
            Modifier
                .weight(1.25f)
                .fillMaxHeight()
                .heightIn(min = 136.dp)
                .clip(Round)
                .background(Blue)
                .clickable(role = Role.Button) { vm.showPage(Page.IdCard) }
                .padding(14.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(AppIcons.IdCard, contentDescription = null, Modifier.size(20.dp), tint = Color.White)
                Text(say("ID card"), color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            }
            Column(Modifier.padding(top = 14.dp)) {
                Text(s.student.studentCode, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 21.sp, lineHeight = 24.sp)
                val study = listOfNotNull(s.student.course, s.student.batch).joinToString(" · ")
                if (study.isNotEmpty()) Text(study, color = Color.White, fontSize = 13.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Paper(AppIcons.Receipt, say("Receipts"), Modifier.weight(1f), vm::openReceipts)
            Paper(AppIcons.Document, say("Statement"), Modifier.weight(1f)) { vm.showPage(Page.Statement) }
        }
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

// The fees: every installment down one long pillar, with the way to pay beside the first one to pay now.

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeesPage(s: Screen.Home, vm: AppViewModel) {
    BackHandler { vm.showPage(Page.Dashboard) }
    val c = MaterialTheme.colorScheme
    val fees = s.fees
    Column(Modifier.fillMaxSize()) {
        PageBar(say("Fees"), onBack = null) { LinkButton(say("Receipts"), vm::openReceipts) }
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
                        val t = fees.totals
                        Text(say("{0} of {1} paid", taka(t.paid), taka(t.charged - t.discounted)), color = c.onSurfaceVariant, fontSize = 15.5.sp)
                        if (t.balance > 0) Text(say("{0} left", taka(t.balance)), color = c.onSurfaceVariant, fontSize = 15.5.sp)
                        if (s.error != null) Box(Modifier.padding(top = 12.dp)) { ErrorText(s.error) }
                        Spacer(Modifier.height(18.dp))
                        if (fees.installments.isEmpty()) Text(say("No installments yet."), color = c.onSurfaceVariant, modifier = Modifier.padding(vertical = 20.dp))
                        val pillars = pillars(fees)
                        val first = pillars.indexOfFirst { it.kind == PillarKind.Now }
                        // Something to pay that no installment shows: the way to pay comes first.
                        if (first < 0) PayHere(s, fees, null, vm::openPay)
                        fees.installments.forEachIndexed { i, one ->
                            InstallmentRow(one, pillars[i]) { if (i == first) PayHere(s, fees, one.id, vm::openPay) }
                        }
                    }
                }
                Spacer(Modifier.height(MenuSpace))
            }
        }
    }
}

/** The late fee that would follow, and Pay now, or why paying is not open. */
@Composable
private fun PayHere(s: Screen.Home, fees: Fees, installmentId: String?, onPay: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val note = installmentId?.let { lateFeeNote(fees, it) }
    Column(Modifier.padding(top = 2.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (note != null) Text(note, color = c.onSurfaceVariant, fontSize = 13.5.sp)
        if (fees.totals.payable > 0) {
            when {
                s.stale -> Tip(say("Paying opens once the latest amount is in. Pull down to refresh."))
                fees.online.enabled -> MainButton(say("Pay {0}", taka(fees.totals.payable)), onPay)
                else -> Tip(say("Online payment is off right now. Please pay at the office."))
            }
        }
    }
}

@Composable
private fun InstallmentRow(i: Installment, p: Pillar, below: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    val rest = if (p.kind == PillarKind.Now) Red else c.primaryContainer
    val due = if (i.dueOn.isNullOrBlank()) null else shortDate(i.dueOn)
    val line = when (i.status) {
        "paid" -> say("Paid")
        "overdue" -> if (due != null) say("Overdue since {0}", due) else say("Overdue")
        "partly_paid" -> listOfNotNull(say("Part paid"), due?.let { say("due {0}", it) }).joinToString(" · ")
        else -> if (due != null) say("Due {0}", due) else say("Due")
    }
    val strong = if (p.kind == PillarKind.Now) c.error else if (p.kind == PillarKind.Paid) c.primary else c.onBackground
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
        Box(
            Modifier.width(24.dp).fillMaxHeight().drawBehind {
                drawRect(rest)
                drawRect(Blue, size = Size(size.width, size.height * p.part))
            },
        )
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(vertical = 12.dp).semantics(mergeDescendants = true) {},
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(i.label, fontWeight = FontWeight.Bold, fontSize = 17.sp, lineHeight = 21.sp, color = c.onBackground)
                    Text(line, fontSize = 13.5.sp, color = if (p.kind == PillarKind.Now) c.error else c.onSurfaceVariant)
                    if (i.discounted > 0) Text(say("Discount {0}", taka(i.discounted)), fontSize = 13.sp, color = c.onSurfaceVariant)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(taka(i.charged - i.discounted), fontWeight = FontWeight.Bold, fontSize = 19.sp, color = strong)
                    if (i.balance > 0 && i.paid > 0) Text(say("{0} left", taka(i.balance)), fontSize = 13.sp, color = c.onSurfaceVariant)
                }
            }
            below()
        }
    }
}
