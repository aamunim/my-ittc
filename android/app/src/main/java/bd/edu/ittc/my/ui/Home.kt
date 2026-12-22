package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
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
            Triple(Page.Dashboard, "🏠", "Home"),
            Triple(Page.Fees, "💳", "Fees"),
            Triple(Page.IdCard, "🪪", "ID card"),
            Triple(Page.Profile, "👤", "Profile"),
        )) {
            NavigationBarItem(
                // The statement is opened from the dashboard: it belongs to Home.
                selected = page == target || (target == Page.Dashboard && page == Page.Statement),
                onClick = { onOpen(target) },
                icon = { Text(mark, fontSize = 18.sp, modifier = Modifier.clearAndSetSemantics {}) },
                label = { Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold) },
                colors = NavigationBarItemDefaults.colors(
                    indicatorColor = c.primaryContainer,
                    selectedTextColor = c.primary,
                    unselectedTextColor = c.onSurfaceVariant,
                ),
            )
        }
    }
}

/** The institute's logo, name and address, with the logo's red under them. */
@Composable
private fun CollegeHeader() {
    val brand = LocalBrand.current
    Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Logo(46)
            Column(Modifier.weight(1f)) {
                Text(brand.name ?: "MY ITTC", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, lineHeight = 19.sp)
                brand.profile.address?.takeIf { it.isNotBlank() }?.let {
                    Text(it, color = Color.White.copy(alpha = 0.8f), fontSize = 11.5.sp, lineHeight = 15.sp, maxLines = 2)
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(3.dp).clip(CircleShape).background(Red))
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
                if (dial != null) LinkButton("📞 Call office", { runCatching { uri.openUri(dial) } })
                if (web != null) LinkButton("🌐 Website", { vm.openLink(web) })
            }
        }
        brand.name?.let { Text("© $it", fontSize = 11.sp, color = c.onSurfaceVariant, textAlign = TextAlign.Center) }
        Text("MY ITTC v${BuildConfig.VERSION_NAME} · Pull down to refresh", fontSize = 11.sp, color = c.onSurfaceVariant.copy(alpha = 0.7f))
    }
}

private fun savedAt(millis: Long): String =
    DateTimeFormatter.ofPattern("d MMM, h:mm a", Locale.US).format(Instant.ofEpochMilli(millis).atZone(ZoneId.of("Asia/Dhaka")))

// The dashboard: the institute, the student, what is due, and a tile for each module.

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Dashboard(s: Screen.Home, vm: AppViewModel) {
    val fees = s.fees
    PullToRefreshBox(isRefreshing = s.loading && fees != null, onRefresh = vm::loadFees, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Box {
                // Down to the middle of the card below, however tall the header is.
                GradientBox(Modifier.matchParentSize().padding(bottom = 40.dp)) {}
                Column(Modifier.statusBarsPadding().padding(horizontal = 16.dp)) {
                    CollegeHeader()
                    Header(s, vm)
                    if (s.stale) {
                        Text(
                            if (s.loading) "Updating… · saved ${savedAt(s.feesAt)}" else "Saved information · ${savedAt(s.feesAt)}",
                            color = Color.White.copy(alpha = 0.85f),
                            fontSize = 11.5.sp,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                    Spacer(Modifier.height(16.dp))
                    IdCard(s)
                }
            }
            Column(
                Modifier.padding(horizontal = 16.dp, vertical = 14.dp).navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (s.notice != null) {
                    LaunchedEffect(s.notice) { delay(4000); vm.noticeShown() }
                    Tip(s.notice, mark = "✓", tint = Good)
                }
                if (fees == null && !s.loading) {
                    ErrorText(s.error)
                    QuietButton("Try again", vm::loadFees)
                } else {
                    if (s.error != null) ErrorText(s.error)
                    if (fees != null) DueAlertPanel(fees) { vm.showPage(Page.Fees) }
                }
                SectionTitle("Modules")
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    FeesTile(fees, s.loading, Modifier.weight(1f)) { vm.showPage(Page.Fees) }
                    SimpleTile("ID card", "🪪", "Show & scan", Modifier.weight(1f)) { vm.showPage(Page.IdCard) }
                }
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    SimpleTile("Statement", "📄", "All entries · PDF", Modifier.weight(1f)) { vm.showPage(Page.Statement) }
                    SoonTile("Academic", "🎓", Modifier.weight(1f))
                }
                Spacer(Modifier.height(8.dp))
                CollegeFooter(vm)
            }
        }
    }
}

@Composable
private fun Header(s: Screen.Home, vm: AppViewModel) {
    var menu by remember { mutableStateOf(false) }
    val hour = LocalTime.now(ZoneId.of("Asia/Dhaka")).hour
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        // The avatar and the name open the profile.
        Row(
            Modifier
                .weight(1f)
                .clip(RoundedCornerShape(15.dp))
                .clickable(role = Role.Button, onClickLabel = "Open profile") { vm.showPage(Page.Profile) },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
        Avatar(s.student.fullName, s.photo, 46)
        Column(Modifier.weight(1f)) {
            Text(greeting(hour), color = Color.White.copy(alpha = 0.8f), fontSize = 12.5.sp)
            Text(s.student.fullName, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, maxLines = 1)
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

@Composable
private fun IdCard(s: Screen.Home) {
    val c = MaterialTheme.colorScheme
    Box(
        Modifier
            .fillMaxWidth()
            .shadow(16.dp, RoundedCornerShape(22.dp), ambientColor = Deep, spotColor = Deep)
            .clip(RoundedCornerShape(22.dp))
            .background(c.surface)
            .padding(16.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Fact("ROLL", s.student.studentCode, Modifier.weight(1f))
                if (s.student.batch != null) Fact("BATCH", s.student.batch, Modifier.weight(1f))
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

/**
 * The most pressing thing about the fees: overdue, due now, the next installment and how many days
 * are left, or all paid; with the late fee that would follow, as the server's rules say.
 */
@Composable
private fun DueAlertPanel(fees: Fees, onOpen: () -> Unit) {
    val a = dueAlert(fees) ?: return
    val tint = when (a.tone) {
        Tone.Bad -> Bad
        Tone.Warn -> Warn
        Tone.Info -> MaterialTheme.colorScheme.primary
        Tone.Good -> Good
    }
    Panel(onClick = onOpen, padding = 12) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Badge(a.mark, tint, size = 38)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(a.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                Text(a.sub, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (a.lateFee != null) {
                    Spacer(Modifier.height(2.dp))
                    Pill("⚠ ${a.lateFee}", if (a.tone == Tone.Bad) Bad else Warn)
                }
            }
            Text("›", fontSize = 22.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Tile(modifier: Modifier, onClick: (() -> Unit)?, content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        modifier
            .clip(RoundedCornerShape(22.dp))
            .background(c.surface)
            .border(1.dp, c.outlineVariant, RoundedCornerShape(22.dp))
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(16.dp),
    ) { Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { content() } }
}

@Composable
private fun FeesTile(fees: Fees?, loading: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Tile(modifier.fillMaxHeight().heightIn(min = 176.dp), onClick) {
        Badge("৳", c.primary, size = 42)
        Spacer(Modifier.height(2.dp))
        Text("Fees", fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        when {
            fees == null && loading -> CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
            fees == null -> Text("Tap to open", fontSize = 12.sp, color = c.onSurfaceVariant)
            else -> {
                Text("Due now", fontSize = 12.sp, color = c.onSurfaceVariant)
                Text(taka(fees.totals.payable), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp)
                val overdue = fees.installments.count { it.status == "overdue" }
                if (overdue > 0) Pill("$overdue overdue", Bad) else if (fees.totals.balance <= 0) Pill("All paid", Good)
            }
        }
    }
}

@Composable
private fun SimpleTile(name: String, mark: String, note: String, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Tile(modifier.fillMaxHeight().heightIn(min = 150.dp), onClick) {
        Badge(mark, c.primary, size = 42)
        Spacer(Modifier.height(2.dp))
        Text(name, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        Text(note, fontSize = 12.sp, color = c.onSurfaceVariant)
    }
}

@Composable
private fun SoonTile(name: String, mark: String, modifier: Modifier) {
    Tile(modifier.fillMaxHeight().heightIn(min = 150.dp).alpha(0.55f), null) {
        Badge(mark, MaterialTheme.colorScheme.onSurfaceVariant, size = 42)
        Spacer(Modifier.height(2.dp))
        Text(name, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        Text("Coming soon", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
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
