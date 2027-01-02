package bd.edu.ittc.my.receipt

import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.text.Layout
import bd.edu.ittc.my.api.Profile
import bd.edu.ittc.my.api.Statement
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.taka
import java.io.ByteArrayOutputStream

// The account statement as a PDF (A4, as many pages as it needs), drawn on the phone from the
// API's data: the same lines and totals as the statement the office prints from the panel.

private const val PW = 595
private const val PH = 842
private const val PM = 36f

fun statementPdf(st: Statement, p: Profile, brand: Brand, savedOn: String): ByteArray {
    val doc = PdfDocument()
    val inner = PW - 2 * PM
    val colDate = PM
    val colText = PM + 70
    val colDebit = PM + inner * 0.58f
    val colCredit = PM + inner * 0.72f
    val colBal = PM + inner * 0.86f
    val numW = inner * 0.14f - 4
    var pageNo = 0
    lateinit var page: PdfDocument.Page
    lateinit var c: Canvas
    var y = 0f

    fun rule(at: Float, color: Int = LINE, width: Float = 0.8f) {
        c.drawLine(PM, at, PW - PM, at, Paint().apply { this.color = color; strokeWidth = width })
    }

    fun tableHead() {
        val h = paint(8f, MUTED, bold = true)
        c.text("DATE", colDate, y, 66f, h)
        c.text("DETAILS", colText, y, colDebit - colText - 6, h)
        c.text(if (st.hideFees) "GIVEN BACK" else "DEBIT", colDebit, y, numW, h, Layout.Alignment.ALIGN_OPPOSITE)
        c.text(if (st.hideFees) "PAID" else "CREDIT", if (st.hideFees) colBal else colCredit, y, numW, h, Layout.Alignment.ALIGN_OPPOSITE)
        if (!st.hideFees) c.text("BALANCE", colBal, y, numW, h, Layout.Alignment.ALIGN_OPPOSITE)
        y += 14
        rule(y)
        y += 6
    }

    fun foot() {
        c.text("Saved from the MY ITTC app on $savedOn · Page $pageNo", PM, PH - PM + 6, inner, paint(7.5f, MUTED))
    }

    fun newPage() {
        if (pageNo > 0) {
            foot()
            doc.finishPage(page)
        }
        pageNo++
        page = doc.startPage(PdfDocument.PageInfo.Builder(PW, PH, pageNo).create())
        c = page.canvas
        y = PM
        if (pageNo == 1) {
            y = header(c, brand, y, inner)
        } else {
            c.text("${p.fullName} · ${p.studentCode} · Account statement (continued)", PM, y, inner, paint(9f, MUTED))
            y += 18
        }
    }

    newPage()

    // Title and the student.
    c.text(if (st.hideFees) "PAYMENTS MADE" else "ACCOUNT STATEMENT", PM, y, inner / 2, paint(13f, bold = true))
    c.text("As of $savedOn", PM + inner / 2, y + 2, inner / 2, paint(9f, MUTED), Layout.Alignment.ALIGN_OPPOSITE)
    y += 24
    val facts = listOfNotNull(
        "Student" to p.fullName,
        "Roll" to p.studentCode,
        p.course?.let { "Course" to it },
        p.batch?.let { "Batch" to it },
        p.session?.let { "Session" to it },
    )
    for ((k, v) in facts) {
        c.text(k, PM, y, 70f, paint(9.5f, MUTED))
        y += maxOf(c.text(v, PM + 72, y, inner - 72, paint(9.5f, bold = true)), 13f) + 2
    }
    y += 8

    // The totals.
    val t = st.totals
    if (t != null) {
        val boxes = listOf(
            "Total fee" to taka(t.charged - t.discounted, false),
            "Discount" to taka(t.discounted, false),
            "Paid" to taka(t.paid, false),
            "Balance" to taka(t.balance, false),
        )
        val w = inner / boxes.size
        boxes.forEachIndexed { i, (k, v) ->
            val x = PM + i * w
            c.drawRoundRect(RectF(x + 2, y, x + w - 2, y + 40), 6f, 6f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = LINE; style = Paint.Style.STROKE })
            c.text(k, x + 10, y + 6, w - 20, paint(8f, MUTED))
            c.text(v, x + 10, y + 19, w - 20, paint(11f, bold = true))
        }
        y += 54
    }

    tableHead()
    if (st.lines.isEmpty()) {
        c.text("No entries yet.", PM, y, inner, paint(9.5f, MUTED))
        y += 16
    }
    for (l in st.lines) {
        val title = statementTitle(l)
        val note = statementNote(l)
        // Measure first, so a line never splits across pages.
        val textW = colDebit - colText - 8
        val need = measure(title, textW, 9.5f) + (if (note.isNotEmpty()) measure(note, textW, 8f) + 1 else 0f) + 12
        if (y + need > PH - PM - 14) {
            newPage()
            tableHead()
        }
        c.text(shortDate(l.date, false), colDate, y, 66f, paint(9f))
        var h = c.text(title, colText, y, textW, paint(9.5f, bold = l.kind == "payment" || l.kind == "refund"))
        if (note.isNotEmpty()) h += 1 + c.text(note, colText, y + h + 1, textW, paint(8f, MUTED))
        if (l.debit > 0) c.text(taka(l.debit, false).removePrefix("Tk "), colDebit, y, numW, paint(9.5f), Layout.Alignment.ALIGN_OPPOSITE)
        if (l.credit > 0) c.text(taka(l.credit, false).removePrefix("Tk "), if (st.hideFees) colBal else colCredit, y, numW, paint(9.5f), Layout.Alignment.ALIGN_OPPOSITE)
        if (!st.hideFees) c.text(taka(l.balance, false).removePrefix("Tk "), colBal, y, numW, paint(9.5f, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
        y += maxOf(h, 13f) + 5
        rule(y)
        y += 6
    }
    if (t != null) {
        if (y + 30 > PH - PM - 14) newPage()
        rule(y - 6, INK, 1.2f)
        c.text("Balance", PM, y, inner / 2, paint(11f, bold = true))
        c.text(taka(t.balance, false), PM + inner / 2, y, inner / 2, paint(11f, bold = true), Layout.Alignment.ALIGN_OPPOSITE)
        y += 22
    }
    c.text(if (st.hideFees) "Amounts in taka. For a full account, please ask the office." else "Debit adds to what is owed; credit takes off it. Amounts in taka.", PM, y, inner, paint(8f, MUTED))

    foot()
    doc.finishPage(page)
    val out = ByteArrayOutputStream()
    doc.writeTo(out)
    doc.close()
    return out.toByteArray()
}

private fun measure(text: String, width: Float, size: Float): Float {
    if (text.isEmpty()) return 0f
    val p = paint(size)
    return android.text.StaticLayout.Builder.obtain(text, 0, text.length, p, width.toInt().coerceAtLeast(1))
        .setLineSpacing(0f, 1.1f)
        .build()
        .height
        .toFloat()
}

/** The institute's logo, name and contact, and a brand rule under them; returns the next y. */
private fun header(c: Canvas, brand: Brand, top: Float, inner: Float): Float {
    val logo = brand.logoBytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    var textX = PM
    val box = 46f
    if (logo != null) {
        val scale = minOf(box / logo.width, box / logo.height)
        val w = logo.width * scale
        val h = logo.height * scale
        c.drawBitmap(logo, null, RectF(PM, top + (box - h) / 2, PM + w, top + (box - h) / 2 + h), Paint(Paint.FILTER_BITMAP_FLAG))
        textX = PM + box + 10
    }
    var y = top
    y += c.text(brand.name ?: "ITTC", textX, y, PM + inner - textX, paint(14f, bold = true))
    val contact = listOfNotNull(brand.profile.address, brand.profile.phone, brand.profile.web).filter { it.isNotBlank() }.joinToString(" · ")
    y += 2 + c.text(contact, textX, y + 2, PM + inner - textX, paint(8.5f, MUTED))
    y = maxOf(y, top + (if (logo != null) box else 0f)) + 10
    c.drawLine(PM, y, PM + inner, y, Paint().apply { color = BRAND; strokeWidth = 1.6f })
    return y + 14
}
