package bd.edu.ittc.my.ui

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.Photo
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.ExamCard
import bd.edu.ittc.my.payOptions
import bd.edu.ittc.my.receipt.admitFileName
import bd.edu.ittc.my.receipt.admitPdf
import bd.edu.ittc.my.receipt.cardNumber
import bd.edu.ittc.my.receipt.qrBitmap
import bd.edu.ittc.my.standing
import bd.edu.ittc.my.steps
import bd.edu.ittc.my.toPay
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.io.File
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// An exam: what is left for the admit card, and the card itself.

/** On the dashboard, one for each exam: how many of the steps to the card are done. */
@Composable
internal fun ExamTiles(s: Screen.Home, onOpen: (String) -> Unit) {
    s.exams.forEach { e ->
        val (done, all) = steps(e)
        val open = e.state == "open"
        Spacer(Modifier.height(16.dp))
        Column(
            Modifier.fillMaxWidth().clip(Soft).background(Blue).clickable(role = Role.Button) { onOpen(e.id) }.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(listOf(say("Exam"), say("Starts {0}", shortDate(e.startsOn))).joinToString(" · "), color = Color.White, fontSize = 13.sp)
                    Text(e.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 23.sp)
                }
                Icon(if (open) AppIcons.IdCard else AppIcons.Next, contentDescription = null, Modifier.size(24.dp), tint = Color.White)
            }
            if (e.maySit) {
                Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    repeat(all) { Box(Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(3.dp)).background(if (it < done) Color.White else Color.White.copy(alpha = 0.3f))) }
                }
            }
            Text(standing(e, s.fees?.hideFees != false), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 18.sp)
        }
    }
}

private enum class Step { Done, Missing, Later }

@Composable
fun ExamPage(s: Screen.Home, vm: AppViewModel) {
    val e = s.exams.firstOrNull { it.id == s.examId }
    AccountPage(say("Exam"), s, vm, ready = true) {
        if (e == null) {
            Tip(say("This exam is over."), mark = "i")
            return@AccountPage
        }
        val c = MaterialTheme.colorScheme
        if (s.error != null) ErrorText(s.error)
        val count = if (e.subjects.size == 1) say("1 subject") else say("{0} subjects", e.subjects.size)
        Column {
            Text(e.name, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, lineHeight = 29.sp, color = c.onBackground, modifier = Modifier.semantics { heading() })
            Text(listOf(say("Starts {0}", shortDate(e.startsOn)), count).joinToString(" · "), fontSize = 15.sp, color = c.onSurfaceVariant)
        }
        val hide = s.fees?.hideFees != false
        Steps(e, hide, s.fees?.today ?: LocalDate.now(ZoneId.of("Asia/Dhaka")).toString())
        if (e.allowed && e.maySit && e.feeLeft + e.duesLeft > 0) Tip(say("The college has given you special permission. What is left must still be paid."), mark = "i")
        val need = toPay(e)
        val online = s.fees?.let { it.online.enabled && !s.stale && payOptions(it).isNotEmpty() } == true
        if (e.state == "open") MainButton(say("See my admit card"), { vm.showPage(Page.ExamCard) })
        if (need > 0 && online) MainButton(if (hide) say("Pay now") else say("Pay {0}", taka(need)), { vm.openPay(e) })
        if (e.routineUrl != null) OpenRow(AppIcons.Calendar, say("Exam routine"), say("From the notice")) { vm.openLink(e.routineUrl) }
        when {
            need > 0 -> Hint(if (online) say("You can also pay at the college counter. The card opens by itself right after.") else say("Please pay at the college counter. The card opens by itself right after."))
            e.state == "open" -> Hint(say("Bring the printed card on every exam day."))
        }
        if (e.subjects.isNotEmpty()) {
            SectionTitle(say("Subjects"))
            Panel(padding = 0) {
                Column {
                    e.subjects.forEachIndexed { i, name ->
                        if (i > 0) HorizontalDivider(color = c.outlineVariant)
                        Text(name, fontSize = 15.sp, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun Hint(text: String) = Text(text, fontSize = 14.sp, lineHeight = 19.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun OpenRow(icon: ImageVector, title: String, sub: String, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(Round).background(c.surfaceVariant).clickable(role = Role.Button, onClick = onOpen).heightIn(min = 60.dp).padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = c.onSurface)
            Text(sub, fontSize = 13.sp, color = c.onSurfaceVariant)
        }
        Icon(AppIcons.Next, contentDescription = null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
    }
}

/** What the card needs, one under the other: done, missing, or still to come. */
@Composable
private fun Steps(e: Exam, hide: Boolean, today: String) {
    val came = e.attendance?.let { say("Attendance {0}%", digits("${it.roundToInt()}")) }
    if (!e.maySit) {
        StepRow(Step.Missing, say("You may not sit in this exam"), listOfNotNull(came, say("Please talk to the office.")).joinToString(" · "), last = true)
        return
    }
    // With special permission nothing stands in the way.
    fun of(ok: Boolean) = if (ok) Step.Done else if (e.allowed) Step.Later else Step.Missing
    val rows = buildList {
        add(Triple(Step.Done, say("You may sit"), came ?: say("The college allowed it")))
        if (e.fee > 0) {
            val paid = e.feeLeft <= 0
            add(Triple(if (e.needFee) of(paid) else if (paid) Step.Done else Step.Later, say("Exam fee"), if (hide) (if (paid) say("Paid") else if (e.feeDueOn == null) say("Not paid yet") else say("Pay by {0}", shortDate(e.feeDueOn))) else if (paid) say("{0} paid", taka(e.fee)) else if (e.feeDueOn == null) taka(e.feeLeft) else say("{0}, pay by {1}", taka(e.feeLeft), shortDate(e.feeDueOn))))
        }
        if (e.needDues) {
            val since = e.duesSince
            add(
                Triple(
                    of(e.duesLeft <= 0), say("Older dues"),
                    when {
                        e.duesLeft <= 0 -> say("Nothing due")
                        hide && since == null -> say("Not paid yet")
                        hide && since.orEmpty() < today -> say("Overdue since {0}", shortDate(since))
                        hide -> say("Due {0}", shortDate(since))
                        since == null -> taka(e.duesLeft)
                        since < today -> say("{0} due since {1}", taka(e.duesLeft), shortDate(since))
                        else -> say("{0}, due {1}", taka(e.duesLeft), shortDate(since))
                    },
                ),
            )
        }
        if (e.needPhoto) add(Triple(of(e.hasPhoto), say("Your photo"), if (e.hasPhoto) say("The office has it") else say("Give one to the office")))
        val day = shortDate(e.opensOn)
        add(
            Triple(
                if (e.state == "open") Step.Done else Step.Later, say("Admit card"),
                when {
                    e.state == "open" -> say("Open now")
                    e.state == "inactive" -> say("You are not studying now. Please contact the office.")
                    e.state == "waiting" -> say("Opens on {0}", day)
                    e.opensOn > today -> say("Opens on {0}, once the rest is done", day)
                    else -> say("Opens once the rest is done")
                },
            ),
        )
    }
    Column(Modifier.clip(RoundedCornerShape(4.dp))) { rows.forEachIndexed { i, (step, title, sub) -> StepRow(step, title, sub, last = i == rows.lastIndex) } }
}

@Composable
private fun StepRow(step: Step, title: String, sub: String, last: Boolean) {
    val c = MaterialTheme.colorScheme
    val ground = when (step) {
        Step.Done -> Blue
        Step.Missing -> Red
        Step.Later -> c.surfaceVariant
    }
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(Modifier.width(50.dp).fillMaxHeight().background(ground), contentAlignment = Alignment.Center) {
            Icon(
                when (step) {
                    Step.Done -> AppIcons.Check
                    Step.Missing -> AppIcons.Cross
                    Step.Later -> if (title == say("Admit card")) AppIcons.Lock else AppIcons.Clock
                },
                contentDescription = null, Modifier.size(22.dp), tint = if (step == Step.Later) c.onSurface else Color.White,
            )
        }
        Column(Modifier.weight(1f)) {
            Column(Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(vertical = 14.dp), verticalArrangement = Arrangement.Center) {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 17.sp, lineHeight = 21.sp, color = c.onBackground)
                Text(sub, fontSize = 14.5.sp, lineHeight = 19.sp, color = if (step == Step.Missing) c.error else c.onSurfaceVariant)
            }
            if (!last) HorizontalDivider(color = c.outlineVariant)
        }
    }
}

@Composable
fun AdmitCardPage(s: Screen.Home, vm: AppViewModel) {
    val card = s.examCard
    val snack = remember { SnackbarHostState() }
    val saver = rememberFileSaver(snack)
    val brand = LocalBrand.current
    val context = LocalContext.current
    val activity = LocalActivity.current
    val scope = rememberCoroutineScope()
    AccountPage(say("Admit card"), s, vm, ready = card != null, snack = snack) {
        if (card == null) return@AccountPage
        BrightScreen()
        CardFace(card, s.photo)
        val file = admitFileName(card.studentCode)
        val make = { admitPdf(card, s.photo?.bytes, brand) }
        MainButton(say("Save as PDF"), { saver.save(SaveJob("admit", file, "application/pdf", "admit card") { make() }) }, busy = saver.saving != null, icon = AppIcons.Download)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuietButton(say("Print"), {
                scope.launch {
                    val bytes = withContext(Dispatchers.Default) { runCatching(make).getOrNull() }
                    if (bytes == null || activity == null || !printPdf(activity, file, bytes)) snack.showSnackbar(say("No printer is set up on this phone. Save the PDF and print it at a shop."))
                }
            }, Modifier.weight(1f))
            QuietButton(say("Share"), {
                scope.launch {
                    val lent = withContext(Dispatchers.IO) { runCatching { lend(context, file, make()) }.getOrNull() }
                    if (lent == null || runCatching { context.startActivity(lent) }.isFailure) snack.showSnackbar(say("Could not share the card."))
                }
            }, Modifier.weight(1f))
        }
        Hint(say("Bring the printed card on every exam day.") + " " + say("Exam dates are in the routine, not on this card."))
    }
}

/** The card as the phone shows it. Always on white, so the QR is read. */
@Composable
private fun CardFace(card: ExamCard, photo: Photo?) {
    val shape = RoundedCornerShape(12.dp)
    val ink = Ink
    val soft = Color(0xFF4A5B6B)
    val face = remember(photo) { photo?.let { runCatching { BitmapFactory.decodeByteArray(it.bytes, 0, it.bytes.size)?.asImageBitmap() }.getOrNull() } }
    val qr = remember(card.verifyUrl) { card.verifyUrl?.let { qrBitmap(it) }?.asImageBitmap() }
    Column(Modifier.fillMaxWidth().clip(shape).background(Color.White).border(1.dp, Color(0xFFCBD9E4), shape)) {
        Row(Modifier.fillMaxWidth().background(Blue).padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Logo(46, round = 0.16)
            Column(Modifier.weight(1f)) {
                Text(card.exam, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 17.sp, lineHeight = 21.sp)
                Text(say("Card and seat no. {0}", digits(cardNumber(card.cardNo))), color = Color.White, fontSize = 13.5.sp)
            }
        }
        Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(90.dp, 108.dp).background(Color(0xFFE6EEF5)).border(1.dp, Color(0xFFCBD9E4)), contentAlignment = Alignment.Center) {
                if (face != null) Image(face, contentDescription = say("Photo"), contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) else Text(say("Photo"), color = soft, fontSize = 14.sp)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(card.name, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 23.sp)
                listOfNotNull(card.studentCode, listOfNotNull(card.course, card.batch).joinToString(" · "), card.session).filter { it.isNotBlank() }.forEach { Text(it, color = soft, fontSize = 14.5.sp, lineHeight = 19.sp) }
            }
        }
        Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(say("Subjects"), color = ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            card.subjects.forEach { Text(it, color = soft, fontSize = 14.5.sp, lineHeight = 19.sp) }
            if (qr != null) {
                Spacer(Modifier.height(10.dp))
                Image(qr, contentDescription = null, filterQuality = FilterQuality.None, contentScale = ContentScale.Fit, modifier = Modifier.align(Alignment.CenterHorizontally).size(168.dp))
                Text(say("Scan to verify"), color = soft, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

/** Lends the PDF to the app the student chooses. */
private fun lend(context: Context, name: String, bytes: ByteArray): Intent {
    val file = File(File(context.cacheDir, "shots").apply { mkdirs() }, name).apply { writeBytes(bytes) }
    val address = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, address).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = android.content.ClipData.newRawUri(null, address)
    return Intent.createChooser(send, null)
}

/** False when the phone cannot print. */
private fun printPdf(context: Context, name: String, bytes: ByteArray): Boolean = runCatching {
    val adapter = object : PrintDocumentAdapter() {
        override fun onLayout(old: PrintAttributes?, new: PrintAttributes?, cancel: CancellationSignal?, callback: LayoutResultCallback, extras: Bundle?) {
            if (cancel?.isCanceled == true) return callback.onLayoutCancelled()
            callback.onLayoutFinished(PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build(), old != new)
        }

        override fun onWrite(pages: Array<out PageRange>?, to: ParcelFileDescriptor, cancel: CancellationSignal?, callback: WriteResultCallback) {
            try {
                ParcelFileDescriptor.AutoCloseOutputStream(to).use { it.write(bytes) }
                callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } catch (e: java.io.IOException) {
                callback.onWriteFailed(e.message)
            }
        }
    }
    val printing = context.getSystemService(PrintManager::class.java) ?: return false
    printing.print(name, adapter, PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
    true
}.getOrDefault(false)
