package bd.edu.ittc.my.ui

import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Phase
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.Payment
import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.gatewayCharge
import bd.edu.ittc.my.payOptions
import bd.edu.ittc.my.receipt.methodName
import bd.edu.ittc.my.receipt.receiptFor
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.time.OffsetDateTime
import java.time.ZoneId
import kotlinx.coroutines.launch

// Paying online: choose, see the total, pay in the browser, see the result. And the receipts.

@Composable
fun PayScreen(s: Screen.Pay, vm: AppViewModel) {
    BackHandler(enabled = !s.busy, onBack = vm::closePay)
    val c = MaterialTheme.colorScheme
    if (s.fees.hideFees) {
        PrivateScreen()
        val cover = rememberCover(open = s.open)
        if (!cover.shown) return CoveredPage(say("Pay online"), vm::closePay, cover, vm, s.home)
    }
    val options = payOptions(s.fees, s.exam)
    val amount = vm.chosenAmount(s)
    val percent = s.fees.online.chargePercent
    val charge = amount?.let { gatewayCharge(it, percent) } ?: 0.0
    Column(Modifier.fillMaxSize().imePadding()) {
        PageBar(say("Pay online"), onBack = if (s.busy) null else vm::closePay)
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = Edge),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (s.fees.online.testMode) Tip(say("Test mode: no real money is taken."), mark = "⚠", tint = Warn)
            SectionTitle(say("What would you like to pay?"))
            options.forEachIndexed { i, o ->
                val on = i == s.choice
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(Round)
                        .background(if (on) c.primaryContainer else c.surfaceVariant)
                        .border(2.dp, if (on) c.primary else Color.Transparent, Round)
                        .clickable(enabled = !s.busy, role = Role.RadioButton) { vm.onPayChoice(i) }
                        .semantics { selected = on }
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        Modifier.size(20.dp).clip(CircleShape).border(if (on) 6.dp else 2.dp, if (on) c.primary else c.outline, CircleShape),
                    )
                    Column(Modifier.weight(1f)) {
                        Text(o.title, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(o.note, fontSize = 12.sp, color = if (o.note == say("Overdue")) c.error else c.onSurfaceVariant)
                    }
                    if (o.amount != null) Text(taka(o.amount), fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                }
                if (on && o.other) {
                    Field(
                        value = s.other,
                        onChange = vm::onOtherAmount,
                        label = say("Amount (Tk)"),
                        placeholder = "e.g. 1000",
                        enabled = !s.busy,
                        keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
                    )
                }
            }
            Panel(padding = 14) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Line(say("Amount"), amount?.let { taka(it) } ?: "–", bold = true)
                    if (percent > 0) Line(say("Gateway charge ({0}%)", digits(trimPercent(percent))), if (amount != null) taka(charge) else "–", muted = true)
                    HorizontalDivider(Modifier.padding(vertical = 4.dp), color = c.outline)
                    Line(say("Total"), amount?.let { taka(it + charge) } ?: "–", bold = true, big = true)
                }
            }
            ErrorText(s.error)
            Spacer(Modifier.height(8.dp))
        }
        Column(
            Modifier
                .fillMaxWidth()
                .background(c.background)
                .navigationBarsPadding()
                .padding(start = Edge, end = Edge, top = 12.dp, bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            MainButton(
                when {
                    s.busy -> say("Opening the payment page…")
                    amount != null -> say("Pay {0}", taka(amount + charge))
                    else -> say("Pay")
                },
                vm::startPay,
                busy = s.busy,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(AppIcons.Lock, contentDescription = null, Modifier.size(15.dp), tint = c.onSurfaceVariant)
                Text(say("A secure payment page opens in your browser."), fontSize = 13.sp, color = c.onSurfaceVariant)
            }
        }
    }
}

private fun trimPercent(p: Double): String = if (p == Math.floor(p)) p.toInt().toString() else p.toString()

@Composable
private fun Line(label: String, value: String, bold: Boolean = false, muted: Boolean = false, big: Boolean = false) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = if (muted) c.onSurfaceVariant else c.onSurface, fontSize = if (big) 19.sp else 15.sp, fontWeight = if (big) FontWeight.ExtraBold else FontWeight.Normal)
        Text(value, color = if (muted) c.onSurfaceVariant else c.onSurface, fontSize = if (big) 19.sp else 15.sp, fontWeight = if (bold) FontWeight.ExtraBold else FontWeight.Normal)
    }
}

@Composable
fun PayResultScreen(s: Screen.PayResult, vm: AppViewModel) {
    BackHandler(onBack = vm::closeResult)
    if (s.home.fees?.hideFees != false) PrivateScreen()
    val c = MaterialTheme.colorScheme
    val p = s.payment
    val snack = remember { SnackbarHostState() }
    val saver = rememberReceiptSaver(snack)
    val scope = rememberCoroutineScope()
    var finding by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 22.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Spacer(Modifier.height(36.dp))
            when (s.phase) {
                Phase.Waiting, Phase.Checking -> {
                    Box(Modifier.size(96.dp).clip(CircleShape).background(c.primaryContainer), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(Modifier.size(48.dp), strokeWidth = 4.dp)
                    }
                    Title(if (s.phase == Phase.Waiting) say("Finish paying in your browser") else say("Checking your payment…"))
                    Sub(
                        if (s.phase == Phase.Waiting) {
                            say("When you are done, come back here: we will check it for you.")
                        } else {
                            say("This takes a few seconds. Please don't pay again.")
                        },
                    )
                    if (s.phase == Phase.Waiting) {
                        Spacer(Modifier.height(10.dp))
                        MainButton(say("I've finished: check now"), vm::checkPayment)
                    }
                }
                Phase.Paid -> {
                    Mark(AppIcons.Check, Blue)
                    Title(say("Payment successful"))
                    Sub(say("Your receipt is ready."))
                    Ticket(p)
                    Spacer(Modifier.height(6.dp))
                    val no = p?.receiptNo
                    if (no != null) {
                        MainButton(
                            if (finding || saver.saving != null) say("Saving the receipt…") else say("Download receipt"),
                            {
                                if (!finding) {
                                    finding = true
                                    scope.launch {
                                        val r = vm.receiptOf(s.home.student.id, no)
                                        finding = false
                                        if (r != null) saver.save(r, s.home.student) else snack.showSnackbar(say("The receipt is not ready yet. Try again from Receipts."))
                                    }
                                }
                            },
                            busy = finding || saver.saving != null,
                            icon = AppIcons.Download,
                        )
                        QuietButton(say("View receipts"), vm::openReceipts)
                    } else {
                        MainButton(say("View receipts"), vm::openReceipts)
                    }
                    QuietButton(say("Back to dashboard"), vm::closeResult, soft = true)
                }
                Phase.Failed -> {
                    Mark(AppIcons.Cross, Bad)
                    Title(if (p?.status == "cancelled") say("Payment cancelled") else say("Payment failed"))
                    Sub(say("No money was taken. You can try again."))
                    Spacer(Modifier.height(6.dp))
                    MainButton(say("Try again"), vm::payAgain)
                    QuietButton(say("Back to dashboard"), vm::closeResult, soft = true)
                }
                Phase.Pending -> {
                    Mark(AppIcons.Clock, Warn)
                    Title(say("Still waiting for confirmation"))
                    Sub(say("If money was taken, it may take a few minutes to show. Check your receipts later. Please don't pay again for now."))
                    if (s.error != null) ErrorText(s.error)
                    Spacer(Modifier.height(6.dp))
                    MainButton(say("Check again"), vm::checkPayment)
                    QuietButton(say("Back to dashboard"), vm::closeResult, soft = true)
                }
            }
        }
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(12.dp))
    }
}

@Composable
private fun Title(text: String) = Text(text, fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, lineHeight = 34.sp, letterSpacing = (-0.6).sp, textAlign = TextAlign.Center)

@Composable
private fun Sub(text: String) = Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, fontSize = 14.sp)

/** A large square of colour with a mark: how the payment went. */
@Composable
private fun Mark(icon: ImageVector, tint: Color) {
    Box(Modifier.size(84.dp).clip(Round).background(tint), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, Modifier.size(44.dp), tint = Color.White)
    }
}

@Composable
private fun Ticket(p: Payment?) {
    if (p == null) return
    Panel(padding = 16) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Line(say("Amount paid"), taka(p.amount + p.charge), bold = true)
            if (p.charge > 0) Line(say("Of which gateway charge"), taka(p.charge), muted = true)
            if (p.receiptNo != null) Line(say("Receipt no."), p.receiptNo, bold = true)
            Line(say("Date"), dateTime(p.finishedAt ?: p.createdAt), bold = true)
            Line(say("Transaction"), p.tranId, muted = true)
        }
    }
}

@Composable
fun ReceiptsScreen(s: Screen.ReceiptList, vm: AppViewModel) {
    BackHandler(onBack = vm::closeReceipts)
    if (s.home.fees?.hideFees != false) {
        PrivateScreen()
        val cover = rememberCover()
        if (!cover.shown) return CoveredPage(say("Receipts"), vm::closeReceipts, cover, vm, s.home)
    }
    val c = MaterialTheme.colorScheme
    val snack = remember { SnackbarHostState() }
    val saver = rememberReceiptSaver(snack)
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            PageBar(say("Receipts"), onBack = vm::closeReceipts)
            Pulled(s.loading, vm::loadReceipts, Modifier.fillMaxSize()) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Edge).navigationBarsPadding(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    val list = s.receipts
                    when {
                        list == null && s.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                        list == null -> {
                            ErrorText(s.error)
                            QuietButton(say("Try again"), vm::loadReceipts)
                        }
                        else -> {
                            if (s.error != null) ErrorText(s.error)
                            for (p in s.pending) PendingRow(p)
                            if (list.isEmpty()) {
                                Column(
                                    Modifier.fillMaxWidth().padding(vertical = 40.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Badge("", c.primary, size = 56, icon = AppIcons.Receipt)
                                    Text(say("No receipts yet"), fontWeight = FontWeight.Bold)
                                    Text(say("Receipts for your payments will show here."), color = c.onSurfaceVariant, fontSize = 13.sp)
                                }
                            }
                            var month = ""
                            for (r in list) {
                                val m = monthOf(r.receivedAt)
                                if (m != month) {
                                    month = m
                                    Text(
                                        m,
                                        fontSize = 17.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = c.onBackground,
                                        modifier = Modifier.padding(top = 6.dp),
                                    )
                                }
                                ReceiptRow(r, vm, saving = saver.saving == r.id) { saver.save(r, s.home.student) }
                            }
                            Spacer(Modifier.height(80.dp))
                        }
                    }
                }
            }
        }
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(12.dp))
    }
}

private val MONTH_NAMES = listOf(
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)

private fun monthOf(iso: String?): String = runCatching {
    val t = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.of("Asia/Dhaka"))
    "${say(MONTH_NAMES[t.monthValue - 1])} ${digits("${t.year}")}"
}.getOrDefault("")

@Composable
private fun SmallAction(text: String, color: Color, background: Color, enabled: Boolean = true, onClick: () -> Unit) {
    Text(
        text,
        fontSize = 12.sp,
        fontWeight = FontWeight.Bold,
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(5.dp))
            .background(background)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 7.dp),
    )
}

@Composable
private fun PendingRow(p: Payment) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(Round)
            .background(Warn.copy(alpha = 0.09f))
            .border(1.dp, Warn.copy(alpha = 0.3f), Round)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Badge("", Warn, icon = AppIcons.Clock)
        Column(Modifier.weight(1f)) {
            Text(say("Online payment being checked"), fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
            Text("${taka(p.amount + p.charge)} · ${dateTime(p.createdAt)}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ReceiptRow(r: Receipt, vm: AppViewModel, saving: Boolean, onDownload: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val refund = r.kind == "refund"
    val strike = if (r.cancelled) TextDecoration.LineThrough else null
    Panel(padding = 12) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Badge("", if (r.cancelled) c.onSurfaceVariant else if (refund) Warn else c.primary, icon = if (refund) AppIcons.Back else AppIcons.Receipt)
                Column(Modifier.weight(1f)) {
                    Text(r.receiptNo, fontWeight = FontWeight.Bold, fontSize = 14.sp, textDecoration = strike)
                    val what = receiptFor(r)
                    Text(
                        when {
                            r.cancelled -> say("Cancelled by the office")
                            what.isNotEmpty() -> what.joinToString(", ")
                            else -> if (refund) say("Refund") else say("Payment")
                        },
                        fontSize = 12.sp,
                        color = c.onSurfaceVariant,
                        maxLines = 2,
                    )
                }
                Text(
                    (if (refund) "-" else "") + taka(r.amount),
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 16.sp,
                    textDecoration = strike,
                    color = if (r.cancelled) c.onSurfaceVariant else c.onSurface,
                )
            }
            if (!r.cancelled) {
                HorizontalDivider(color = c.outlineVariant)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        listOf(shortDate(r.receivedAt), say(methodName(r.method))).filter { it.isNotEmpty() }.joinToString(" · ") +
                            if (refund) " · ${say("Refund")}" else "",
                        fontSize = 13.sp,
                        color = c.onSurfaceVariant,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (r.verifyUrl != null) {
                            SmallAction(say("Verify"), c.primary, c.primaryContainer) { vm.openLink(r.verifyUrl) }
                        }
                        SmallAction(if (saving) say("Saving…") else say("Download"), Color.White, Blue, enabled = !saving, onClick = onDownload)
                    }
                }
            }
        }
    }
}
