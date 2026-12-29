package bd.edu.ittc.my.receipt

import android.graphics.Color
import android.graphics.Paint
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import bd.edu.ittc.my.learn.ResultSheet
import bd.edu.ittc.my.util.say

// The result sheet as a PDF (A4), drawn on the phone after the paper the office prints.

private const val WIDE = PAGE_WIDE - 2 * PAGE_SIDE
private const val PAD = 6f
private val HEAD = Color.rgb(233, 242, 249)
private val EDGE = Color.rgb(130, 150, 166)
private val BAD = Color.rgb(179, 18, 26)

fun resultPdf(all: ResultSheet, logo: ByteArray?): ByteArray {
    val book = Pages(all.file)
    book.head(all.college, all.title, all.facts, logo)
    book.gap(8f)
    val name = maxOf(WIDE - 62f * all.head.size, 130f)
    val one = (WIDE - name) / all.head.size
    val columns = listOf(name) + all.head.map { one }
    fun top() = book.row(columns, listOf(say("Subject")) + all.head.map { listOfNotNull(it.name, it.most).joinToString("\n") }, paint(8.5f, bold = true), fill = HEAD)
    top()
    all.rows.forEach { row ->
        val ink = { i: Int -> paint(10f, if (row.bad && i > all.parts) BAD else INK, bold = i == all.parts + 1) }
        val cells = if (row.wait == null) listOf(row.name) + all.head.indices.map { row.cells.getOrElse(it) { "–" } } else listOf(row.name, row.wait)
        val wide = if (row.wait == null) columns else listOf(name, WIDE - name)
        // The head stands on each page.
        if (book.y + book.high(wide, cells, ink) > book.low) {
            book.room(book.low)
            top()
        }
        book.row(wide, cells, if (row.wait == null) ink else { i -> paint(10f, if (i == 0) INK else MUTED) })
    }
    book.gap(16f)
    if (all.sums.isNotEmpty()) {
        book.room(50f)
        val each = WIDE / all.sums.size
        val from = book.y
        book.canvas.drawRect(PAGE_SIDE, from, PAGE_SIDE + WIDE, from + 44, edge())
        all.sums.forEachIndexed { i, sum ->
            val x = PAGE_SIDE + each * i
            if (i > 0) book.canvas.drawLine(x, from, x, from + 44, edge())
            book.canvas.text(sum.name, x + 9, from + 5, each - 14, paint(9f, MUTED))
            book.canvas.text(sum.text, x + 9, from + 18, each - 14, paint(15f, if (sum.bad) BAD else INK, bold = true))
        }
        book.y = from + 54
    }
    all.notes.forEach { book.words(it, paint(9f, MUTED)) }
    if (all.signs.isNotEmpty()) {
        book.room(80f)
        val each = WIDE / all.signs.size
        val at = maxOf(book.y + 56, book.low - 40)
        all.signs.forEachIndexed { i, sign ->
            // The first at the left edge, the last at the right one.
            val x = if (all.signs.size == 1) PAGE_SIDE + WIDE - 130 else PAGE_SIDE + (WIDE - 130) * i / (all.signs.size - 1)
            book.canvas.drawLine(x, at, x + 130, at, edge())
            book.canvas.text(sign, x, at + 4, minOf(130f, each), paint(9.5f), Layout.Alignment.ALIGN_CENTER)
        }
    }
    return book.done()
}

private fun edge() = Paint().apply {
    color = EDGE
    strokeWidth = 0.7f
    style = Paint.Style.STROKE
}

private fun lay(text: String, by: TextPaint, wide: Float, middle: Boolean) = StaticLayout.Builder.obtain(text, 0, text.length, by, (wide - 2 * PAD).toInt())
    .setAlignment(if (middle) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL).build()

internal fun Pages.high(wide: List<Float>, cells: List<String>, by: (Int) -> TextPaint): Float = cells.indices.maxOf { lay(cells[it], by(it), wide[it], it > 0).height } + 2 * PAD

private fun Pages.row(wide: List<Float>, cells: List<String>, by: TextPaint, fill: Int) = row(wide, cells, { by }, fill)

/** Cells beside each other with a line around each, all as high as the highest. */
internal fun Pages.row(wide: List<Float>, cells: List<String>, by: (Int) -> TextPaint, fill: Int? = null) {
    val high = high(wide, cells, by)
    room(high)
    var x = PAGE_SIDE
    cells.forEachIndexed { i, text ->
        if (fill != null) canvas.drawRect(x, y, x + wide[i], y + high, Paint().apply { color = fill })
        canvas.drawRect(x, y, x + wide[i], y + high, edge())
        val words = lay(text, by(i), wide[i], i > 0)
        canvas.save()
        canvas.translate(x + PAD, y + (high - words.height) / 2)
        words.draw(canvas)
        canvas.restore()
        x += wide[i]
    }
    y += high
}
