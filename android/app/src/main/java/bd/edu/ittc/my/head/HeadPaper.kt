package bd.edu.ittc.my.head

import android.graphics.Color
import bd.edu.ittc.my.learn.Portfolio
import bd.edu.ittc.my.receipt.INK
import bd.edu.ittc.my.receipt.MUTED
import bd.edu.ittc.my.receipt.PAGE_SIDE
import bd.edu.ittc.my.receipt.PAGE_WIDE
import bd.edu.ittc.my.receipt.Pages
import bd.edu.ittc.my.receipt.high
import bd.edu.ittc.my.receipt.paint
import bd.edu.ittc.my.receipt.row
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.monthName
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

// The month's report as a file: a PDF (A4) and an Excel sheet, made on the phone.

/** "staff-attendance-2026-12.pdf". */
fun monthFile(all: HeadMonth, ending: String) = "staff-attendance-${all.month.take(7)}.$ending"

private fun headers() = listOf(say("Name"), say("Post"), say("Working days"), say("On time"), say("Late"), say("Absent"), say("Leave"), say("Duty"), say("Late minutes"))

private fun numbers(p: HeadMonth.Row) = listOf(p.days, p.onTime, p.late, p.absent, p.leave, p.duty, p.lateMin)

fun monthPdf(all: HeadMonth, college: String, logo: ByteArray?): ByteArray {
    val book = Pages(say("Staff attendance") + ", " + monthName(all.month))
    book.head(college, say("Staff attendance"), listOf(Portfolio.Fact(say("Month"), monthName(all.month)), Portfolio.Fact(say("Counted up to"), shortDate(all.to))), logo)
    book.gap(8f)
    val names = headers()
    val wide = listOf(118f, 66f) + List(7) { (PAGE_WIDE - 2 * PAGE_SIDE - 184f) / 7 }
    fun top() = book.row(wide, names, { paint(7f, bold = true) }, fill = Color.rgb(233, 242, 249))
    top()
    all.people.forEach { p ->
        val cells = listOf(p.name, p.post) + numbers(p).map { digits("$it") }
        val ink = { i: Int -> paint(9.5f, if (i == 1) MUTED else INK, bold = i == 0) }
        // The head stands on each page.
        if (book.y + book.high(wide, cells, ink) > book.low) {
            book.room(book.low)
            top()
        }
        book.row(wide, cells, ink)
    }
    return book.done()
}

fun monthSheet(all: HeadMonth): ByteArray = excel(listOf(headers()) + all.people.map { listOf(it.name, it.post) + numbers(it) })

/** The smallest .xlsx that Excel and Google Sheets open: one sheet of texts and whole numbers, the first row bold. */
fun excel(rows: List<List<Any>>): ByteArray {
    fun safe(text: String) = buildString {
        for (c in text) when {
            c == '&' -> append("&amp;")
            c == '<' -> append("&lt;")
            c == '>' -> append("&gt;")
            c >= ' ' && c != '\uFFFE' && c != '\uFFFF' -> append(c)
        }
    }
    val head = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"""
    val main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    val doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    val pack = "http://schemas.openxmlformats.org/package/2006"
    val type = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    val sheet = buildString {
        append(head).append("""<worksheet xmlns="$main"><cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="9" width="13" customWidth="1"/></cols><sheetData>""")
        rows.forEachIndexed { r, row ->
            append("<row>")
            for (cell in row) {
                val style = if (r == 0) " s=\"1\"" else ""
                if (cell is Number) append("<c$style><v>$cell</v></c>") else append("<c$style t=\"inlineStr\"><is><t xml:space=\"preserve\">${safe(cell.toString())}</t></is></c>")
            }
            append("</row>")
        }
        append("</sheetData></worksheet>")
    }
    val files = listOf(
        "[Content_Types].xml" to """$head<Types xmlns="$pack/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="$type.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="$type.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="$type.styles+xml"/></Types>""",
        "_rels/.rels" to """$head<Relationships xmlns="$pack/relationships"><Relationship Id="rId1" Type="$doc/officeDocument" Target="xl/workbook.xml"/></Relationships>""",
        "xl/workbook.xml" to """$head<workbook xmlns="$main" xmlns:r="$doc"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>""",
        "xl/_rels/workbook.xml.rels" to """$head<Relationships xmlns="$pack/relationships"><Relationship Id="rId1" Type="$doc/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="$doc/styles" Target="styles.xml"/></Relationships>""",
        "xl/styles.xml" to """$head<styleSheet xmlns="$main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>""",
        "xl/worksheets/sheet1.xml" to sheet,
    )
    return ByteArrayOutputStream().also { out ->
        ZipOutputStream(out).use { zip ->
            files.forEach { (name, text) ->
                zip.putNextEntry(ZipEntry(name))
                zip.write(text.encodeToByteArray())
                zip.closeEntry()
            }
        }
    }.toByteArray()
}
