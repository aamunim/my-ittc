package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.Look
import bd.edu.ittc.my.head.arrivals
import bd.edu.ittc.my.head.stretches
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.say

// The pictures of staff attendance: the day as a board of people, a month as a line, one's own day as a bar.

/** A colour and the one of the letters on it. */
internal class Fill(val ground: Color, val ink: Color)

internal val LateFill = Fill(Color(0xFFFFC24D), Color(0xFF3D2600))
internal val OutFill = Fill(Color(0xFF6B3E92), Color.White)
internal val GoneFill = Fill(Color(0xFF4B6478), Color.White)
internal val HereFill = Fill(Blue, Color.White)
internal val DutyFill = Fill(Good, Color.White)
internal val AbsentFill = Fill(Bad, Color.White)
internal val LeaveFill = Fill(Color(0xFFB9C8D5), Ink)

/** The colour of how a day went; null for one that says nothing. */
internal fun fillOf(status: String?): Fill? = when (status) {
    "on_time" -> HereFill
    "late" -> LateFill
    "absent" -> AbsentFill
    "leave" -> LeaveFill
    "duty" -> DutyFill
    else -> null
}

/** Of today: where they are now ([state]) goes before how they came. Null: not here, without a word. */
internal fun fillNow(status: String, state: String?, came: String?): Fill? = when {
    state == "out" -> OutFill
    state == "left" -> GoneFill
    status == "absent" || status == "waiting" -> null
    status == "off" && came != null -> HereFill
    else -> fillOf(status) ?: LeaveFill
}

private fun fillOf(one: HeadDay.Row) = fillNow(one.status, one.state, one.came)

/** A dashed edge: a place that is empty. */
private fun Modifier.dashed(colour: Color, round: Float) = drawBehind {
    val line = 2.dp.toPx()
    drawRoundRect(
        colour, Offset(line / 2, line / 2), Size(size.width - line, size.height - line), CornerRadius(round.dp.toPx()),
        style = Stroke(line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))),
    )
}

/** A person as a square with their letters; [fill] null: a dashed edge. */
@Composable
internal fun Face(name: String, fill: Fill?, modifier: Modifier = Modifier.size(44.dp), letters: Int = 15) {
    val c = MaterialTheme.colorScheme
    val large = LocalDensity.current.fontScale.coerceAtLeast(1f)
    Box(modifier.clip(RoundedCornerShape(13.dp)).then(if (fill == null) Modifier.dashed(c.error, 12f) else Modifier.background(fill.ground)), contentAlignment = Alignment.Center) {
        // They stay inside the square, also with large letters.
        Text(initials(name), color = fill?.ink ?: c.error, fontWeight = FontWeight.Bold, fontSize = (letters / large).sp, maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
    }
}

@Composable
internal fun Face(one: HeadDay.Row, modifier: Modifier = Modifier.size(44.dp), letters: Int = 15) = Face(one.name, fillOf(one), modifier, letters)

private const val STACK = 6

/** Everyone who is due: those who came over the time they came at, the others at the end. */
@Composable
internal fun Board(day: HeadDay, about: (HeadDay.Row) -> String, onOpen: (HeadDay.Row) -> Unit) {
    val c = MaterialTheme.colorScheme
    val all = arrivals(day)
    val rest = day.away + day.missing
    val most = maxOf(all.columns.maxOf { it.people.size }, all.untimed.size, rest.size, 1)
    // More than fit with their letters: small squares, some beside each other.
    val small = most > STACK
    val across = if (most <= 45) 3 else 4
    val high = if (small) ((most + across - 1) / across * 14).coerceAtLeast(60) else most.coerceAtLeast(2) * 43
    @Composable
    fun Stack(people: List<HeadDay.Row>, modifier: Modifier) = Column(modifier.fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(if (small) 3.dp else 5.dp, Alignment.Bottom), horizontalAlignment = Alignment.CenterHorizontally) {
        if (small) {
            people.asReversed().chunked(across).asReversed().forEach { line ->
                Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    line.forEach { one ->
                        val fill = fillOf(one)
                        Box(Modifier.size(11.dp).clip(RoundedCornerShape(3.dp)).then(if (fill == null) Modifier.border(1.5.dp, c.error, RoundedCornerShape(3.dp)) else Modifier.background(fill.ground)).then(if (one.id == day.me) Modifier.border(2.dp, c.onSurface, RoundedCornerShape(3.dp)) else Modifier))
                    }
                }
            }
        } else {
            // The principal's own has an edge.
            people.asReversed().forEach { one -> Face(one, Modifier.widthIn(max = 38.dp).fillMaxWidth().aspectRatio(1f).then(if (one.id == day.me) Modifier.border(3.dp, c.onSurface, RoundedCornerShape(13.dp)) else Modifier).clickable(role = Role.Button) { onOpen(one) }.semantics { contentDescription = about(one) }, 13) }
        }
    }
    val dash = c.outline
    Column {
        Row(Modifier.fillMaxWidth().height(high.dp).then(if (small) Modifier.clearAndSetSemantics {} else Modifier), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            all.columns.forEach { column ->
                Stack(
                    column.people,
                    Modifier.weight(1f).then(
                        if (column.first) Modifier.drawBehind { drawLine(dash, Offset(-2.dp.toPx(), 0f), Offset(-2.dp.toPx(), size.height), 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))) } else Modifier,
                    ),
                )
            }
            if (all.untimed.isNotEmpty()) Stack(all.untimed, Modifier.weight(1f))
            if (rest.isNotEmpty()) Stack(rest, Modifier.weight(1.15f).clip(RoundedCornerShape(12.dp)).background(c.surfaceVariant).padding(horizontal = 2.dp))
        }
        Row(Modifier.fillMaxWidth().padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            @Composable
            fun Under(text: String, modifier: Modifier, ink: Color = c.onSurfaceVariant, bold: Boolean = false) =
                Fitting(text, TextStyle(color = ink, fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center), 1, 8, 12, modifier)
            all.columns.forEach { Under(digits("${(it.from / 60 + 35) % 12 + 1}:${"${it.from.mod(60)}".padStart(2, '0')}"), Modifier.weight(1f), if (it.first) c.onSurface else c.onSurfaceVariant, it.first) }
            if (all.untimed.isNotEmpty()) Under(say("Present"), Modifier.weight(1f))
            if (rest.isNotEmpty()) Under(say("Not in"), Modifier.weight(1.15f), if (day.missing.isEmpty()) c.onSurfaceVariant else c.error, true)
        }
    }
}

/** What the colours are, with how many of each; [fill] null: the dashed one. */
internal class Kind(val fill: Fill?, val name: String, val many: Int? = null)

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Key(kinds: List<Kind>, modifier: Modifier = Modifier) = FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    val c = MaterialTheme.colorScheme
    kinds.forEach { kind ->
        Row(Modifier.semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(12.dp).clip(RoundedCornerShape(4.dp)).then(if (kind.fill == null) Modifier.border(1.5.dp, c.error, RoundedCornerShape(4.dp)) else Modifier.background(kind.fill.ground)))
            if (kind.many != null) Text(digits("${kind.many}"), fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
            Text(kind.name, color = c.onSurfaceVariant, fontSize = 13.5.sp)
        }
    }
}

/** The days of a month beside each other, those of [shown], a letter of [line] for each. */
@Composable
internal fun MonthLine(line: String, shown: List<Int>, modifier: Modifier = Modifier) = Row(modifier.fillMaxWidth().height(18.dp).clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
    val none = MaterialTheme.colorScheme.outlineVariant
    shown.forEach { i ->
        val fill = when (line.getOrElse(i) { '-' }) {
            'o' -> HereFill
            'l' -> LateFill
            'a' -> AbsentFill
            'v' -> LeaveFill
            'd' -> DutyFill
            else -> null
        }
        Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(2.dp)).background(fill?.ground ?: none.copy(alpha = 0.5f)))
    }
}

/** One's own day on a dark ground, from the office's start to its end: inside, and out. */
@Composable
internal fun DayBar(times: List<Look>, now: String?, starts: String, ends: String) {
    val parts = stretches(times, now).ifEmpty { return }
    fun at(time: String) = time.take(2).toInt() * 60 + time.substring(3, 5).toInt()
    val from = minOf(at(starts), parts.first().from)
    val to = maxOf(at(ends), parts.last().to).coerceAtLeast(from + 1)
    Column(Modifier.padding(top = 8.dp).clearAndSetSemantics {}) {
        Box(
            Modifier.fillMaxWidth().height(30.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFF1C425F)).drawBehind {
                parts.forEach {
                    val x = size.width * (it.from - from) / (to - from)
                    drawRect(if (it.out) Color.White.copy(alpha = 0.28f) else Color(0xFF4DA8E8), Offset(x, 0f), Size(size.width * (it.to - it.from) / (to - from), size.height))
                }
            },
        )
        Row(Modifier.padding(top = 5.dp)) {
            fun words(minute: Int) = clock("${"${minute / 60}".padStart(2, '0')}:${"${minute % 60}".padStart(2, '0')}")
            Text(words(from), color = Color(0xFFC9DDED), fontSize = 12.5.sp)
            Spacer(Modifier.weight(1f))
            Text(words(to), color = Color(0xFFC9DDED), fontSize = 12.5.sp)
        }
    }
}

/** One of a few views of the same, side by side. */
@Composable
internal fun Segments(all: List<Pair<String, String>>, on: String, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(c.outlineVariant).padding(4.dp).selectableGroup()) {
        all.forEach { (key, name) ->
            Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(if (on == key) c.surface else Color.Transparent).selectable(on == key, role = Role.Tab) { onPick(key) }.padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                Text(name, color = if (on == key) c.onSurface else c.onSurfaceVariant, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** An icon over its word: one of a few things to do with a person. */
@Composable
internal fun Tile(icon: ImageVector, text: String, modifier: Modifier = Modifier, strong: Boolean = false, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ink = if (strong) c.onPrimary else c.onPrimaryContainer
    Column(
        modifier.clip(RoundedCornerShape(16.dp)).background(if (strong) c.primary else c.primaryContainer).clickable(role = Role.Button, onClick = onClick).heightIn(min = 66.dp).padding(horizontal = 6.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = ink)
        Text(text, color = ink, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, textAlign = TextAlign.Center)
    }
}

/** A number and what it is. */
@Composable
internal fun Fact(value: String, name: String, modifier: Modifier = Modifier) = Card(modifier) {
    Text(value, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 25.sp)
    Text(name, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
}

/** The buttons that stay at the foot of a page. */
@Composable
internal fun Under(content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().background(c.surface)) {
        Rule()
        content()
    }
}

/** An icon and a word on a soft button in a row of a list. */
@Composable
internal fun SmallButton(icon: ImageVector, text: String, label: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp)).background(c.primaryContainer).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 14.dp).clearAndSetSemantics { contentDescription = label },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Icon(icon, contentDescription = null, Modifier.size(18.dp), tint = c.onPrimaryContainer)
        Text(text, color = c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
}
