package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.head.HeadCount
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadLeave
import bd.edu.ittc.my.head.HeadLeaves
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.Quota
import bd.edu.ittc.my.head.askCount
import bd.edu.ittc.my.head.askLeave
import bd.edu.ittc.my.head.askLeaves
import bd.edu.ittc.my.head.askMyCount
import bd.edu.ittc.my.head.body
import bd.edu.ittc.my.head.leaveName
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.say
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Staff leave, for the principal: what is left of each kind, one person's year, giving leave, and the days a year.

@Composable
internal fun leaveInk(kind: String): Color = if (kind == "medical") (if (isSystemInDarkTheme()) Color(0xFF6FD3CB) else Color(0xFF0B7A75)) else MaterialTheme.colorScheme.primary

private fun today(): LocalDate = LocalDate.now(ZoneId.of("Asia/Dhaka"))

/** "‹ 2026 ›": from when staff could first be there to the year after this one. */
@Composable
internal fun YearTurner(year: Int, now: Int, onTurn: (Int) -> Unit) = Turner(
    digits("$year"), say("The year before"), say("The next year"), if (year > 2020) ({ onTurn(year - 1) }) else null, if (year <= now) ({ onTurn(year + 1) }) else null,
)

// Everyone.

@Composable
internal fun LeavePage(desk: HeadDesk, page: HeadPage.Leave) {
    val year = page.year ?: remember { today().year }
    val ask = askLeaves(year)
    val got = answer(desk, ask)
    val all = got.data as? HeadLeaves
    var choosing by rememberSaveable { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Leave"), say("Days left of each kind"), onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (all == null) return@HeadBody
            Part {
                if (all.asks.isNotEmpty()) {
                    AskedFor(desk, all.asks, say("Asked for")) { desk.load(ask) }
                    Spacer(Modifier.height(22.dp))
                }
                YearTurner(year, all.today.take(4).toInt()) { desk.swap(HeadPage.Leave(it)) }
                Spacer(Modifier.height(14.dp))
                if (all.people.isEmpty()) return@Part Nothing(say("Nobody is on the list in this year."), AppIcons.Person)
                if (all.casual == null || all.medical == null) {
                    Card(padding = 0) { SettingRow(say("Say how many days of leave a year each has")) { desk.go(HeadPage.LeaveRules(year)) } }
                    Spacer(Modifier.height(14.dp))
                }
                Card(padding = 0) {
                    Row(Modifier.padding(horizontal = 14.dp, vertical = 11.dp)) {
                        listOf(say("Name") to 1.9f, say("Casual") to 1f, say("Medical") to 1f).forEach { (name, wide) ->
                            Text(name, color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp, modifier = Modifier.weight(wide))
                        }
                    }
                    all.people.forEach { one ->
                        Rule()
                        Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { desk.go(HeadPage.OneLeave(one.id, one.name, year)) }.heightIn(min = 48.dp).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(one.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1.9f).padding(end = 6.dp))
                            Left(one.casual, "casual", Modifier.weight(1f))
                            Left(one.medical, "medical", Modifier.weight(1f))
                        }
                    }
                }
                SoftButton(say("Give leave"), Modifier.padding(top = 14.dp).fillMaxWidth(), strong = true) { choosing = true }
                Text(say("Holidays use up no leave."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }
    if (choosing && all != null) ListOf(say("Give leave"), all.people.filter { it.toDay == null || it.toDay >= all.today }.map { listOf(it.id, it.name) }, null, { choosing = false }) { id ->
        choosing = false
        desk.go(HeadPage.Correct(id, all.people.first { it.id == id }.name, firstDay(year, all.today), leaveOnly = true))
    }
}

/** Where leave for [year] begins to be chosen: today, or the first day of another year. */
private fun firstDay(year: Int, today: String) = if (today.startsWith("$year")) today else "$year-01-01"

/** "7 of 10"; how many were taken when it is not said how many there are. */
@Composable
private fun Left(quota: Quota, kind: String, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    val left = quota.left
    val words = when {
        left == null -> say("{0} taken", quota.taken)
        left < 0 -> say("{0} too many", -left)
        else -> digits("$left") + " " + say("of {0}", quota.due ?: 0)
    }
    val number = digits("${if (left == null) quota.taken else if (left < 0) -left else left}")
    val at = words.indexOf(number)
    val ink = if (left != null && left <= 0) c.error else leaveInk(kind)
    Text(
        buildAnnotatedString {
            append(words)
            if (at >= 0) addStyle(SpanStyle(color = ink, fontWeight = FontWeight.Bold, fontSize = 15.sp), at, at + number.length)
        },
        color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = modifier.semantics { contentDescription = leaveName(kind) + ", " + words },
    )
}

// One person's year.

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OneLeavePage(desk: HeadDesk, page: HeadPage.OneLeave) {
    val ask = askLeave(page.id, page.year)
    val got = answer(desk, ask)
    val one = got.data as? HeadLeave
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(page.name, one?.person?.post?.takeIf { it.isNotEmpty() }, onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (one == null) return@HeadBody
            Part {
                YearTurner(page.year, one.today.take(4).toInt()) { desk.swap(page.copy(year = it)) }
                Spacer(Modifier.height(14.dp))
                Card {
                    Meter(one.casual, "casual")
                    Spacer(Modifier.height(20.dp))
                    Meter(one.medical, "medical")
                }
                Heading(say("Not at work this year"))
                Card {
                    Row {
                        listOf(
                            Triple(one.absent + one.leave, say("Absent in all"), c.onSurface), Triple(one.leave, say("On leave"), c.primary), Triple(one.absent, say("Without leave"), c.error),
                        ).forEach { (many, name, ink) ->
                            Column(Modifier.weight(1f)) {
                                Text(digits("$many"), color = if (many == 0) c.onSurfaceVariant else ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, lineHeight = 28.sp)
                                Text(name, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 16.sp)
                            }
                        }
                    }
                }
                Heading(say("Leave taken"))
                LeavesTaken(one.leaves, one.casual.before, one.medical.before)
                if (one.person.toDay == null || one.person.toDay >= one.today) SoftButton(say("Give leave"), Modifier.padding(top = 14.dp).fillMaxWidth(), strong = true) {
                    desk.go(HeadPage.Correct(page.id, page.name, firstDay(page.year, one.today), leaveOnly = true))
                }
                if (one.leaves.isNotEmpty()) Text(say("To take a day of leave back, open that day in the month."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                Box(Modifier.padding(top = 14.dp)) {
                    Card(padding = 0) {
                        SettingRow(say("Their own number of days")) { desk.go(HeadPage.LeaveOf(page.id, page.name, page.year)) }
                        if (one.leaves.isNotEmpty()) {
                            Rule()
                            SettingRow(say("Month by month")) { desk.go(HeadPage.One(page.id, page.name, one.leaves.first().from.take(8) + "01")) }
                        }
                    }
                }
            }
        }
    }
}

/** [casual], [medical]: days taken before the app was in use. */
@Composable
internal fun LeavesTaken(leaves: List<HeadLeave.Given>, casual: Int, medical: Int) {
    val before = listOf("casual" to casual, "medical" to medical).filter { it.second > 0 }
    if (leaves.isEmpty() && before.isEmpty()) return Nothing(say("None in this year."), AppIcons.Sun)
    Card(padding = 0) {
        leaves.forEachIndexed { i, leave ->
            if (i > 0) Rule()
            LeaveRow(daysOf(leave.from, leave.to), leave.why, leave.days, leave.kind)
        }
        before.forEachIndexed { i, (kind, days) ->
            if (i > 0 || leaves.isNotEmpty()) Rule()
            LeaveRow(say("Before the app was in use"), "", days, kind)
        }
    }
}

@Composable
private fun LeaveRow(days: String, why: String, many: Int, kind: String) = Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
    Column(Modifier.weight(1f)) {
        Text(days, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp)
        if (why.isNotEmpty()) Text(why, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
    }
    val ink = leaveInk(kind)
    Text(if (kind == "medical") say("{0} medical", many) else say("{0} casual", many), color = ink, fontWeight = FontWeight.Bold, fontSize = 12.5.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(ink.copy(alpha = 0.12f)).padding(horizontal = 9.dp, vertical = 4.dp))
}

/** What is left of one kind, as a bar with a piece for each day. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Meter(quota: Quota, kind: String) {
    val c = MaterialTheme.colorScheme
    val ink = leaveInk(kind)
    val left = quota.left
    val due = quota.due
    Column {
        // With large letters the number goes under the name.
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(leaveName(kind), fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(end = 10.dp).align(Alignment.CenterVertically))
            if (left != null) Text(
                if (left < 0) say("{0} too many", -left) else if (left == 1) say("1 day left") else say("{0} days left", left),
                color = if (left <= 0) c.error else ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp,
            )
        }
        if (due != null && due > 0) Row(Modifier.padding(vertical = 8.dp).fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(if (due > 20) 0.dp else 3.dp)) {
            val taken = quota.taken.coerceAtMost(due)
            if (due > 20) {
                if (taken > 0) Box(Modifier.weight(taken.toFloat()).height(11.dp).clip(RoundedCornerShape(3.dp)).background(ink))
                if (taken < due) Box(Modifier.weight((due - taken).toFloat()).height(11.dp).clip(RoundedCornerShape(3.dp)).background(c.outlineVariant))
            } else {
                repeat(due) { Box(Modifier.weight(1f).height(11.dp).clip(RoundedCornerShape(3.dp)).background(if (it < taken) ink else c.outlineVariant)) }
            }
        }
        Row {
            Text(say("{0} taken", quota.taken), color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Text(if (due == null) say("Not said how many a year") else say("{0} a year", due), color = c.onSurfaceVariant, fontSize = 13.sp, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
        }
    }
}

// Leave, or outside duty.

@Composable
internal fun CorrectPage(desk: HeadDesk, page: HeadPage.Correct) = DaysPage(desk, if (page.self) say("Give myself leave") else if (page.leaveOnly) say("Give leave") else say("Leave or duty"), page.name, page.id, page.day, !page.leaveOnly, page.self)

/** One of the staff asks for leave. */
@Composable
internal fun AskLeavePage(desk: HeadDesk, page: HeadPage.AskLeave) = DaysPage(desk, say("Ask for leave"), null, null, page.today, false)

/** Days, their kind and why. [id] null: one's own, to be asked for. */
@Composable
private fun DaysPage(desk: HeadDesk, title: String, name: String?, id: String?, day: String, dutyToo: Boolean, self: Boolean = false) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var kind by rememberSaveable { mutableStateOf("casual") }
    var from by rememberSaveable { mutableStateOf(day) }
    var to by rememberSaveable { mutableStateOf(day) }
    var why by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val duty = kind == "duty"
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(title, name, onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Choice(say("Kind"), listOfNotNull(listOf("casual", leaveName("casual")), listOf("medical", leaveName("medical")), listOf("duty", say("Duty")).takeIf { dutyToo }), kind) {
                kind = it
                problem = null
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.weight(1f)) {
                    DayField(say("First day"), from, {
                        from = it
                        if (to < it) to = it
                        problem = null
                    })
                }
                Box(Modifier.weight(1f)) {
                    DayField(say("Last day"), to, {
                        to = it
                        if (from > it) from = it
                        problem = null
                    })
                }
            }
            if (!duty) Counted(desk, id, from, to, kind)
            Words(say("Why"), why, { why = it }, most = 200, single = true)
            if (self) Text(say("It counts at once, nobody has to allow it. The month's report says: by themselves."), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            ErrorText(problem)
            if (id == null) MainButton(say("Send to the principal"), {
                problem = if (why.isBlank()) say("Write why.") else null
                if (problem == null) desk.send("my-ask", body("from" to from, "to" to to, "leave_kind" to kind, "why" to why.trim()), { problem = it }, desk::back)
            }, busy = busy, icon = AppIcons.Check) else MainButton(say("Save"), {
                problem = if (why.isBlank()) say("Write why.") else null
                if (problem == null) desk.send(
                    "mark",
                    body("person" to id, "from" to from, "to" to to, "kind" to if (duty) "duty" else "leave", "came" to null, "went" to null, "why" to why.trim(), "leave_kind" to kind.takeIf { !duty }),
                    { problem = it }, desk::back,
                )
            }, busy = busy, icon = AppIcons.Check)
        }
    }
}

/** What the chosen days would use up, before they are saved. */
@Composable
private fun Counted(desk: HeadDesk, id: String?, from: String, to: String, kind: String) {
    val got = answer(desk, if (id == null) askMyCount(from, to, kind) else askCount(id, from, to, kind))
    var last by remember { mutableStateOf<HeadCount?>(null) }
    (got.data as? HeadCount)?.let { last = it }
    if (got.error != null) return ErrorText(got.error)
    val count = last ?: return
    val c = MaterialTheme.colorScheme
    Card(Modifier.alpha(if (got.data == null) 0.5f else 1f)) {
        val many = count.days.size
        Text(if (many == 0) say("No day is counted") else if (many == 1) say("1 day is counted") else say("{0} days are counted", many), fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 23.sp)
        val named = when {
            many in 1..5 -> count.days.joinToString(", ") { briefDay(it) }
            many > 5 -> say("{0} to {1}", briefDay(count.days.first()), briefDay(count.days.last()))
            else -> null
        }
        val off = when {
            count.off.isEmpty() -> null
            count.off.size <= 3 -> say("Holiday: {0}", count.off.joinToString(", ") { briefDay(it.day) + if (it.title == "Weekly holiday") "" else " (${it.title})" })
            else -> say("{0} holidays are left out", count.off.size)
        }
        listOfNotNull(named, off).forEach { Text(it, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 4.dp)) }
        count.years.forEach { one ->
            Spacer(Modifier.height(12.dp))
            Rule()
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                val due = one.due
                val then = (due ?: 0) - one.taken - one.days
                Text(if (due == null) say("{0} taken in {1}", leaveName(kind), one.year) else say("{0} left in {1}", leaveName(kind), one.year), fontSize = 14.5.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
                Text(
                    if (due == null) say("{0}, then {1}", one.taken, one.taken + one.days) else say("{0}, then {1}", (due - one.taken).coerceAtLeast(0), then.coerceAtLeast(0)),
                    color = if (due != null && then < 0) c.error else c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.sp,
                )
            }
            if (one.due != null && one.days + one.taken > one.due) Text(
                (one.days + one.taken - one.due).let { if (it == 1) if (id == null) say("That is 1 day more than there is.") else say("That is 1 day more than there is. It can still be saved.") else if (id == null) say("That is {0} days more than there are.", it) else say("That is {0} days more than there are. It can still be saved.", it) },
                color = c.error, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 6.dp),
            )
        }
    }
}

// How many days a year.

/** Up to three digits, "" for none. */
@Composable
private fun DaysField(label: String, value: String, modifier: Modifier, onChange: (String) -> Unit) = Box(modifier) {
    Words(label, value, { onChange(latinDigits(it).filter { d -> d in '0'..'9' }) }, most = 3, single = true, keyboard = KeyboardType.Number)
}

private fun number(text: String) = text.toIntOrNull()?.let { JsonPrimitive(it) } ?: JsonNull

private fun tooMany(vararg texts: String) = if (texts.any { (it.toIntOrNull() ?: 0) > 366 }) say("A year does not have so many days.") else null

@Composable
internal fun LeaveRulesPage(desk: HeadDesk, page: HeadPage.LeaveRules) {
    val year = page.year ?: remember { today().year }
    val ask = askLeaves(year)
    val got = answer(desk, ask)
    val all = got.data as? HeadLeaves
    val busy by desk.busy.collectAsStateWithLifecycle()
    var choosing by rememberSaveable { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("Leave a year"), onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (all == null) return@HeadBody
            Part {
                YearTurner(year, all.today.take(4).toInt()) { desk.swap(HeadPage.LeaveRules(it)) }
                Heading(say("For everyone"))
                var casual by rememberSaveable(year, all.casual) { mutableStateOf(all.casual?.toString().orEmpty()) }
                var medical by rememberSaveable(year, all.medical) { mutableStateOf(all.medical?.toString().orEmpty()) }
                var problem by remember(year) { mutableStateOf<String?>(null) }
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        DaysField(say("Casual, days"), casual, Modifier.weight(1f)) { casual = it }
                        DaysField(say("Medical, days"), medical, Modifier.weight(1f)) { medical = it }
                    }
                    Text(say("It counts from {0} on. The years before keep theirs.", year), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp)
                    ErrorText(problem)
                    val changed = casual.toIntOrNull() != all.casual || medical.toIntOrNull() != all.medical
                    MainButton(say("Save"), {
                        problem = tooMany(casual, medical)
                        if (problem == null) desk.send("save-leave", JsonObject(mapOf("year" to JsonPrimitive(year), "casual" to number(casual), "medical" to number(medical))), { problem = it }) { desk.load(ask) }
                    }, enabled = changed, busy = busy, icon = AppIcons.Check)
                }
                Heading(say("Another number, or taken before"))
                Text(say("For someone with a number of their own, or who had leave in this year before the app was in use."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(bottom = 10.dp))
                val own = all.people.mapNotNull { one ->
                    fun of(casual: Int?, medical: Int?) = listOfNotNull(casual?.let { say("{0} casual", it) }, medical?.let { say("{0} medical", it) }).joinToString(", ").ifEmpty { null }
                    val texts = listOfNotNull(of(one.casual.own, one.medical.own), of(one.casual.before.takeIf { it > 0 }, one.medical.before.takeIf { it > 0 })?.let { say("already taken: {0}", it) })
                    if (texts.isEmpty()) null else one to texts.joinToString("\n")
                }
                Card(padding = 0) {
                    own.forEach { (one, text) ->
                        SettingRow(one.name, text) { desk.go(HeadPage.LeaveOf(one.id, one.name, year)) }
                        Rule()
                    }
                    SettingRow(say("Add a person"), icon = AppIcons.Plus) { choosing = true }
                }
                Heading(say("Asking in the app"))
                var refused by remember { mutableStateOf<String?>(null) }
                Card(padding = 0) {
                    Box(Modifier.padding(horizontal = 14.dp)) {
                        Turn(say("Staff can ask for leave in the app"), say("Those who have a sign-in of their own"), all.staffAsk) {
                            refused = null
                            desk.send("save-leave-ask", JsonObject(mapOf("on" to JsonPrimitive(it))), { why -> refused = why }) { desk.load(ask) }
                        }
                    }
                }
                ErrorText(refused)
                Heading(say("How it counts"))
                Card {
                    listOf(say("A day of leave is a day absent too; the two are shown apart."), say("Holidays use up no leave.")).forEach { Text(it, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 21.sp) }
                }
            }
        }
    }
    if (choosing && all != null) ListOf(say("Add a person"), all.people.map { listOf(it.id, it.name) }, null, { choosing = false }) { id ->
        choosing = false
        desk.go(HeadPage.LeaveOf(id, all.people.first { it.id == id }.name, year))
    }
}

@Composable
internal fun LeaveOfPage(desk: HeadDesk, page: HeadPage.LeaveOf) {
    val ask = askLeave(page.id, page.year)
    val got = answer(desk, ask)
    val one = got.data as? HeadLeave
    val busy by desk.busy.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(page.name, say("Leave in {0}", page.year), onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ask) }, form = true) {
            if (one == null) return@HeadBody
            // What was there when the page opened; coming back to the app must not undo what is being written.
            var casual by rememberSaveable { mutableStateOf(one.casual.own?.toString().orEmpty()) }
            var medical by rememberSaveable { mutableStateOf(one.medical.own?.toString().orEmpty()) }
            var hadCasual by rememberSaveable { mutableStateOf(one.casual.before.takeIf { it > 0 }?.toString().orEmpty()) }
            var hadMedical by rememberSaveable { mutableStateOf(one.medical.before.takeIf { it > 0 }?.toString().orEmpty()) }
            var problem by remember { mutableStateOf<String?>(null) }
            Part {
                Heading(say("Days a year"))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    DaysField(say("Casual, days"), casual, Modifier.weight(1f)) { casual = it }
                    DaysField(say("Medical, days"), medical, Modifier.weight(1f)) { medical = it }
                }
                Text(say("Leave it empty to give the same as everyone. It counts from {0} on.", page.year), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp))
                Heading(say("Taken before the app was in use"))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    DaysField(say("Casual, days"), hadCasual, Modifier.weight(1f)) { hadCasual = it }
                    DaysField(say("Medical, days"), hadMedical, Modifier.weight(1f)) { hadMedical = it }
                }
                Text(say("Only leave in {0} that is not in the app, so that the days left are right.", page.year), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp, bottom = 16.dp))
                ErrorText(problem)
                if (problem != null) Spacer(Modifier.height(14.dp))
                MainButton(say("Save"), {
                    problem = tooMany(casual, medical, hadCasual, hadMedical)
                    if (problem == null) desk.send(
                        "save-leave-person",
                        JsonObject(mapOf("person" to JsonPrimitive(page.id), "year" to JsonPrimitive(page.year), "casual" to number(casual), "medical" to number(medical), "before_casual" to JsonPrimitive(hadCasual.toIntOrNull() ?: 0), "before_medical" to JsonPrimitive(hadMedical.toIntOrNull() ?: 0))),
                        { problem = it }, desk::back,
                    )
                }, busy = busy, icon = AppIcons.Check)
            }
        }
    }
}
