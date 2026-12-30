package bd.edu.ittc.my.receipt

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.text.Layout
import bd.edu.ittc.my.api.ExamCard
import bd.edu.ittc.my.brand.Brand
import java.io.ByteArrayOutputStream
import java.util.Base64

// The admit card (A4, one page), the same as the one the office prints from the panel
// (admin/src/components/admit-card.tsx): change both together. In English, as the receipts.

private const val AW = 595
private const val AH = 842
private const val MM = 595f / 210f
private const val SIDE = 12 * MM
private const val WIDE = AW - 2 * SIDE
private val DEEP = Color.rgb(10, 61, 98)
private val RULE = Color.rgb(11, 111, 174)
private val EDGE = Color.rgb(163, 163, 163)
private val SOFT = Color.rgb(82, 82, 82)
private val FILL = Color.rgb(234, 242, 248)

val CARD_RULES = listOf(
    "Bring this card on every exam day.",
    "Exam dates and times are in the routine, in the notice.",
    "Come to the hall 15 minutes before the exam starts.",
    "Phones are not allowed in the hall.",
)

fun admitPdf(card: ExamCard, photo: ByteArray?, brand: Brand): ByteArray {
    val doc = PdfDocument()
    val page = doc.startPage(PdfDocument.PageInfo.Builder(AW, AH, 1).create())
    drawAdmit(page.canvas, card, photo, brand)
    doc.finishPage(page)
    val out = ByteArrayOutputStream()
    doc.writeTo(out)
    doc.close()
    return out.toByteArray()
}

private fun picture(bytes: ByteArray?): Bitmap? = bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }

/** Whole inside [box], against its foot when [low]. */
private fun Canvas.fit(b: Bitmap, box: RectF, low: Boolean = false) {
    val s = minOf(box.width() / b.width, box.height() / b.height)
    val w = b.width * s
    val h = b.height * s
    val x = box.centerX() - w / 2
    val y = if (low) box.bottom - h else box.centerY() - h / 2
    drawBitmap(b, null, RectF(x, y, x + w, y + h), Paint(Paint.FILTER_BITMAP_FLAG))
}

private fun Canvas.line(x1: Float, y1: Float, x2: Float, y2: Float, color: Int, width: Float = 0.7f) =
    drawLine(x1, y1, x2, y2, Paint().apply { this.color = color; strokeWidth = width })

internal fun drawAdmit(c: Canvas, card: ExamCard, photo: ByteArray?, brand: Brand) {
    val right = AW - SIDE
    // The college, and whose number this is.
    var y = SIDE
    val logo = picture(brand.logoBytes)
    val box = 17 * MM
    val textX = if (logo != null) SIDE + box + 4 * MM else SIDE
    if (logo != null) c.fit(logo, RectF(SIDE, y, SIDE + box, y + box))
    val side = 40 * MM
    val room = right - side - 3 * MM - textX
    var h = c.text(brand.name ?: "ITTC", textX, y + 3, room, paint(16f, DEEP, bold = true))
    val contact = listOfNotNull(brand.profile.address, brand.profile.phone, brand.profile.web).filter { it.isNotBlank() }.joinToString(" · ")
    h += 3 + c.text(contact, textX, y + 5 + h, room, paint(8.5f, SOFT))
    val t = c.text("Admit card", right - side, y + 5, side, paint(14f, DEEP, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
    c.text("No. ${cardNumber(card.cardNo)}", right - side, y + 6 + t, side, paint(9.5f), Layout.Alignment.ALIGN_OPPOSITE)
    y += maxOf(h + 5, box) + 4 * MM
    c.line(SIDE, y, right, y, RULE, 1.7f)
    y += 5 * MM

    y += c.text(card.exam, SIDE, y, WIDE, paint(15f, bold = true)) + 4 * MM

    // Who it is, beside the photo or a space to paste one.
    val pic = RectF(right - 35 * MM, y, right, y + 42 * MM)
    val face = picture(photo)
    if (face != null) {
        c.save()
        c.clipRect(pic)
        val s = maxOf(pic.width() / face.width, pic.height() / face.height)
        c.drawBitmap(face, null, RectF(pic.centerX() - face.width * s / 2, pic.centerY() - face.height * s / 2, pic.centerX() + face.width * s / 2, pic.centerY() + face.height * s / 2), Paint(Paint.FILTER_BITMAP_FLAG))
        c.restore()
    } else {
        c.text("Paste a passport size photo", pic.left + 6, pic.centerY() - 12, pic.width() - 12, paint(8.5f, SOFT), Layout.Alignment.ALIGN_CENTER)
    }
    c.drawRect(pic, Paint().apply { color = EDGE; style = Paint.Style.STROKE; strokeWidth = 0.8f; if (face == null) pathEffect = DashPathEffect(floatArrayOf(3f, 2f), 0f) })
    val end = pic.left - 8 * MM
    val valueX = SIDE + 34 * MM
    var fy = y
    c.line(SIDE, fy, end, fy, LINE)
    listOf("Name" to card.name, "Student ID" to card.studentCode, "Course" to card.course, "Batch" to card.batch, "Session" to card.session).forEach { (k, v) ->
        if (v.isNullOrBlank()) return@forEach
        c.text(k, SIDE, fy + 5, 32 * MM, paint(10.5f, SOFT))
        fy += maxOf(c.text(v, valueX, fy + 5, end - valueX, paint(10.5f, bold = true)), 13f) + 10
        c.line(SIDE, fy, end, fy, LINE)
    }
    y = maxOf(fy, pic.bottom) + 6 * MM

    // The subjects, with room for the invigilator. Many: closer rows, so all of it stays on one page.
    y += c.text("Subjects of the exam", SIDE, y, WIDE, paint(11.5f, bold = true)) + 2 * MM
    val cols = floatArrayOf(SIDE, SIDE + 14 * MM, right - 58 * MM, right)
    // What is left between here and the rules and the foot below.
    val free = AH - SIDE - 67 * MM - y
    val even = free / (card.subjects.size + 1)
    val size = if (even >= 7 * MM) 10.5f else if (even >= 5.2f * MM) 9f else 7f
    val tight = size < 9f
    val gap = if (size > 9f) 4f else if (tight) 0.4f else 1f
    // Names of two lines take their part first.
    val wide = card.subjects.map { tall(it, cols[2] - cols[1] - 5 * MM, size, true, tight) + gap }
    var rowH = minOf(9 * MM, even)
    repeat(4) {
        val big = wide.filter { it > rowH }
        if (big.size <= card.subjects.size) rowH = minOf(9 * MM, (free - big.sum()) / (card.subjects.size + 1 - big.size))
    }
    fun row(cells: List<String>, bold: (Int) -> Boolean, fill: Boolean = false) {
        val high = maxOf(rowH, tall(cells[1], cols[2] - cols[1] - 5 * MM, size, bold(1), tight) + gap)
        if (fill) c.drawRect(cols[0], y, cols[3], y + high, Paint().apply { color = FILL })
        cells.forEachIndexed { i, text ->
            val w = cols[i + 1] - cols[i] - 5 * MM
            c.text(text, cols[i] + 2.5f * MM, y + (high - tall(text, w, size, bold(i), tight)) / 2, w, paint(size, bold = bold(i)), tight = tight)
        }
        c.drawRect(cols[0], y, cols[3], y + high, Paint().apply { color = EDGE; style = Paint.Style.STROKE; strokeWidth = 0.7f })
        c.line(cols[1], y, cols[1], y + high, EDGE)
        c.line(cols[2], y, cols[2], y + high, EDGE)
        y += high
    }
    row(listOf("No.", "Subject", "Invigilator's signature"), { true }, fill = true)
    card.subjects.forEachIndexed { i, s -> row(listOf("${i + 1}", s, ""), { it == 1 }) }
    y += 5 * MM
    y += c.text("Please remember", SIDE, y, WIDE, paint(11f, bold = true)) + 3
    CARD_RULES.forEachIndexed { i, r -> y += c.text("${i + 1}.  $r", SIDE + 2 * MM, y, WIDE, paint(9.5f)) + 2 }

    // At the foot: the QR and the principal.
    val foot = AH - SIDE
    val qr = card.verifyUrl?.let { qrBitmap(it) }
    if (qr != null) {
        val s = 28 * MM
        c.drawBitmap(qr, null, RectF(SIDE, foot - s, SIDE + s, foot), Paint().apply { isFilterBitmap = false })
        c.text("Scan to see that this\ncard is real", SIDE + s + 3 * MM, foot - 24, 45 * MM, paint(9f, SOFT))
    }
    val signW = 62 * MM
    val signX = right - signW
    val college = brand.name ?: "ITTC"
    val under = tall(college, signW, 9.5f, false) + 16
    val sign = picture(card.signature?.substringAfter("base64,", "")?.let { runCatching { Base64.getDecoder().decode(it) }.getOrNull() })
    if (sign != null) c.fit(sign, RectF(signX, foot - under - 13 * MM, right, foot - under - 1), low = true)
    c.line(signX, foot - under, right, foot - under, INK)
    c.text("Principal", signX, foot - under + 3, signW, paint(9.5f, bold = true), Layout.Alignment.ALIGN_CENTER)
    c.text(college, signX, foot - under + 15, signW, paint(9.5f), Layout.Alignment.ALIGN_CENTER)
}

private fun tall(text: String, width: Float, size: Float, bold: Boolean, tight: Boolean = false): Float =
    if (text.isEmpty()) 0f else android.text.StaticLayout.Builder.obtain(text, 0, text.length, paint(size, bold = bold), width.toInt().coerceAtLeast(1)).setLineSpacing(0f, if (tight) 1f else 1.1f).setIncludePad(!tight).build().height.toFloat()
