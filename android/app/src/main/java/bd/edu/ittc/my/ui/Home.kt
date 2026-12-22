package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.Tone
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Helpline
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.brand.dialLink
import bd.edu.ittc.my.brand.webLink
import bd.edu.ittc.my.dueAlert
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.delay

@Composable
fun HomeScreen(s: Screen.Home, vm: AppViewModel) {
    Column(Modifier.fillMaxSize()) {
        // The bar below takes the navigation bar's space, so the pages above do not.
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) {
            when (s.page) {
                Page.Dashboard -> Dashboard(s, vm)
                Page.Fees -> FeesPage(s, vm)
                Page.Profile -> ProfilePage(s, vm)
                Page.IdCard -> IdCardPage(s, vm)
                Page.Statement -> StatementPage(s, vm)
            }
        }
        Footer(s.page, vm::showPage)
    }
}

/** The menu at the bottom of every page. */
@Composable
private fun Footer(page: Page, onOpen: (Page) -> Unit) {
    val c = MaterialTheme.colorScheme
    NavigationBar(containerColor = c.surface) {
        for ((target, mark, label) in listOf(
            Triple(Page.Dashboard, AppIcons.Home, "Home"),
            Triple(Page.Fees, AppIcons.Card, "Fees"),
            Triple(Page.IdCard, AppIcons.IdCard, "ID card"),
            Triple(Page.Profile, AppIcons.Person, "Profile"),
        )) {
            NavigationBarItem(
                // The statement is opened from the dashboard: it belongs to Home.
                selected = page == target || (target == Page.Dashboard && page == Page.Statement),
                onClick = { onOpen(target) },
                icon = { Icon(mark, contentDescription = null, Modifier.size(22.dp)) },
                label = { Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold) },
                colors = NavigationBarItemDefaults.colors(
                    indicatorColor = c.primaryContainer,
                    selectedIconColor = c.primary,
                    selectedTextColor = c.primary,
                    unselectedIconColor = c.onSurfaceVariant,
                    unselectedTextColor = c.onSurfaceVariant,
                ),
            )
        }
    }
}

/** The institute's logo, name and address. */
@Composable
private fun CollegeHeader() {
    val brand = LocalBrand.current
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Logo(42)
        Column(Modifier.weight(1f)) {
            Text(brand.name ?: "MY ITTC", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, lineHeight = 19.sp)
            brand.profile.address?.takeIf { it.isNotBlank() }?.let {
                Text(it, color = Color.White.copy(alpha = 0.8f), fontSize = 11.5.sp, lineHeight = 15.sp, maxLines = 2)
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
                if (dial != null) LinkButton("Call office", { runCatching { uri.openUri(dial) } })
                if (web != null) LinkButton("Website", { vm.openLink(web) })
            }
        }
        brand.name?.let { Text("© $it", fontSize = 11.sp, color = c.onSurfaceVariant, textAlign = TextAlign.Center) }
        Text("MY ITTC v${BuildConfig.VERSION_NAME} · Pull down to refresh", fontSize = 11.sp, color = c.onSurfaceVariant.copy(alpha = 0.7f))
    }
}

private fun savedAt(millis: Long): String =
    DateTimeFormatter.ofPattern("d MMM, h:mm a", Locale.US).format(Instant.ofEpochMilli(millis).atZone(ZoneId.of("Asia/Dhaka")))

// The dashboard: the institute, the student and what is due on blue; then the modules and the next
// installments, with the office's numbers behind a floating button.

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Dashboard(s: Screen.Home, vm: AppViewModel) {
    val fees = s.fees
    var helpline by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::loadFees, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                Box {
                    // Down to the middle of the modules' card, however tall the header is.
                    GradientBox(Modifier.matchParentSize().padding(bottom = 44.dp).clip(RoundedCornerShape(bottomStart = 30.dp, bottomEnd = 30.dp))) {}
                    Column(Modifier.statusBarsPadding().padding(horizontal = 16.dp)) {
                        CollegeHeader()
                        Header(s, vm)
                        DueNow(s, vm)
                        Spacer(Modifier.height(16.dp))
                        Actions(vm)
                    }
                }
                Column(
                    Modifier.padding(horizontal = 16.dp, vertical = 14.dp).navigationBarsPadding(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (s.notice != null) {
                        LaunchedEffect(s.notice) { delay(4000); vm.noticeShown() }
                        Tip(s.notice, mark = "✓", tint = Good)
                    }
                    if (fees == null && !s.loading) {
                        ErrorText(s.error)
                        QuietButton("Try again", vm::loadFees)
                    } else if (s.error != null) {
                        ErrorText(s.error)
                    }
                    Facts(s)
                    if (fees != null) Upcoming(fees) { vm.showPage(Page.Fees) }
                    Spacer(Modifier.height(8.dp))
                    CollegeFooter(vm)
                    // Room for the floating button, so it covers nothing at the end.
                    if (s.helplines.isNotEmpty()) Spacer(Modifier.height(64.dp))
                }
            }
        }
        if (s.helplines.isNotEmpty()) {
            ExtendedFloatingActionButton(
                onClick = { helpline = true },
                icon = { Icon(AppIcons.Phone, contentDescription = null, Modifier.size(20.dp)) },
                text = { Text("Helpline", fontWeight = FontWeight.Bold) },
                containerColor = Red,
                contentColor = Color.White,
                modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
            )
        }
    }
    if (helpline) HelplineSheet(s.helplines) { helpline = false }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HelplineSheet(numbers: List<Helpline>, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    ModalBottomSheet(onDismissRequest = onClose, containerColor = c.surface) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Helpline", fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, color = c.onSurface)
            numbers.forEach { n ->
                // A tablet may have no dialer.
                Panel(onClick = { runCatching { uri.openUri("tel:${n.phone}") } }, padding = 12) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(n.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.onSurface)
                            if (!n.name.isNullOrBlank()) Text(n.name, fontSize = 12.5.sp, color = c.onSurfaceVariant)
                            Text(n.phone, fontSize = 12.5.sp, color = c.onSurfaceVariant)
                        }
                        Box(Modifier.size(40.dp).clip(CircleShape).background(c.primary), contentAlignment = Alignment.Center) {
                            Icon(AppIcons.Phone, contentDescription = "Call", Modifier.size(20.dp), tint = c.onPrimary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Header(s: Screen.Home, vm: AppViewModel) {
    var menu by remember { mutableStateOf(false) }
    val hour = LocalTime.now(ZoneId.of("Asia/Dhaka")).hour
    Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        // The avatar and the name open the profile.
        Row(
            Modifier
                .weight(1f)
                .clip(RoundedCornerShape(15.dp))
                .clickable(role = Role.Button, onClickLabel = "Open profile") { vm.showPage(Page.Profile) },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Avatar(s.student.fullName, s.photo, 44)
            Column(Modifier.weight(1f)) {
                Text(greeting(hour), color = Color.White.copy(alpha = 0.8f), fontSize = 12.sp)
                Text(s.student.fullName, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1)
            }
        }
        Box {
            Box(
                Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(Color.White.copy(alpha = 0.15f))
                    .clickable(role = Role.Button) { menu = true }
                    .semantics { contentDescription = "Menu" },
                contentAlignment = Alignment.Center,
            ) { Text("⋮", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp) }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text("Profile") }, onClick = { menu = false; vm.showPage(Page.Profile) })
                if (s.canChangePassword) DropdownMenuItem(text = { Text("Change password") }, onClick = { menu = false; vm.changePasswordFromMenu() })
                DropdownMenuItem(text = { Text("Sign out") }, onClick = { menu = false; vm.signOut() })
            }
        }
    }
}

/**
 * The amount due now in large figures, the most pressing thing about the fees (with the late fee
 * that would follow, as the server's rules say) and the way to pay.
 */
@Composable
private fun DueNow(s: Screen.Home, vm: AppViewModel) {
    val fees = s.fees
    val soft = Color.White.copy(alpha = 0.85f)
    Column(Modifier.fillMaxWidth().padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (s.stale) {
            Text(
                if (s.loading) "Updating… · saved ${savedAt(s.feesAt)}" else "Saved information · ${savedAt(s.feesAt)}",
                color = soft,
                fontSize = 11.5.sp,
            )
        }
        if (fees == null) {
            if (s.loading) CircularProgressIndicator(Modifier.size(28.dp), color = Color.White, strokeWidth = 2.5.dp)
            return@Column
        }
        Text("Due now", color = soft, fontSize = 12.5.sp)
        Text(taka(fees.totals.payable), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 36.sp)
        dueAlert(fees)?.let { a ->
            // "Due now" already says the amount; an overdue or coming installment is named.
            if (a.tone != Tone.Warn) Text(a.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Text(a.sub, color = soft, fontSize = 12.5.sp)
            if (a.lateFee != null) {
                Text(
                    "⚠ ${a.lateFee}",
                    color = Color.White,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(top = 2.dp).clip(RoundedCornerShape(10.dp)).background(if (a.tone == Tone.Bad) Bad else Warn).padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
        }
        // Never pay against the kept copy.
        val canPay = fees.totals.payable > 0 && fees.online.enabled && !s.stale
        Box(
            Modifier
                .padding(top = 8.dp)
                .fillMaxWidth()
                .height(48.dp)
                .clip(Round)
                .background(Color.White)
                .clickable(role = Role.Button) { if (canPay) vm.openPay() else vm.showPage(Page.Fees) },
            contentAlignment = Alignment.Center,
        ) { Text(if (canPay) "Pay now →" else "View installments", color = Deep, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp) }
    }
}

@Composable
private fun Actions(vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(14.dp, RoundedCornerShape(20.dp), ambientColor = Deep, spotColor = Deep)
            .clip(RoundedCornerShape(20.dp))
            .background(c.surface)
            .padding(horizontal = 6.dp, vertical = 10.dp),
    ) {
        Action(AppIcons.Card, "Fees", Modifier.weight(1f)) { vm.showPage(Page.Fees) }
        Action(AppIcons.Receipt, "Receipts", Modifier.weight(1f), vm::openReceipts)
        Action(AppIcons.Document, "Statement", Modifier.weight(1f)) { vm.showPage(Page.Statement) }
        Action(AppIcons.IdCard, "ID card", Modifier.weight(1f)) { vm.showPage(Page.IdCard) }
    }
}

@Composable
private fun Action(icon: ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        modifier.clip(RoundedCornerShape(14.dp)).clickable(role = Role.Button, onClick = onClick).padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(46.dp).clip(RoundedCornerShape(15.dp)).background(c.primaryContainer), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
        }
        Text(label, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = c.onSurface, maxLines = 1)
    }
}

/** Roll, batch, course, and how much of the fee is paid. */
@Composable
private fun Facts(s: Screen.Home) {
    val totals = s.fees?.totals
    val total = totals?.let { it.charged - it.discounted } ?: 0.0
    Panel {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Fact("ROLL", s.student.studentCode, Modifier.weight(1f))
                if (s.student.batch != null) Fact("BATCH", s.student.batch, Modifier.weight(1f))
                if (totals != null && total > 0) Fact("PAID", "${(totals.paid / total * 100).toInt().coerceIn(0, 100)}%", Modifier.weight(0.6f))
                StudentStatus(s.student.status)
            }
            if (s.student.course != null) Fact("COURSE", s.student.course)
        }
    }
}

@Composable
private fun Fact(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant, letterSpacing = 0.6.sp)
        Text(value, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun StudentStatus(status: String?) {
    when (status) {
        null, "" -> Unit
        "active" -> Pill("Active", Good)
        else -> Pill(status.replace('_', ' ').replaceFirstChar { it.uppercase() }, MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** The installments that matter now: the ones still owing, the earliest first, then the paid ones. */
@Composable
private fun Upcoming(fees: Fees, onAll: () -> Unit) {
    if (fees.installments.isEmpty()) return
    val owing = fees.installments.filter { it.balance > 0 }.sortedWith(compareBy(nullsLast<String>()) { it.dueOn })
    val paid = fees.installments.filter { it.balance <= 0 }.asReversed()
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("Installments", fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
        LinkButton("See all", onAll)
    }
    (owing + paid).take(3).forEach { InstallmentRow(fees.installments.indexOf(it), it) }
}

// The fees: what is due, how much is paid, and every installment.

private enum class Filter(val label: String) { All("All"), Due("Due"), Paid("Paid") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeesPage(s: Screen.Home, vm: AppViewModel) {
    BackHandler { vm.showPage(Page.Dashboard) }
    var filter by rememberSaveable { mutableStateOf(Filter.All) }
    val fees = s.fees
    Column(Modifier.fillMaxSize()) {
        PageBar("Fees", onBack = { vm.showPage(Page.Dashboard) }) {
            LinkButton("Receipts", vm::openReceipts)
        }
        PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::loadFees, modifier = Modifier.fillMaxSize()) {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when {
                    fees == null && s.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    fees == null -> {
                        ErrorText(s.error)
                        QuietButton("Try again", vm::loadFees)
                    }
                    else -> {
                        if (s.error != null) ErrorText(s.error)
                        Balance(fees, s.stale, vm::openPay)
                        Spacer(Modifier.height(2.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (f in Filter.entries) Chip(f.label, f == filter) { filter = f }
                        }
                        val shown = fees.installments.filter {
                            when (filter) {
                                Filter.All -> true
                                Filter.Due -> it.balance > 0
                                Filter.Paid -> it.status == "paid"
                            }
                        }
                        if (shown.isEmpty()) {
                            Text(
                                if (fees.installments.isEmpty()) "No installments yet." else "Nothing here.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(vertical = 20.dp).align(Alignment.CenterHorizontally),
                            )
                        }
                        shown.forEach { InstallmentRow(fees.installments.indexOf(it), it) }
                        Spacer(Modifier.height(20.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun Chip(label: String, on: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Text(
        label,
        fontSize = 12.5.sp,
        fontWeight = FontWeight.Bold,
        color = if (on) c.background else c.onSurfaceVariant,
        modifier = Modifier
            .clip(CircleShape)
            .background(if (on) c.onBackground else c.surface)
            .border(1.dp, if (on) c.onBackground else c.outline, CircleShape)
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 7.dp),
    )
}

/** The gradient card: due now, a bar of what is paid, and the three totals. */
@Composable
private fun Balance(fees: Fees, stale: Boolean, onPay: () -> Unit) {
    val t = fees.totals
    val total = t.charged - t.discounted
    val part = if (total > 0) (t.paid / total).toFloat().coerceIn(0f, 1f) else 0f
    GradientBox(
        Modifier
            .fillMaxWidth()
            .shadow(18.dp, RoundedCornerShape(24.dp), ambientColor = Blue, spotColor = Blue)
            .clip(RoundedCornerShape(24.dp)),
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Due now", color = Color.White.copy(alpha = 0.85f), fontSize = 12.5.sp)
            Text(taka(t.payable), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 32.sp)
            Box(Modifier.fillMaxWidth().padding(top = 4.dp).height(8.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.22f))) {
                Box(Modifier.fillMaxWidth(part).height(8.dp).clip(CircleShape).background(Color.White))
            }
            Text("${(part * 100).toInt()}% paid", color = Color.White.copy(alpha = 0.85f), fontSize = 11.5.sp)
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                WhiteFact("Total fee", taka(total))
                WhiteFact("Paid", taka(t.paid))
                WhiteFact("Balance", taka(t.balance))
            }
            if (t.payable > 0 && stale) {
                Text("Paying opens once the latest amount is in. Pull down to refresh.", color = Color.White, fontSize = 12.5.sp)
            }
            if (t.payable > 0 && !stale && fees.online.enabled) {
                Box(
                    Modifier
                        .padding(top = 10.dp)
                        .fillMaxWidth()
                        .height(48.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color.White)
                        .clickable(role = Role.Button, onClick = onPay),
                    contentAlignment = Alignment.Center,
                ) { Text("Pay now →", color = Blue, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp) }
            }
            if (t.payable > 0 && !stale && !fees.online.enabled) {
                Text(
                    "Online payment is off right now. Please pay at the office.",
                    color = Color.White,
                    fontSize = 12.5.sp,
                    modifier = Modifier
                        .padding(top = 8.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.White.copy(alpha = 0.15f))
                        .padding(10.dp),
                )
            }
        }
    }
}

@Composable
private fun WhiteFact(label: String, value: String) {
    Column {
        Text(label, color = Color.White.copy(alpha = 0.8f), fontSize = 11.sp)
        Text(value, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
    }
}

private fun statusOf(i: Installment): Pair<String, Color?> = when (i.status) {
    "paid" -> "Paid" to Good
    "overdue" -> "Overdue" to Bad
    "partly_paid" -> "Part paid" to Warn
    else -> "Due" to null
}

@Composable
private fun InstallmentRow(index: Int, i: Installment) {
    val c = MaterialTheme.colorScheme
    val (label, color) = statusOf(i)
    val tint = color ?: c.onSurfaceVariant
    Panel(padding = 12) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Badge(if (i.status == "paid") "✓" else "${index + 1}", tint, size = 38)
            Column(Modifier.weight(1f)) {
                Text(i.label, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                if (!i.dueOn.isNullOrBlank()) Text("Due ${shortDate(i.dueOn)}", fontSize = 12.sp, color = c.onSurfaceVariant)
                if (i.discounted > 0) Text("Discount ${taka(i.discounted)}", fontSize = 11.5.sp, color = Good)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(taka(i.charged - i.discounted), fontWeight = FontWeight.ExtraBold, fontSize = 14.5.sp)
                Pill(label, tint)
                if (i.balance > 0 && i.paid > 0) Text("Left ${taka(i.balance)}", fontSize = 11.5.sp, color = c.onSurfaceVariant)
            }
        }
    }
}
