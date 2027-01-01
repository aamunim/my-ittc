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
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.monthName
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.span
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

// The month's report as a file: a PDF (A4) and an Excel sheet, made on the phone.

/** "staff-attendance-2026-12.pdf". */
fun monthFile(all: HeadMonth, ending: String) = "staff-attendance-${all.month.take(7)}.$ending"

private fun hourHeaders() = listOf(say("Name"), say("Inside"), say("Outside"), say("Times out"), say("Left early"), say("No leaving"))

private fun headers() = listOf(say("Name"), say("Post"), say("Working days"), say("On time"), say("Late"), say("Absent"), say("Leave"), say("Duty"), say("Late minutes"))

private fun numbers(p: HeadMonth.Row) = listOf(p.days, p.onTime, p.late, p.absent, p.leave, p.duty, p.lateMin)

private fun taskHeaders() = listOf(say("Name"), say("Tasks given"), say("On time"), say("Late"), say("Not yet"))

private const val ROOM = PAGE_WIDE - 2 * PAGE_SIDE

private fun Pages.table(wide: List<Float>, names: List<String>, rows: List<List<String>>, muted: Int) {
    gap(8f)
    fun top() = row(wide, names, { paint(7f, bold = true) }, fill = Color.rgb(233, 242, 249))
    val ink = { i: Int -> paint(9.5f, if (i == muted) MUTED else INK, bold = i == 0) }
    // The head stands on each page, and never alone at the foot of one.
    if (rows.isNotEmpty() && y + 30f + high(wide, rows[0], ink) > low) room(low)
    top()
    rows.forEach { cells ->
        if (y + high(wide, cells, ink) > low) {
            room(low)
            top()
        }
        row(wide, cells, ink)
    }
}

private fun ownHeaders() = listOf(say("Day"), say("Name"), say("What"), say("Why"))

/** What the principal set for themselves, in words. */
fun ownWhat(one: HeadMonth.Own): String = when (one.what) {
    "leave" -> onLeave(one.leaveKind)
    "duty" -> say("On duty")
    "time" -> say("A time added: {0}", clock(one.at)) + (one.button?.let { ", " + madeName("button", it) } ?: "")
    "not_out" -> say("Did not go out at {0}", clock(one.at))
    else -> say("The times of the day")
}

/** "7 Jan", or "7 Jan to 10 Jan". */
fun ownDays(one: HeadMonth.Own): String = if (one.from == one.to) briefDay(one.from) else say("{0} to {1}", briefDay(one.from), briefDay(one.to))

fun monthPdf(all: HeadMonth, college: String, logo: ByteArray?, tasks: HeadTaskMonth? = null): ByteArray {
    val book = Pages(say("Staff attendance") + ", " + monthName(all.month))
    book.head(college, say("Staff attendance"), listOf(Portfolio.Fact(say("Month"), monthName(all.month)), Portfolio.Fact(say("Counted up to"), shortDate(all.to))), logo)
    book.table(listOf(118f, 66f) + List(7) { (ROOM - 184f) / 7 }, headers(), all.people.map { p -> listOf(p.name, p.post) + numbers(p).map { digits("$it") } }, 1)
    book.gap(10f)
    book.table(listOf(150f) + List(5) { (ROOM - 150f) / 5 }, hourHeaders(), all.people.map { listOf(it.name, span(it.insideMin), span(it.outsideMin), digits("${it.outs}"), digits("${it.early}"), digits("${it.noOut}")) }, -1)
    if (tasks != null && tasks.people.isNotEmpty()) {
        book.gap(10f)
        book.table(listOf(150f) + List(4) { (ROOM - 150f) / 4 }, taskHeaders(), tasks.people.map { listOf(it.name) + listOf(it.given, it.onTime, it.late, it.notYet).map { n -> digits("$n") } }, -1)
    }
    if (all.self.isNotEmpty()) {
        book.gap(14f)
        book.table(listOf(92f, 118f, 150f, ROOM - 360f), listOf(say("By themselves"), say("Name"), say("What"), say("Why")), all.self.map { listOf(ownDays(it), it.name, ownWhat(it), it.why) }, -1)
    }
    return book.done()
}

/** The month's totals, every time in and out, the leave of its year, the tasks when there are any, and what the principal set for themselves. */
fun monthSheet(all: HeadMonth, times: HeadTimes, leaves: HeadLeaves, tasks: HeadTaskMonth? = null): ByteArray = excel(
    listOfNotNull(
        "Month" to listOf(headers() + listOf(say("Absent, with leave"), say("Hours inside"), say("Hours outside"), say("Times out"), say("Left early"), say("No leaving"))) +
            all.people.map { listOf(it.name, it.post) + numbers(it) + listOf(it.absent + it.leave, hours(it.insideMin), hours(it.outsideMin), it.outs, it.early, it.noOut) },
        "In and out" to listOf(listOf(say("Day"), say("Name"), say("Time"), say("What"), say("How it is known"), say("Why"))) +
            times.times.map { listOf(it.day, it.name, it.at, kindName(it.kind), madeName(it.made, it.button, it.bySelf), it.why.orEmpty()) },
        "Leave ${leaves.year}" to listOf(listOf(say("Name"), say("Post")) + listOf(say("Casual"), say("Medical")).flatMap { listOf(say("{0}, a year", it), say("{0}, taken", it), say("{0}, left", it)) }) +
            leaves.people.map { listOf(it.name, it.post) + listOf(it.casual, it.medical).flatMap { q -> listOf(q.due ?: "", q.taken, q.left ?: "") } },
        tasks?.people?.takeIf { it.isNotEmpty() }?.let { people -> "Tasks" to listOf(taskHeaders()) + people.map { listOf(it.name, it.given, it.onTime, it.late, it.notYet) } },
        all.self.takeIf { it.isNotEmpty() }?.let { own -> "By themselves" to listOf(ownHeaders()) + own.map { listOf(if (it.from == it.to) it.from else say("{0} to {1}", it.from, it.to), it.name, ownWhat(it), it.why) } },
    ),
)

/** "going-out-2026-12.pdf". */
fun outsFile(all: HeadOutMonth, ending: String) = "going-out-${all.month.take(7)}.$ending"

private fun outHeaders(time: String) = listOf(say("Name"), say("Times out"), time, say("Late back"), say("No reason"))

/** What was said of a going out: until when, and why it took longer. */
private fun toldOf(one: Outing) = listOfNotNull(
    whyOf(one.reason, one.note).ifEmpty { say("No reason") },
    if (one.notBack) say("Not back today") else one.until?.let { say("Back by {0}", clock(it)) },
    one.lateMin?.let { listOf(say("{0} late", span(it)), whyOf(one.lateReason, one.lateNote)).filter { t -> t.isNotEmpty() }.joinToString(": ") },
).joinToString(". ")

fun outsPdf(all: HeadOutMonth, college: String, logo: ByteArray?): ByteArray {
    val book = Pages(say("Going out") + ", " + monthName(all.month))
    book.head(college, say("Going out"), listOf(Portfolio.Fact(say("Month"), monthName(all.month)), Portfolio.Fact(say("Times out"), digits("${all.outings.size}"))), logo)
    book.table(listOf(ROOM / 2, ROOM / 4, ROOM / 4), listOf(say("Why"), say("Times out"), say("Time")), all.reasons.map { listOf(it.reason?.let { r -> say(r) } ?: say("No reason"), digits("${it.times}"), span(it.min)) }, -1)
    book.gap(10f)
    book.table(listOf(150f) + List(4) { (ROOM - 150f) / 4 }, outHeaders(say("Time")), all.people.map { listOf(it.name, digits("${it.times}"), span(it.min), digits("${it.late}"), digits("${it.none}")) }, -1)
    book.gap(10f)
    book.table(listOf(62f, 110f, 56f, 56f, ROOM - 284f), listOf(say("Day"), say("Name"), say("Out"), say("Back"), say("Why")), all.outings.map { listOf(shortDate(it.day), it.name, clock(it.out), it.back?.let(::clock) ?: "–", toldOf(it)) }, 0)
    return book.done()
}

fun outsSheet(all: HeadOutMonth): ByteArray = excel(
    listOf(
        "People" to listOf(outHeaders(say("Hours out"))) + all.people.map { listOf(it.name, it.times, hours(it.min), it.late, it.none) },
        "Reasons" to listOf(listOf(say("Why"), say("Times out"), say("Hours out"))) + all.reasons.map { listOf(it.reason?.let { r -> say(r) } ?: say("No reason"), it.times, hours(it.min)) },
        "Every time" to listOf(listOf(say("Name"), say("Day"), say("Out"), say("Back"), say("Minutes out"), say("Why"), say("Back by"), say("More time"), say("Minutes late"), say("Why it took longer"))) +
            all.outings.map { listOf(it.name, it.day, it.out, it.back.orEmpty(), it.min, whyOf(it.reason, it.note), if (it.notBack) say("Not back today") else it.until.orEmpty(), it.more, it.lateMin ?: 0, whyOf(it.lateReason, it.lateNote)) },
    ),
)

/** 412 minutes: 6.87 hours, to be added up in Excel. */
private fun hours(minutes: Int): Double = Math.round(minutes / 0.6) / 100.0

fun kindName(kind: String): String = when (kind) {
    "came" -> say("Came")
    "out" -> say("Went out")
    "back" -> say("Came back")
    "left" -> say("Left")
    else -> say("Seen")
}

fun madeName(made: String, button: String?, self: Boolean = false): String = when {
    self -> say("By themselves")
    made == "principal" -> say("Added by the principal")
    button == "in" -> say("Check In")
    button == "out" -> say("Check Out")
    button == "break_out" -> say("Break Out")
    button == "break_in" -> say("Break In")
    else -> say("No button pressed")
}

/** The smallest .xlsx that Excel and Google Sheets open: sheets of texts and numbers by their names, the first row bold. */
fun excel(sheets: List<Pair<String, List<List<Any>>>>): ByteArray {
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
    fun sheet(rows: List<List<Any>>) = buildString {
        append(head).append("""<worksheet xmlns="$main"><cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="16" width="13" customWidth="1"/></cols><sheetData>""")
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
        "[Content_Types].xml" to """$head<Types xmlns="$pack/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="$type.sheet.main+xml"/>${sheets.indices.joinToString("") { """<Override PartName="/xl/worksheets/sheet${it + 1}.xml" ContentType="$type.worksheet+xml"/>""" }}<Override PartName="/xl/styles.xml" ContentType="$type.styles+xml"/></Types>""",
        "_rels/.rels" to """$head<Relationships xmlns="$pack/relationships"><Relationship Id="rId1" Type="$doc/officeDocument" Target="xl/workbook.xml"/></Relationships>""",
        "xl/workbook.xml" to """$head<workbook xmlns="$main" xmlns:r="$doc"><sheets>${sheets.mapIndexed { i, (name, _) -> """<sheet name="$name" sheetId="${i + 1}" r:id="rId${i + 1}"/>""" }.joinToString("")}</sheets></workbook>""",
        "xl/_rels/workbook.xml.rels" to """$head<Relationships xmlns="$pack/relationships">${sheets.indices.joinToString("") { """<Relationship Id="rId${it + 1}" Type="$doc/worksheet" Target="worksheets/sheet${it + 1}.xml"/>""" }}<Relationship Id="rId${sheets.size + 1}" Type="$doc/styles" Target="styles.xml"/></Relationships>""",
        "xl/styles.xml" to """$head<styleSheet xmlns="$main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>""",
    ) + sheets.mapIndexed { i, (_, rows) -> "xl/worksheets/sheet${i + 1}.xml" to sheet(rows) }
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
