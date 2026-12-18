package bd.edu.ittc.my.ui

import android.graphics.BitmapFactory
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.Photo
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.Statement
import bd.edu.ittc.my.api.StatementLine
import bd.edu.ittc.my.receipt.cardFileName
import bd.edu.ittc.my.receipt.idCardBitmap
import bd.edu.ittc.my.receipt.pngBytes
import bd.edu.ittc.my.receipt.statementFileName
import bd.edu.ittc.my.receipt.statementNote
import bd.edu.ittc.my.receipt.statementPdf
import bd.edu.ittc.my.receipt.statementTitle
import bd.edu.ittc.my.receipt.today
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka

// The student's own pages: the profile, the digital ID card and the account statement. All read
// only: the office keeps the details, the card and the accounts.

/** The student's photo in a rounded square, or their initials. */
@Composable
fun Avatar(name: String, photo: Photo?, size: Int, light: Boolean = true) {
    val image = remember(photo) {
        photo?.let { runCatching { BitmapFactory.decodeByteArray(it.bytes, 0, it.bytes.size)?.asImageBitmap() }.getOrNull() }
    }
    val shape = RoundedCornerShape((size / 3).dp)
    val c = MaterialTheme.colorScheme
    Box(
        Modifier
            .size(size.dp)
            .clip(shape)
            .background(if (light) Color.White.copy(alpha = 0.2f) else c.primary.copy(alpha = 0.13f))
            .border(1.dp, if (light) Color.White.copy(alpha = 0.3f) else c.outlineVariant, shape),
        contentAlignment = Alignment.Center,
    ) {
        if (image != null) {
            Image(image, contentDescription = "Photo", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        } else {
            Text(initials(name), color = if (light) Color.White else c.primary, fontWeight = FontWeight.ExtraBold, fontSize = (size * 0.36).sp)
        }
    }
}

/** The frame of each page: the bar, pull to refresh, the first load and its error. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AccountPage(
    title: String,
    s: Screen.Home,
    vm: AppViewModel,
    ready: Boolean,
    snack: SnackbarHostState? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    BackHandler { vm.showPage(Page.Dashboard) }
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            PageBar(title, onBack = { vm.showPage(Page.Dashboard) })
            PullToRefreshBox(isRefreshing = s.pageLoading && ready, onRefresh = vm::loadPage, modifier = Modifier.fillMaxSize()) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).navigationBarsPadding(),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    when {
                        !ready && s.pageLoading -> Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                        !ready -> {
                            ErrorText(s.pageError ?: "Could not load this page.")
                            QuietButton("Try again", vm::loadPage)
                        }
                        else -> {
                            if (s.pageError != null) ErrorText(s.pageError)
                            content()
                            Spacer(Modifier.height(24.dp))
                        }
                    }
                }
            }
        }
        if (snack != null) SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(12.dp))
    }
}

// The profile.

@Composable
fun ProfilePage(s: Screen.Home, vm: AppViewModel) {
    val p = s.profile
    AccountPage("Profile", s, vm, ready = p != null) {
        if (p == null) return@AccountPage
        val c = MaterialTheme.colorScheme
        Column(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Avatar(p.fullName, s.photo, 92, light = false)
            Text(p.fullName, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, textAlign = TextAlign.Center)
            Text(listOfNotNull(p.studentCode, p.course).joinToString(" · "), fontSize = 13.sp, color = c.onSurfaceVariant, textAlign = TextAlign.Center)
            StatusPill(p.status)
        }
        SectionTitle("Studies")
        Facts(
            listOf(
                "Roll" to p.studentCode,
                "Course" to p.course,
                "Batch" to p.batch,
                "Session" to p.session,
                "Campus" to p.campus,
                "Admitted on" to p.admittedOn?.let { shortDate(it) },
            ),
        )
        SectionTitle("Contact")
        Facts(
            listOf(
                "Phone" to p.phone,
                "Guardian" to p.guardianName,
                "Guardian's phone" to p.guardianPhone,
                "Blood group" to p.bloodGroup,
            ),
        )
        Tip("To change your details, contact the office.")
        SectionTitle("Account")
        Panel(padding = 0) {
            Column {
                if (s.canChangePassword) {
                    ActionRow("Change password", "🔑", vm::changePasswordFromMenu)
                    HorizontalDivider(color = c.outlineVariant)
                }
                ActionRow("Sign out", "⎋", vm::signOut, tint = Bad)
            }
        }
        Text(
            "MY ITTC · version ${BuildConfig.VERSION_NAME}",
            fontSize = 11.sp,
            color = c.onSurfaceVariant.copy(alpha = 0.7f),
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )
    }
}

@Composable
private fun StatusPill(status: String?) {
    when (status) {
        null, "" -> Unit
        "active" -> Pill("Active", Good)
        else -> Pill(status.replace('_', ' ').replaceFirstChar { it.uppercase() }, MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Label and value rows; empty values are left out. */
@Composable
private fun Facts(rows: List<Pair<String, String?>>) {
    val shown = rows.filter { !it.second.isNullOrBlank() }
    if (shown.isEmpty()) return
    val c = MaterialTheme.colorScheme
    Panel(padding = 0) {
        Column {
            shown.forEachIndexed { i, (k, v) ->
                if (i > 0) HorizontalDivider(color = c.outlineVariant)
                Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(k, fontSize = 13.sp, color = c.onSurfaceVariant, modifier = Modifier.weight(1f))
                    Text(v ?: "", fontSize = 13.5.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.weight(1.4f))
                }
            }
        }
    }
}

@Composable
private fun ActionRow(text: String, mark: String, onClick: () -> Unit, tint: Color = Color.Unspecified) {
    val c = MaterialTheme.colorScheme
    val color = if (tint == Color.Unspecified) c.onSurface else tint
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(mark, fontSize = 16.sp, color = color)
        Text(text, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = color, modifier = Modifier.weight(1f))
        Text("›", fontSize = 20.sp, color = c.onSurfaceVariant)
    }
}

// The digital ID card.

@Composable
fun IdCardPage(s: Screen.Home, vm: AppViewModel) {
    val card = s.card
    val p = s.profile
    val snack = remember { SnackbarHostState() }
    val saver = rememberFileSaver(snack)
    val brand = LocalBrand.current
    AccountPage("ID card", s, vm, ready = card != null && p != null, snack = snack) {
        if (card == null || p == null) return@AccountPage
        if (card.status == "none") {
            NoCard()
            return@AccountPage
        }
        BrightScreen()
        val bitmap = remember(card, p, s.photo, brand) { idCardBitmap(card, p, s.photo?.bytes, brand) }
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Image(
                bitmap.asImageBitmap(),
                contentDescription = "ID card of ${p.fullName}, roll ${p.studentCode}",
                modifier = Modifier
                    .widthIn(max = 380.dp)
                    .fillMaxWidth()
                    .aspectRatio(bitmap.width.toFloat() / bitmap.height)
                    .shadow(14.dp, RoundedCornerShape(20.dp)),
            )
        }
        when (card.status) {
            "valid" -> {
                Tip("☀ Screen brightness goes up while the card is open, so the QR scans easily.", mark = "i")
                QuietButton(if (saver.saving != null) "Saving…" else "⤓ Save card to phone", {
                    saver.save(SaveJob("card", cardFileName(p.studentCode), "image/png", "card") { pngBytes(idCardBitmap(card, p, s.photo?.bytes, brand)) })
                }, enabled = saver.saving == null)
            }
            "revoked" -> Tip("This card was cancelled. Please contact the office for a new one.", mark = "!", tint = Bad)
            else -> Tip("This card is not valid while you are not studying. Please contact the office.", mark = "!", tint = Bad)
        }
    }
}

@Composable
private fun NoCard() {
    val c = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth().padding(vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Badge("🪪", c.primary, size = 56)
        Text("No ID card yet", fontWeight = FontWeight.Bold)
        Text(
            "Your card shows here once the office prints it. Please contact the office.",
            color = c.onSurfaceVariant,
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
        )
    }
}

/** Full brightness while on screen, so a scanner reads the QR; back to normal after. */
@Composable
private fun BrightScreen() {
    val activity = LocalActivity.current ?: return
    DisposableEffect(activity) {
        val window = activity.window
        val before = window.attributes.screenBrightness
        window.attributes = window.attributes.apply { screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL }
        onDispose {
            window.attributes = window.attributes.apply { screenBrightness = before }
        }
    }
}

// The account statement.

@Composable
fun StatementPage(s: Screen.Home, vm: AppViewModel) {
    val st = s.statement
    val p = s.profile
    val snack = remember { SnackbarHostState() }
    val saver = rememberFileSaver(snack)
    val brand = LocalBrand.current
    AccountPage("Statement", s, vm, ready = st != null && p != null, snack = snack) {
        if (st == null || p == null) return@AccountPage
        Totals(st)
        SectionTitle("ALL ENTRIES")
        if (st.lines.isEmpty()) {
            Text(
                "No entries yet.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 20.dp).align(Alignment.CenterHorizontally),
            )
        } else {
            Panel(padding = 0) {
                Column {
                    // Newest first on the screen; the PDF keeps the printed order.
                    st.lines.asReversed().forEachIndexed { i, l ->
                        if (i > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        LineRow(l)
                    }
                }
            }
        }
        GradientButton(
            if (saver.saving != null) "Saving…" else "⤓ Download statement (PDF)",
            { saver.save(SaveJob("statement", statementFileName(p.studentCode), "application/pdf", "statement") { statementPdf(st, p, brand, today()) }) },
            enabled = saver.saving == null,
            busy = saver.saving != null,
        )
    }
}

@Composable
private fun Totals(st: Statement) {
    val t = st.totals ?: return
    Panel {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Total("Total fees", taka(t.charged - t.discounted), MaterialTheme.colorScheme.onSurface)
            Total("Paid", taka(t.paid), Good)
            Total("Balance", taka(t.balance), if (t.balance > 0) Warn else Good)
        }
    }
}

@Composable
private fun Total(label: String, value: String, color: Color) {
    Column {
        Text(label, fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, color = color)
    }
}

@Composable
private fun LineRow(l: StatementLine) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(statementTitle(l), fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
            val note = listOf(shortDate(l.date), statementNote(l)).filter { it.isNotEmpty() }.joinToString(" · ")
            Text(note, fontSize = 11.5.sp, color = c.onSurfaceVariant)
        }
        Column(horizontalAlignment = Alignment.End) {
            if (l.debit > 0) Text(taka(l.debit), fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp)
            if (l.credit > 0) Text("−" + taka(l.credit), fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = Good)
            Text("Bal. ${taka(l.balance)}", fontSize = 11.sp, color = c.onSurfaceVariant)
        }
    }
}
