package bd.edu.ittc.my.ui

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.text.KeyboardOptions
import android.content.Intent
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Icon
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.head.ASK_MINE
import bd.edu.ittc.my.head.ASK_SETTINGS
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadMine
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadPerson
import bd.edu.ittc.my.head.HeadSettings
import bd.edu.ittc.my.head.HeadSignIn
import bd.edu.ittc.my.head.HeadTask
import bd.edu.ittc.my.head.LeaveAsk
import bd.edu.ittc.my.head.MyLeave
import bd.edu.ittc.my.head.askMyLeave
import bd.edu.ittc.my.head.askMyMonth
import bd.edu.ittc.my.head.body
import bd.edu.ittc.my.head.leaveName
import bd.edu.ittc.my.head.onLeave
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.longDay
import bd.edu.ittc.my.util.monthName
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.span
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The staff's own side of staff attendance: their day, their leave and asking for it; and what the
// principal does with that: the sign-ins, and the answers.

/** "7 Jan", or "7 Jan to 10 Jan". */
internal fun daysOf(from: String, to: String) = if (from == to) briefDay(from) else say("{0} to {1}", briefDay(from), briefDay(to))

private fun daysMany(many: Int) = if (many == 1) say("1 day") else say("{0} days", many)

/** Today, in one sentence and a second one. */
private fun dayWords(mine: HeadMine): Pair<String, String?> {
    val day = mine.day ?: return say("You are not on the list yet") to null
    if (day.came == null) return when (day.status) {
        "leave" -> onLeave(day.leaveKind) to day.until?.let { say("Until {0}", briefDay(it)) }
        "duty" -> say("On duty") to day.until?.let { say("Until {0}", briefDay(it)) }
        "off" -> say("Holiday today") to day.offWhy?.let { say(it) }
        "waiting" -> say("You have not come yet") to say("Your office time starts at {0}.", clock(mine.hours.starts))
        "on_time" -> say("Present") to null
        else -> say("Absent today") to null
    }
    val came = say("Came at {0}", clock(day.came))
    val late = day.lateMin?.takeIf { day.status == "late" }?.let { say("{0} min late", it) }
    val inside = day.insideMin?.let { if (day.went == null) say("{0} inside so far", span(it)) else say("{0} inside", span(it)) }
    val outs = when (day.outs) {
        0 -> null
        1 -> say("went out once")
        else -> say("went out {0} times", day.outs)
    }
    val left = day.went?.let { say("left at {0}", clock(it)) } ?: day.outSince?.let { say("out since {0}", clock(it)) }
    return came to listOfNotNull(late, inside, outs, left).joinToString(", ").ifEmpty { null }
}

@Composable
internal fun MinePage(desk: HeadDesk, vm: AppViewModel) {
    val got = answer(desk, ASK_MINE)
    val mine = got.data as? HeadMine
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(mine?.person?.name ?: say("My day"), mine?.let { longDay(it.today) }, under = partPill(vm, Part.Attendance)) {
            SoftIcon(AppIcons.Person, say("My profile")) { desk.go(HeadPage.Profile) }
            SoftIcon(AppIcons.Settings, say("Settings")) { desk.go(HeadPage.Account) }
        }
        if (mine != null) LaunchedEffect(mine.person.web) { vm.linked(mine.person.web) }
        HeadBody(got, { desk.load(ASK_MINE) }) {
            if (mine == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                DayCard(desk, mine)
                MyOutings(desk, mine)
                val open = { it: HeadTask -> desk.turnTo(HeadPage.MyTasks); desk.go(HeadPage.MyTask(it.id, it.title)) }
                // What came back is waited for the longest.
                val todo = mine.tasks.filter { it.state == "back" } + mine.tasks.filter { it.state == "open" }
                todo.firstOrNull()?.let { NextTask(desk, it, mine.today) { open(it) } }
                TaskCard(say("After that"), todo.drop(1), mine.today, true, open)
                if (mine.answers.isNotEmpty()) {
                    Heading(say("The principal's answer"))
                    Card(padding = 0) {
                        mine.answers.forEachIndexed { i, ask ->
                            if (i > 0) Rule()
                            AskRow(ask) { desk.turnTo(HeadPage.MyLeave()) }
                        }
                    }
                }
                Heading(say("My leave in {0}", mine.today.take(4).toInt()))
                Card(onClick = { desk.turnTo(HeadPage.MyLeave()) }) {
                    Meter(mine.leave.casual, "casual")
                    Spacer(Modifier.height(20.dp))
                    Meter(mine.leave.medical, "medical")
                }
            }
        }
    }
}

/** Today, large; pressed, every time of it. */
@Composable
private fun DayCard(desk: HeadDesk, mine: HeadMine) {
    val (first, second) = dayWords(mine)
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Ink).clickable(role = Role.Button) { desk.go(HeadPage.Day(mine.person.id, mine.person.name, mine.today)) }.padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Text(first, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, lineHeight = 29.sp)
        if (second != null) Text(second, color = Color(0xFFC9DDED), fontSize = 15.sp, lineHeight = 21.sp)
        mine.day?.let { DayBar(it.times, mine.now, mine.hours.starts, mine.hours.ends) }
    }
}

/** The principal as one of the staff: nobody allows their leave, and the reports say that it was them. */
@Composable
internal fun SelfPage(desk: HeadDesk) {
    val got = answer(desk, ASK_MINE)
    val mine = got.data as? HeadMine
    Column(Modifier.fillMaxSize()) {
        TopBar(say("My attendance"), mine?.person?.name, onBack = desk::back)
        HeadBody(got, { desk.load(ASK_MINE) }) {
            if (mine == null) return@HeadBody
            Part {
                val (id, name) = mine.person.id to mine.person.name
                Spacer(Modifier.height(18.dp))
                DayCard(desk, mine)
                MyOutings(desk, mine)
                Heading(say("My leave in {0}", mine.today.take(4).toInt()))
                Card(onClick = { desk.go(HeadPage.OneLeave(id, name, mine.today.take(4).toInt())) }) {
                    Meter(mine.leave.casual, "casual")
                    Spacer(Modifier.height(20.dp))
                    Meter(mine.leave.medical, "medical")
                }
                Spacer(Modifier.height(14.dp))
                SoftButton(say("Give myself leave"), Modifier.fillMaxWidth(), strong = true) { desk.go(HeadPage.Correct(id, name, mine.today, self = true)) }
                Spacer(Modifier.height(10.dp))
                SoftButton(say("Put a time right"), Modifier.fillMaxWidth()) { desk.go(HeadPage.Day(id, name, mine.today)) }
                Text(say("Leave and times you set yourself count at once. The month's report says: by themselves."), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                Spacer(Modifier.height(14.dp))
                Card(padding = 0) { SettingRow(say("My whole month")) { desk.go(HeadPage.One(id, name, mine.today.take(8) + "01")) } }
            }
        }
    }
}

/** The principal says who of the staff they are. */
@Composable
internal fun MePage(desk: HeadDesk) {
    val got = answer(desk, ASK_SETTINGS)
    val all = got.data as? HeadSettings
    val busy by desk.busy.collectAsStateWithLifecycle()
    var picked by rememberSaveable { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Which one is me"), onBack = { if (!busy) desk.back() })
        HeadBody(got, { desk.load(ASK_SETTINGS) }, form = true) {
            if (all == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                Text(say("Choose your own name in the list. Your times, your reasons and your leave then open from this sign-in too."), fontSize = 15.sp, lineHeight = 21.sp)
                Spacer(Modifier.height(14.dp))
                if (all.people.isEmpty()) return@Part Nothing(say("Nobody is on the list yet. Add the staff with their numbers on the device."), AppIcons.Person)
                val on = picked ?: all.me
                Card(Modifier.selectableGroup(), padding = 0) {
                    all.people.forEachIndexed { i, one ->
                        if (i > 0) Rule()
                        Row(
                            Modifier.fillMaxWidth().background(if (one.id == on) c.primary.copy(alpha = 0.10f) else Color.Transparent).selectable(one.id == on, enabled = !busy, role = Role.RadioButton) { picked = one.id }.heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                                Text(listOfNotNull(one.post.ifEmpty { null }, one.deviceNo?.let { say("No. {0}", it) } ?: say("No number")).joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
                            }
                            if (one.id == on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
                        }
                    }
                }
                all.people.firstOrNull { it.id == on }?.takeIf { it.deviceNo == null }?.let {
                    Text(say("The employee number the device has for this person. Without it nobody is seen."), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                }
                Spacer(Modifier.height(14.dp))
                ErrorText(problem)
                MainButton(say("Save: this is me"), {
                    problem = null
                    desk.send("save-me", body("person" to on), { problem = it }, desk::back)
                }, busy = busy, icon = AppIcons.Check, enabled = on != null && on != all.me)
            }
        }
    }
}

/** Leave they asked for, and how it was answered. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AskRow(ask: LeaveAsk, onOpen: (() -> Unit)? = null) = Row(
    Modifier.fillMaxWidth().then(if (onOpen == null) Modifier else Modifier.clickable(role = Role.Button, onClick = onOpen)).padding(horizontal = 14.dp, vertical = 12.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.weight(1f)) {
        Text(daysOf(ask.from, ask.to), fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp)
        Text(listOf(leaveName(ask.kind), ask.why).filter { it.isNotEmpty() }.joinToString(": "), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
        if (ask.answerWhy.isNotEmpty()) Text(say("Principal: {0}", ask.answerWhy), fontSize = 13.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 2.dp))
    }
    when (ask.answer) {
        "allowed" -> Tag(say("Allowed"), toneInk("g"))
        "refused" -> Tag(say("Not allowed"), c.error)
        else -> Tag(say("Waiting"), toneInk("y"))
    }
}

@Composable
internal fun Tag(text: String, ink: Color) = Text(text, color = ink, fontWeight = FontWeight.Bold, fontSize = 12.5.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(ink.copy(alpha = 0.12f)).padding(horizontal = 9.dp, vertical = 4.dp))

/** One's own month: how each day went, the leave that is left, and asking for some. */
@Composable
internal fun MyLeavePage(desk: HeadDesk, page: HeadPage.MyLeave) {
    val now = remember { LocalDate.now(ZoneId.of("Asia/Dhaka")) }
    val year = page.year ?: now.year
    val month = page.month ?: now.withDayOfMonth(1).toString()
    val ask = askMyLeave(year)
    val got = answer(desk, ask)
    val one = got.data as? MyLeave
    val days = answer(desk, askMyMonth(month))
    val busy by desk.busy.collectAsStateWithLifecycle()
    var back by rememberSaveable { mutableStateOf<Long?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("My month"))
        HeadBody(got, {
            desk.load(ask)
            desk.load(askMyMonth(month))
        }) {
            if (one == null) return@HeadBody
            Part {
                val first = LocalDate.parse(month)
                fun turn(to: LocalDate) = desk.swap(page.copy(month = to.toString()))
                Turner(monthName(month), say("The month before"), say("The next month"), { turn(first.minusMonths(1)) }, if (month < one.today.take(8) + "01") ({ turn(first.plusMonths(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                val mine = days.data as? HeadPerson
                if (mine != null) {
                    MonthOf(mine) { desk.go(HeadPage.Day(mine.person.id, mine.person.name, it.day)) }
                    LinkButton(say("Every coming and leaving"), { desk.go(HeadPage.One(mine.person.id, mine.person.name, month)) }, Modifier.align(Alignment.CenterHorizontally).padding(top = 4.dp))
                } else if (days.error != null) ErrorText(days.error)
                else Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                Heading(say("My leave"))
                YearTurner(year, one.today.take(4).toInt()) { desk.swap(page.copy(year = it)) }
                Spacer(Modifier.height(14.dp))
                Card {
                    Meter(one.casual, "casual")
                    Spacer(Modifier.height(20.dp))
                    Meter(one.medical, "medical")
                }
                if (one.open) SoftButton(say("Ask for leave"), Modifier.padding(top = 14.dp).fillMaxWidth(), strong = true) { desk.go(HeadPage.AskLeave(one.today)) }
                else Text(say("The principal has closed asking for leave in the app."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 12.dp))
                ErrorText(problem)
                if (one.asks.isNotEmpty()) {
                    Heading(say("Asked for"))
                    Card(padding = 0) {
                        one.asks.forEachIndexed { i, it ->
                            if (i > 0) Rule()
                            AskRow(it, if (it.answer == null && !busy) ({ back = it.id }) else null)
                        }
                    }
                    if (one.asks.any { it.answer == null }) Text(say("Press one that waits to take it back."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp))
                }
                Heading(say("Leave taken"))
                LeavesTaken(one.leaves, one.casual.before, one.medical.before)
            }
        }
    }
    back?.let { id ->
        Certain(say("Take this back? The principal will not see it any more."), say("Take back"), { back = null }) {
            problem = null
            desk.send("my-ask-back", JsonObject(mapOf("id" to JsonPrimitive(id))), { problem = it }) { desk.load(ask) }
        }
    }
}

/** The staff's own settings. */
@Composable
internal fun AccountPage(desk: HeadDesk, vm: AppViewModel) {
    var asking by rememberSaveable { mutableStateOf(false) }
    val mine = answer(desk, ASK_MINE).data as? HeadMine
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Settings"), mine?.person?.name, onBack = desk::back)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Part {
                Heading(say("This account"))
                Card(padding = 0) {
                    SettingRow(say("My profile")) { desk.go(HeadPage.Profile) }
                    Rule()
                    SettingRow(say("Change password")) { desk.go(HeadPage.Password) }
                    Rule()
                    SettingRow(if (Tongue.bangla) "English" else "বাংলা", icon = AppIcons.Language) { Tongue.turn(!Tongue.bangla) }
                    Rule()
                    SettingRow(say("Sign out"), icon = AppIcons.Exit) { asking = true }
                }
                Text(say("You see only your own days here, and nobody else but the principal sees them."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }
    if (asking) Certain(signOutAsk(vm), say("Sign out"), { asking = false }, vm::leaveAll)
}

// The principal's part.

/** Leave that waits for the principal: Allow, or Say no. [title] null: another stands over it. One at a time, like cards on each other. */
@Composable
internal fun AskedFor(desk: HeadDesk, asks: List<LeaveAsk>, title: String?, onDone: () -> Unit) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var no by rememberSaveable { mutableStateOf<Long?>(null) }
    var top by rememberSaveable { mutableStateOf<Long?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    fun answerIt(id: Long, allow: Boolean, why: String) {
        problem = null
        desk.send("answer-leave", JsonObject(mapOf("id" to JsonPrimitive(id), "allow" to JsonPrimitive(allow), "why" to JsonPrimitive(why))), {
            problem = it
            onDone()
        }, onDone)
    }
    if (title != null) Heading(title)
    if (asks.isEmpty()) return
    val at = asks.indexOfFirst { it.id == top }.coerceAtLeast(0)
    val ask = asks[at]
    ErrorText(problem)
    Column {
        AskCard(ask, busy, { desk.go(HeadPage.OneLeave(ask.person, ask.name, ask.from.take(4).toInt())) }, { no = ask.id }) { answerIt(ask.id, true, "") }
        // The edges of those under it.
        repeat(minOf(asks.size - 1, 2)) { i ->
            val shape = RoundedCornerShape(bottomStart = 16.dp, bottomEnd = 16.dp)
            Box(Modifier.padding(horizontal = (12 * (i + 1)).dp).fillMaxWidth().height(9.dp).clip(shape).background(c.surface).border(1.dp, c.outlineVariant, shape))
        }
        if (asks.size > 1) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(say("{0} of {1}", at + 1, asks.size), color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.weight(1f).padding(start = 4.dp))
            LinkButton(say("Look at the next"), {
                problem = null
                top = asks[(at + 1) % asks.size].id
            }, enabled = !busy)
        }
    }
    no?.let { id -> WhyDialog(say("Say no"), say("Why (if you like)"), say("Say no"), { no = null }) { answerIt(id, false, it) } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AskCard(ask: LeaveAsk, busy: Boolean, onOpen: () -> Unit, onNo: () -> Unit, onYes: () -> Unit) = Card {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Face(ask.name, LeaveFill, Modifier.size(48.dp), 16)
        Column(Modifier.weight(1f)) {
            Text(ask.name, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 20.sp)
            Text(listOf(leaveName(ask.kind), daysMany(ask.days)).joinToString(", "), color = leaveInk(ask.kind), fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 18.sp)
        }
    }
    Text(daysOf(ask.from, ask.to), fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 25.sp, modifier = Modifier.padding(top = 12.dp))
    if (ask.why.isNotEmpty()) Text(ask.why, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 3.dp))
    FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        ask.left?.let { left ->
            val after = left - ask.days
            Tag(if (after < 0) say("Only {0} left", maxOf(left, 0)) else say("{0} left, then {1}", left, after), if (after < 0) c.error else toneInk("g"))
        }
        ask.others?.let { if (it.isEmpty()) Tag(say("Nobody else is away then"), toneInk("g")) else Tag(say("Also away then: {0}", it.joinToString(", ")), toneInk("y")) }
    }
    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        SoftButton(say("Say no"), Modifier.weight(1f), enabled = !busy, onClick = onNo)
        SoftButton(say("Allow"), Modifier.weight(1.4f), strong = true, enabled = !busy, onClick = onYes)
    }
}

/** A few words, and a button. */
@Composable
internal fun WhyDialog(title: String, label: String, press: String, onClose: () -> Unit, needed: Boolean = false, onYes: (String) -> Unit) {
    var why by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(title, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp) },
        text = { Column(Modifier.verticalScroll(rememberScrollState())) { Words(label, why, { why = it }, lines = 2, most = 200) } },
        confirmButton = {
            LinkButton(press, {
                onClose()
                onYes(why.trim())
            }, enabled = !needed || why.isNotBlank())
        },
        dismissButton = { LinkButton(say("Cancel"), onClose, muted = true) },
    )
}

/** A person's own sign-in to the app: given, renewed and taken by the principal. [phone]: the saved number. */
@Composable
internal fun OwnSignIn(desk: HeadDesk, id: String, name: String, phone: String, changed: Boolean) {
    val all = answer(desk, ASK_SETTINGS).data as? HeadSettings ?: return
    val has = all.people.firstOrNull { it.id == id }?.signIn
    val busy by desk.busy.collectAsStateWithLifecycle()
    // Never written to disk: only while this page is open.
    var given by remember { mutableStateOf<HeadSignIn?>(null) }
    var sure by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val give = {
        problem = null
        desk.sendFor("give-sign-in", body("person" to id), HeadSignIn.serializer(), { problem = it }) {
            given = it
            desk.load(ASK_SETTINGS)
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Heading(say("Their own sign-in"))
        Text(
            when {
                has == null -> say("With it, {0} sees only their own days, leave and tasks in this app, and can ask for leave.", name)
                has.lastLoginAt == null -> say("Given, not used yet.")
                has.mustChange -> say("They have not chosen their own password yet.")
                else -> say("Last signed in: {0}", dateTime(has.lastLoginAt) ?: "–")
            },
            color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp,
        )
        ErrorText(problem)
        if (phone.isEmpty() || changed) Text(say("Write their mobile number and save it first. They sign in with it."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
        else SoftButton(if (has == null) say("Give a sign-in") else say("Make a new password"), Modifier.fillMaxWidth(), enabled = !busy) { if (has == null) give() else sure = "new" }
        if (has != null) WebsiteLink(desk, id, all.people.first { it.id == id }.web.orEmpty())
        if (has != null) LinkButton(say("Take the sign-in away"), { sure = "take" }, Modifier.align(Alignment.CenterHorizontally), enabled = !busy, muted = true)
    }
    when (sure) {
        "new" -> Certain(say("Make a new password for {0}? They are signed out wherever they are signed in.", name), say("Make a new password"), { sure = "" }, give)
        "take" -> Certain(say("Take the sign-in of {0} away? They stay on the list.", name), say("Take the sign-in away"), { sure = "" }) {
            problem = null
            desk.send("take-sign-in", body("person" to id), { problem = it }) { desk.load(ASK_SETTINGS) }
        }
    }
    given?.let { Given(name, it) { given = null } }
}

/** The email of their staff sign-in to the website: it opens their attendance too. */
@Composable
private fun WebsiteLink(desk: HeadDesk, id: String, now: String) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var email by rememberSaveable(now) { mutableStateOf(now) }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Card {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(say("Do they work on the website too?"), fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 21.sp)
            Text(say("Write the email of their staff sign-in. Then the email opens both, and they can go from one to the other."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            Field(
                value = email, onChange = { email = it.take(200) }, label = say("Email of the website's staff sign-in"), icon = AppIcons.Mail, enabled = !busy, isError = problem != null,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done, autoCorrectEnabled = false),
            )
            ErrorText(problem)
            if (email.trim().lowercase() != now) SoftButton(if (email.isBlank()) say("Take the link away") else say("Save the link"), Modifier.fillMaxWidth(), strong = true, enabled = !busy) {
                problem = null
                desk.send("save-web", body("person" to id, "email" to email.trim()), { problem = it }) { desk.load(ASK_SETTINGS) }
            }
            Text(say("This gives nobody a website sign-in. Those are made in the admin panel, under Staff."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp)
        }
    }
}

/** The first password, shown once. */
@Composable
private fun Given(name: String, one: HeadSignIn, onClose: () -> Unit) {
    val context = LocalContext.current
    val c = MaterialTheme.colorScheme
    AlertDialog(
        onDismissRequest = {},
        title = { Text(say("Sign-in for {0}", name), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                SelectionContainer {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        listOf(say("Mobile number") to one.login, say("First password") to one.password).forEach { (label, text) ->
                            Column {
                                Text(label, color = c.onSurfaceVariant, fontSize = 13.sp)
                                Text(text, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp)
                            }
                        }
                    }
                }
                Text(say("Give it to them now: the password is not shown again. They choose their own when they first sign in."), fontSize = 14.sp, lineHeight = 19.sp)
            }
        },
        confirmButton = {
            LinkButton(say("Send"), {
                val text = say("MY ITTC app: open it, press \"Staff\", and sign in with {0} and the password {1}", one.login, one.password)
                runCatching { context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)) }
            })
        },
        dismissButton = { LinkButton(say("Done"), onClose, muted = true) },
    )
}
