package bd.edu.ittc.my.receipt

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Picture
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.io.ByteArrayOutputStream
import kotlin.math.ceil

// A receipt as a PDF (A5), drawn on the phone from the API's data: the institute's logo and name,
// the receipt, the student, what was paid, and a QR code to the receipt's public check page.

private const val W = 420
private const val H = 595
private const val M = 30f
internal val INK = Color.rgb(15, 23, 42)
internal val MUTED = Color.rgb(100, 116, 139)
internal val BRAND = Color.rgb(15, 117, 189)
internal val LINE = Color.rgb(226, 232, 240)

fun receiptPdf(r: Receipt, student: Student, brand: Brand, savedOn: String): ByteArray {
    val doc = PdfDocument()
    // Drawn once to nowhere, to know its height: a receipt with many lines gets a longer page.
    val sketch = Picture()
    val height = drawReceipt(sketch.beginRecording(W, H), r, student, brand, savedOn) + M
    sketch.endRecording()
    val page = doc.startPage(PdfDocument.PageInfo.Builder(W, maxOf(H, ceil(height).toInt()), 1).create())
    drawReceipt(page.canvas, r, student, brand, savedOn)
    doc.finishPage(page)
    val out = ByteArrayOutputStream()
    doc.writeTo(out)
    doc.close()
    return out.toByteArray()
}

internal fun paint(size: Float, color: Int = INK, bold: Boolean = false) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = size
    this.color = color
    typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
}

/** Draws [text] wrapped to [width] at (x, y); returns its height. */
internal fun Canvas.text(text: String, x: Float, y: Float, width: Float, p: TextPaint, align: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL, tight: Boolean = false): Float {
    if (text.isEmpty()) return 0f
    val layout = StaticLayout.Builder.obtain(text, 0, text.length, p, width.toInt().coerceAtLeast(1))
        .setAlignment(align)
        .setLineSpacing(0f, if (tight) 1f else 1.1f)
        .setIncludePad(!tight)
        .build()
    save()
    translate(x, y)
    layout.draw(this)
    restore()
    return layout.height.toFloat()
}

private fun Canvas.rule(y: Float, color: Int = LINE, width: Float = 0.8f) {
    drawLine(M, y, W - M, y, Paint().apply { this.color = color; strokeWidth = width })
}

/** Draws the receipt on an A5 page (420 x 595 points, longer when it has many lines); returns where it ends. */
fun drawReceipt(c: Canvas, r: Receipt, student: Student, brand: Brand, savedOn: String): Float {
    val inner = W - 2 * M
    var y = M

    // The institute.
    val logo = brand.logoBytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    var textX = M
    if (logo != null) {
        val box = 46f
        val scale = minOf(box / logo.width, box / logo.height)
        val w = logo.width * scale
        val h = logo.height * scale
        c.drawBitmap(logo, null, RectF(M, y + (box - h) / 2, M + w, y + (box - h) / 2 + h), Paint(Paint.FILTER_BITMAP_FLAG))
        textX = M + box + 10
    }
    val name = brand.name ?: "ITTC"
    var hy = y
    hy += c.text(name, textX, hy, W - M - textX, paint(13.5f, bold = true))
    val contact = listOfNotNull(brand.profile.address, brand.profile.phone, brand.profile.web).filter { it.isNotBlank() }.joinToString(" · ")
    hy += 2 + c.text(contact, textX, hy + 2, W - M - textX, paint(8.5f, MUTED))
    y = maxOf(hy, y + (if (logo != null) 46f else 0f)) + 10
    c.rule(y, BRAND, 1.6f)
    y += 14

    // The receipt.
    val refund = r.kind == "refund"
    c.text(if (refund) "REFUND RECEIPT" else "MONEY RECEIPT", M, y, inner / 2, paint(12.5f, bold = true))
    c.text(r.receiptNo, M + inner / 2, y, inner / 2, paint(12.5f, BRAND, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
    y += 26

    // QR to the check page, at the right of the details.
    val qrSize = 78f
    val qr = r.verifyUrl?.let { qrBitmap(it) }
    if (qr != null) c.drawBitmap(qr, null, RectF(W - M - qrSize, y, W - M, y + qrSize), null)
    val kvWidth = inner - (if (qr != null) qrSize + 12 else 0f)
    val rows = listOfNotNull(
        "Date" to dateTime(r.receivedAt, false),
        "Student" to student.fullName,
        "Roll" to student.studentCode,
        student.course?.let { "Course" to it },
        student.batch?.let { "Batch" to it },
        methodName(r.method).takeIf { it.isNotEmpty() }?.let { (if (refund) "Paid back by" else "Paid by") to it },
    )
    val ky = y
    for ((k, v) in rows) {
        c.text(k, M, y, 78f, paint(9.5f, MUTED))
        y += maxOf(c.text(v, M + 80, y, kvWidth - 80, paint(9.5f, bold = true)), 13f) + 3
    }
    y = maxOf(y, if (qr != null) ky + qrSize else y) + 12

    // What was paid.
    val colFee = M + inner * 0.45f
    val colAmt = M + inner * 0.72f
    c.text("FOR", M, y, inner * 0.44f, paint(8f, MUTED, bold = true))
    c.text("FEE", colFee, y, inner * 0.26f, paint(8f, MUTED, bold = true))
    c.text("AMOUNT", colAmt, y, W - M - colAmt, paint(8f, MUTED, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
    y += 14
    c.rule(y)
    y += 6
    val lines = r.lines.ifEmpty { listOf(bd.edu.ittc.my.api.ReceiptLine(if (refund) "Refund" else "Payment", amount = r.amount)) }
    for (l in lines) {
        val h = maxOf(
            c.text(l.label ?: "", M, y, inner * 0.44f, paint(9.5f)),
            c.text(l.feeHead ?: "", colFee, y, inner * 0.26f, paint(9.5f)),
            c.text(taka(l.amount, false), colAmt, y, W - M - colAmt, paint(9.5f), Layout.Alignment.ALIGN_OPPOSITE),
        )
        y += h + 5
        c.rule(y)
        y += 6
    }
    c.rule(y - 6, INK, 1.2f)
    c.text("Total", M, y, inner / 2, paint(11f, bold = true))
    c.text((if (refund) "-" else "") + taka(r.amount, false), M + inner / 2, y, inner / 2, paint(11f, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
    y += 26

    // The foot.
    c.rule(y)
    y += 8
    if (r.verifyUrl != null) {
        y += c.text("Check this receipt: scan the QR code or open ${r.verifyUrl}", M, y, inner, paint(8f, MUTED)) + 3
    }
    brand.profile.receiptFooter?.takeIf { it.isNotBlank() }?.let { y += c.text(it, M, y, inner, paint(8f, MUTED)) + 3 }
    y += c.text("Saved from the MY ITTC app on $savedOn.", M, y, inner, paint(8f, MUTED))

    if (r.cancelled) {
        c.save()
        c.rotate(-30f, W / 2f, H / 2f)
        val p = paint(64f, Color.argb(70, 220, 38, 38), bold = true).apply { textAlign = Paint.Align.CENTER }
        c.drawText("CANCELLED", W / 2f, H / 2f + 20, p)
        c.restore()
    }
    return y
}

/** The QR code as a small black-and-white bitmap (one pixel per module), or null. */
internal fun qrBitmap(text: String): Bitmap? = runCatching {
    val m = QRCodeWriter().encode(
        text,
        BarcodeFormat.QR_CODE,
        0,
        0,
        mapOf(EncodeHintType.MARGIN to 0, EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M),
    )
    val pixels = IntArray(m.width * m.height) { i -> if (m.get(i % m.width, i / m.width)) Color.BLACK else Color.WHITE }
    Bitmap.createBitmap(pixels, m.width, m.height, Bitmap.Config.ARGB_8888)
}.getOrNull()

/** Today, as it goes on the receipt's foot. */
fun today(): String = shortDate(java.time.LocalDate.now(java.time.ZoneId.of("Asia/Dhaka")).toString(), false)
