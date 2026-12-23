package bd.edu.ittc.my.receipt

import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import bd.edu.ittc.my.learn.Portfolio
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.io.ByteArrayOutputStream

// The practice teaching portfolio as a PDF (A4), drawn on the phone. Long plans go on over the pages.

internal const val PAGE_WIDE = 595f
internal const val PAGE_SIDE = 44f
private const val W = 595
private const val H = 842
private const val M = 44f
private const val FOOT = 40f

fun portfolioPdf(all: Portfolio, logo: ByteArray?): ByteArray {
    val book = Pages(all.file)
    book.head(all.college, all.title, all.facts, logo)
    all.classes.forEachIndexed { i, one ->
        book.gap(16f)
        // A title is not left alone at the foot of a page.
        book.room(70f)
        book.words(digits("${i + 1}. ") + one.title, paint(14f, bold = true))
        book.words(one.sub, paint(9.5f, MUTED))
        one.plan.forEach { part ->
            book.gap(8f)
            book.room(34f)
            book.words(part.title, paint(10.5f, BRAND, bold = true))
            book.words(listed(part.text.orEmpty()), paint(10.5f))
        }
        one.seen?.let { seen ->
            book.gap(10f)
            book.room(40f + 15f * seen.lines.size)
            book.rule()
            book.two(say("Observation"), "${seen.score} / ${seen.most}", paint(11.5f, bold = true))
            seen.lines.forEach { book.two(it.name, "${it.got ?: digits("0")} / ${it.most}", paint(10f)) }
            if (!seen.comment.isNullOrBlank()) {
                book.gap(4f)
                book.words(listed(seen.comment), paint(10.5f))
            }
            book.words(seen.by, paint(9f, MUTED))
        }
        book.gap(6f)
        book.rule()
    }
    return book.done()
}

/** Lines that begin with a dash, as a list. */
private fun listed(text: String): String = text.trim().lines().joinToString("\n") { it.replaceFirst(Regex("^\\s*[-•*]\\s+"), "•  ") }

/** A4 pages with a foot, one after another. */
internal class Pages(private val name: String) {
    private val doc = PdfDocument()
    private var count = 1
    private var page = doc.startPage(PdfDocument.PageInfo.Builder(W, H, count).create())
    var y = M
    val canvas: Canvas get() = page.canvas

    /** How far down there is room. */
    val low = H - FOOT

    private fun end() {
        page.canvas.drawText(digits("$name,  $count"), M, H - 22f, paint(8f, MUTED))
        doc.finishPage(page)
    }

    private fun turn() {
        end()
        page = doc.startPage(PdfDocument.PageInfo.Builder(W, H, ++count).create())
        y = M
    }

    /** A new page when less than [high] is left. */
    fun room(high: Float) {
        if (y + high > H - FOOT) turn()
    }

    fun gap(high: Float) {
        y += high
    }

    fun rule() {
        page.canvas.drawLine(M, y, W - M, y, Paint().apply { color = LINE; strokeWidth = 0.8f })
        y += 7
    }

    private fun lay(text: String, by: TextPaint, wide: Float) = StaticLayout.Builder.obtain(text, 0, text.length, by, wide.toInt()).setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(2f, 1f).setIncludePad(false).build()

    /** Words over the whole width, line by line over the pages. */
    fun words(text: String, by: TextPaint, x: Float = M, wide: Float = W - M - x) {
        if (text.isBlank()) return
        val all = lay(text, by, wide)
        var at = 0
        while (at < all.lineCount) {
            val top = all.getLineTop(at)
            var end = at
            while (end < all.lineCount && y + all.getLineBottom(end) - top <= H - FOOT) end++
            if (end == at) {
                // Not even one line: on a new page it has room, and if not it is drawn all the same.
                if (y > M) {
                    turn()
                    continue
                }
                end = at + 1
            }
            val high = all.getLineBottom(end - 1) - top
            page.canvas.run {
                save()
                clipRect(x, y, x + wide, y + high)
                translate(x, y - top)
                all.draw(this)
                restore()
            }
            y += high
            at = end
            if (at < all.lineCount) turn()
        }
        y += 3
    }

    /** [a], and [b] at the right edge of the same line. */
    fun two(a: String, b: String, by: TextPaint) {
        room(18f)
        val right = by.measureText(b)
        page.canvas.drawText(b, W - M - right, y - by.ascent(), by)
        words(a, by, wide = W - 2 * M - right - 12)
    }

    fun head(college: String, title: String, facts: List<Portfolio.Fact>, logo: ByteArray?) {
        val picture = logo?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
        var x = M
        if (picture != null) {
            val scale = minOf(52f / picture.width, 52f / picture.height)
            page.canvas.drawBitmap(picture, null, RectF(M, y, M + picture.width * scale, y + picture.height * scale), Paint(Paint.FILTER_BITMAP_FLAG))
            x = M + 64
        }
        words(college, paint(11f, bold = true), x)
        words(title, paint(19f, BRAND, bold = true), x)
        y = maxOf(y, M + if (picture != null) 60f else 0f)
        gap(6f)
        rule()
        facts.forEach { fact ->
            page.canvas.drawText(fact.name, M, y - paint(10f).ascent(), paint(10f, MUTED))
            words(fact.text, paint(10f, bold = true), M + 170)
        }
        rule()
    }

    fun done(): ByteArray {
        end()
        val out = ByteArrayOutputStream()
        doc.writeTo(out)
        doc.close()
        return out.toByteArray()
    }
}
