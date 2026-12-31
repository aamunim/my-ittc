package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.ASK_SETTINGS
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadSettings
import bd.edu.ittc.my.head.Hours
import bd.edu.ittc.my.head.WEEK_FROM_SATURDAY
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.weekday
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The office time of each day of the week.

internal fun hoursOf(day: Hours.Day): String = "${clock(day.starts)} – ${clock(day.ends)}"

/** "Sunday – Thursday": days that follow each other. */
internal fun daysOf(days: List<Int>): String = if (days.size == 1) weekday(days[0]) else "${weekday(days.first())} – ${weekday(days.last())}"

internal fun weekBody(to: Hours): JsonObject {
    val days = List(7) { to.of(it) }
    return JsonObject(
        mapOf(
            "starts" to JsonArray(days.map { JsonPrimitive(it.starts) }), "ends" to JsonArray(days.map { JsonPrimitive(it.ends) }),
            "late_after" to JsonPrimitive(to.lateAfter), "weekly_off" to JsonArray(to.weeklyOff.map { JsonPrimitive(it) }),
        ),
    )
}

@Composable
internal fun WeekPage(desk: HeadDesk) {
    val got = answer(desk, ASK_SETTINGS)
    val hours = (got.data as? HeadSettings)?.hours
    val busy by desk.busy.collectAsStateWithLifecycle()
    var problem by remember { mutableStateOf<String?>(null) }
    var open by rememberSaveable { mutableStateOf<Int?>(null) }
    val again = { desk.load(ASK_SETTINGS) }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Office hours"), onBack = desk::back)
        HeadBody(got, again) {
            if (hours == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                Card(Modifier.alpha(if (busy) 0.6f else 1f), padding = 0) {
                    WEEK_FROM_SATURDAY.forEachIndexed { i, day ->
                        if (i > 0) Rule()
                        SettingRow(weekday(day), if (day in hours.weeklyOff) say("Holiday") else hoursOf(hours.of(day))) { if (!busy) open = day }
                    }
                }
                ErrorText(problem)
                Text(say("Every day can have its own time. A change counts from today; the days before keep theirs."), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 9.dp))
                open?.let { day ->
                    DayDialog(hours, day, { open = null }) {
                        open = null
                        problem = null
                        desk.send("save-week", weekBody(it), { why -> problem = why }, again)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayDialog(hours: Hours, day: Int, onClose: () -> Unit, onSave: (Hours) -> Unit) {
    val c = MaterialTheme.colorScheme
    val was = hours.of(day)
    var working by rememberSaveable { mutableStateOf(day !in hours.weeklyOff) }
    var starts by rememberSaveable { mutableStateOf(was.starts) }
    var ends by rememberSaveable { mutableStateOf(was.ends) }
    var also by rememberSaveable { mutableStateOf(listOf<Int>()) }
    var picking by rememberSaveable { mutableStateOf("") }
    val to = hours.with(day, Hours.Day(starts, ends), working, also.toSet())
    val wrong = if (working && ends <= starts) say("The office has to end after it starts.") else if (to.weeklyOff.size > 6) say("One day of the week has to be open.") else null
    Dialog(onClose) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(c.surface).verticalScroll(rememberScrollState()).padding(vertical = 18.dp)) {
            Text(weekday(day), color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, modifier = Modifier.padding(horizontal = 20.dp).padding(bottom = 6.dp).semantics { heading() })
            Box(Modifier.padding(horizontal = 20.dp)) { Turn(say("The office is open"), null, working) { working = it } }
            if (working) {
                Box(Modifier.padding(horizontal = 6.dp)) { SettingRow(say("Starts"), clock(starts)) { picking = "starts" } }
                Box(Modifier.padding(horizontal = 6.dp)) { SettingRow(say("Ends"), clock(ends)) { picking = "ends" } }
            }
            Text(say("The same for these days too"), color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, modifier = Modifier.padding(horizontal = 20.dp).padding(top = 12.dp, bottom = 9.dp))
            FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                (WEEK_FROM_SATURDAY - day).forEach { one -> Chip(weekday(one), one in also) { also = if (one in also) also - one else also + one } }
            }
            if (wrong != null) Box(Modifier.padding(horizontal = 20.dp).padding(top = 12.dp)) { ErrorText(wrong) }
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp).padding(top = 12.dp), horizontalArrangement = Arrangement.End) {
                LinkButton(say("Cancel"), onClose, muted = true)
                LinkButton(say("Save"), { onSave(to) }, enabled = wrong == null)
            }
        }
    }
    if (picking.isNotEmpty()) {
        ClockDialog(timeOf(if (picking == "starts") starts else ends), { picking = "" }) {
            if (picking == "starts") starts = it else ends = it
            picking = ""
        }
    }
}
