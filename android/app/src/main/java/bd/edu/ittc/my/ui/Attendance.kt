package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.head.ASK_SETTINGS
import bd.edu.ittc.my.head.ASK_TASKS
import bd.edu.ittc.my.head.DayRow
import bd.edu.ittc.my.head.Device
import bd.edu.ittc.my.head.Got
import bd.edu.ittc.my.head.HeadAsk
import bd.edu.ittc.my.head.HeadDay
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadInsight
import bd.edu.ittc.my.head.HeadLeave
import bd.edu.ittc.my.head.HeadMonth
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadPerson
import bd.edu.ittc.my.head.HeadSettings
import bd.edu.ittc.my.head.HeadTaskMonth
import bd.edu.ittc.my.head.HeadTasks
import bd.edu.ittc.my.head.HeadTrend
import bd.edu.ittc.my.head.Hours
import bd.edu.ittc.my.head.Look
import bd.edu.ittc.my.head.Looks
import bd.edu.ittc.my.head.Sum
import bd.edu.ittc.my.head.Tell
import bd.edu.ittc.my.head.askDay
import bd.edu.ittc.my.head.askInsight
import bd.edu.ittc.my.head.askLeave
import bd.edu.ittc.my.head.askLeaves
import bd.edu.ittc.my.head.askMonth
import bd.edu.ittc.my.head.askMyMonth
import bd.edu.ittc.my.head.askPerson
import bd.edu.ittc.my.head.askTaskMonth
import bd.edu.ittc.my.head.askTimes
import bd.edu.ittc.my.head.askTrend
import bd.edu.ittc.my.head.body
import bd.edu.ittc.my.head.kindName
import bd.edu.ittc.my.head.madeName
import bd.edu.ittc.my.head.minuteClock
import bd.edu.ittc.my.head.minutesBetween
import bd.edu.ittc.my.head.monthFile
import bd.edu.ittc.my.head.monthPdf
import bd.edu.ittc.my.head.monthSheet
import bd.edu.ittc.my.head.onLeave
import bd.edu.ittc.my.head.ownDays
import bd.edu.ittc.my.head.ownWhat
import bd.edu.ittc.my.head.shownDays
import bd.edu.ittc.my.head.usualOf
import bd.edu.ittc.my.head.whyOf
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.briefDay
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.longDay
import bd.edu.ittc.my.util.monthName
import bd.edu.ittc.my.util.newPasswordProblem
import bd.edu.ittc.my.util.passwordStrength
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.span
import bd.edu.ittc.my.util.weekday
import bd.edu.ittc.my.util.weekdayInShort
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Staff attendance, for the principal: today, each person, the month's report and the settings.

@Composable
internal fun outInk() = if (isSystemInDarkTheme()) Color(0xFFD3B4EC) else Color(0xFF6B3E92)

@Composable
internal fun lateInk() = if (isSystemInDarkTheme()) Color(0xFFF5B86B) else Color(0xFFA04A06)

@Composable
fun HeadScreen(vm: AppViewModel) {
    val desk = vm.head ?: return
    val locked by desk.locked.collectAsStateWithLifecycle()
    if (locked) return HeadLock(desk::unlock, partPill(vm, Part.Attendance), vm::leaveAll)
    val open by desk.open.collectAsStateWithLifecycle()
    val page = open.last()
    val snack = remember { SnackbarHostState() }
    val busy by desk.busy.collectAsStateWithLifecycle()
    BackHandler(enabled = open.size > 1) { if (!busy) desk.back() }
    AskToTell()
    Column(Modifier.fillMaxSize().background(pale)) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            // A page of its own for each place: another day of the same one keeps it where it is.
            key(open.size, page::class) {
                when (page) {
                    HeadPage.Today -> TodayPage(desk, vm)
                    is HeadPage.Everyone -> EveryonePage(desk, page)
                    is HeadPage.One -> OnePage(desk, page)
                    is HeadPage.Day -> OneDayPage(desk, page)
                    is HeadPage.Time -> TimePage(desk, page)
                    is HeadPage.Insight -> InsightPage(desk, page)
                    is HeadPage.Correct -> CorrectPage(desk, page)
                    is HeadPage.Month -> MonthPage(desk, page, snack)
                    is HeadPage.Leave -> LeavePage(desk, page)
                    is HeadPage.OneLeave -> OneLeavePage(desk, page)
                    is HeadPage.LeaveRules -> LeaveRulesPage(desk, page)
                    is HeadPage.LeaveOf -> LeaveOfPage(desk, page)
                    HeadPage.Settings -> SettingsPage(desk, vm)
                    HeadPage.OutRules -> OutRulesPage(desk)
                    HeadPage.Week -> WeekPage(desk)
                    HeadPage.OwnWeeks -> OwnWeeksPage(desk)
                    is HeadPage.OwnWeek -> OwnWeekPage(desk, page)
                    is HeadPage.Outs -> OutsPage(desk, page, snack)
                    HeadPage.Holidays -> HolidaysPage(desk)
                    HeadPage.People -> PeoplePage(desk)
                    HeadPage.Me -> MePage(desk)
                    HeadPage.Self -> SelfPage(desk)
                    is HeadPage.Edit -> EditPage(desk, page)
                    HeadPage.Password -> PasswordPage(desk)
                    HeadPage.Profile -> ProfilePage(desk)
                    HeadPage.Mine -> MinePage(desk, vm)
                    is HeadPage.MyLeave -> MyLeavePage(desk, page)
                    is HeadPage.AskLeave -> AskLeavePage(desk, page)
                    HeadPage.Tasks -> TasksPage(desk)
                    HeadPage.Short -> ShortPage(desk)
                    is HeadPage.Task -> TaskPage(desk, page)
                    is HeadPage.NewTask -> NewTaskPage(desk, page)
                    HeadPage.Speak -> SpeakPage(desk)
                    is HeadPage.Said -> SaidPage(desk, page)
                    is HeadPage.MyAnswer -> SpeakPage(desk, page.id)
                    is HeadPage.MoreTime -> MoreTimePage(desk, page)
                    is HeadPage.Proposed -> ProposedPage(desk, page)
                    HeadPage.MyTasks -> MyTasksPage(desk)
                    is HeadPage.MyTask -> MyTaskPage(desk, page)
                    HeadPage.Account -> AccountPage(desk, vm)
                }
            }
            SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).padding(12.dp))
        }
        // What is being written has the whole height.
        if (page is HeadPage.Correct || page is HeadPage.Time || page is HeadPage.Edit || page is HeadPage.LeaveOf || page is HeadPage.AskLeave || page is HeadPage.Task || page is HeadPage.NewTask || page is HeadPage.MyTask || page == HeadPage.Speak || page is HeadPage.Said || page is HeadPage.MyAnswer || page is HeadPage.MoreTime || page is HeadPage.Proposed || page == HeadPage.OutRules || page == HeadPage.Me || page == HeadPage.Password) return@Column
        if (desk.mine) {
            FootMenu(listOf(Foot("mine", AppIcons.Home, say("My day")), Foot("tasks", AppIcons.Tasks, say("Tasks")), Foot("leave", AppIcons.Calendar, say("Month"))), if (open.any { it is HeadPage.MyLeave }) "leave" else if (HeadPage.MyTasks in open) "tasks" else "mine") {
                desk.turnTo(if (it == "leave") HeadPage.MyLeave() else if (it == "tasks") HeadPage.MyTasks else HeadPage.Mine)
            }
            return@Column
        }
        val on = open.asReversed().firstNotNullOfOrNull { if (it is HeadPage.Month || it is HeadPage.Outs) "month" else if (it is HeadPage.Everyone || it is HeadPage.Leave) "people" else if (it == HeadPage.Tasks) "tasks" else null } ?: "today"
        FootMenu(listOf(Foot("today", AppIcons.Home, say("Today")), Foot("tasks", AppIcons.Tasks, say("Tasks")), Foot("people", AppIcons.Person, say("People")), Foot("month", AppIcons.Chart, say("Report"))), on, middle = Foot("speak", AppIcons.Mic, say("Say the tasks"))) {
            if (it == "speak") desk.go(HeadPage.Speak) else desk.turnTo(
                when (it) {
                    "people" -> HeadPage.Everyone()
                    "tasks" -> HeadPage.Tasks
                    "month" -> HeadPage.Month()
                    else -> HeadPage.Today
                },
            )
        }
    }
}

/** The answer to [ask], asked for each time its page is opened, or come back to from outside the app: yesterday must not stand there as today. */
@Composable
internal fun <T : Any> answer(desk: HeadDesk, ask: HeadAsk<T>): Got {
    val got by desk.got.collectAsStateWithLifecycle()
    LifecycleResumeEffect(ask.key) {
        desk.load(ask)
        onPauseOrDispose {}
    }
    return got[ask.key] ?: Got(loading = true)
}

/** The scrolling part under the bar: [content] when there is something to show, else the wait or what went wrong. */
@Composable
internal fun HeadBody(got: Got, onLoad: () -> Unit, modifier: Modifier = Modifier, form: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Pulled(got.loading, onLoad, modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().then(if (form) Modifier.imePadding() else Modifier).verticalScroll(rememberScrollState())) {
            if (got.data != null) {
                got.error?.let { Box(Modifier.padding(start = Edge, end = Edge, top = 14.dp)) { ErrorText(it) } }
                content()
                Spacer(Modifier.height(24.dp))
                if (form) Spacer(Modifier.navigationBarsPadding())
            } else if (got.error != null) {
                Column(Modifier.padding(Edge), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    ErrorText(got.error)
                    QuietButton(say("Try again"), onLoad)
                }
            } else {
                Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
        }
    }
}

@Composable
internal fun Part(content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().padding(horizontal = Edge), content = content)

// Today.

@Composable
private fun TodayPage(desk: HeadDesk, vm: AppViewModel) {
    val ask = askDay(null)
    val got = answer(desk, ask)
    val day = got.data as? HeadDay
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(day?.now?.let { greeting(it) } ?: say("Staff attendance"), day?.let { listOfNotNull(longDay(it.day), it.now?.let(::clock)).joinToString(", ") }, line = false, under = partPill(vm, Part.Attendance)) {
            SoftIcon(AppIcons.Person, say("My profile")) { desk.go(HeadPage.Profile) }
            SoftIcon(AppIcons.Settings, say("Settings")) { desk.go(HeadPage.Settings) }
        }
        HeadBody(got, { desk.load(ask) }) {
            if (day == null) return@HeadBody
            if (day.people.isEmpty()) {
                Part {
                    Spacer(Modifier.height(18.dp))
                    Nothing(say("Nobody is on the list yet. Add the staff with their numbers on the device."), AppIcons.Person)
                    Spacer(Modifier.height(14.dp))
                    MainButton(say("Add staff"), {
                        desk.go(HeadPage.Settings)
                        desk.go(HeadPage.People)
                    }, icon = AppIcons.Plus)
                }
                return@HeadBody
            }
            val open = { row: HeadDay.Row -> desk.go(if (row.id == day.me) HeadPage.Self else HeadPage.Day(row.id, row.name, day.day)) }
            // First of all what they are to write themselves.
            val asked = day.myOutings.any { it.needs != null || it.reason != null && it.back == null && !it.gone }
            if (asked) Part {
                MyOutings(desk, day, day.now, day.outRules, day.myOutings, self = true, listed = false) { desk.load(ask) }
                Spacer(Modifier.height(14.dp))
            }
            val others = day.others()
            Column(
                Modifier.fillMaxWidth().clip(if (asked) RoundedCornerShape(24.dp) else RoundedCornerShape(bottomStart = 24.dp, bottomEnd = 24.dp)).background(c.surface).padding(start = Edge, end = Edge, top = if (asked) 20.dp else 4.dp, bottom = 22.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (day.offWhy != null) {
                    Text(say("Holiday today"), fontWeight = FontWeight.ExtraBold, fontSize = 34.sp, lineHeight = 38.sp)
                    Text(if (day.here.isEmpty()) say(day.offWhy) else say(day.offWhy) + ". " + say("{0} came all the same.", day.here.size), color = c.onSurfaceVariant, fontSize = 16.sp)
                } else {
                    // Once everyone has gone home, how many came.
                    val over = day.inside.isEmpty() && day.out.isEmpty() && day.gone.isNotEmpty()
                    Text(
                        if (over) say("{0} of {1} came today.", day.here.size, day.due.size) else say("{0} of {1} have come.", day.here.size, day.due.size),
                        fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, lineHeight = 31.sp, modifier = Modifier.semantics { heading() },
                    )
                    Board(day, { one -> one.name + ", " + if (one.state == "out") say("Out now") else if (one.state == "left") say("Left") else stateName(one.status) }, open)
                    Counts(day)
                }
            }
            Part {
                day.own?.let { Me(it, day) { desk.go(HeadPage.Self) } }
                DeviceNote(day.device)
                if (day.offWhy == null) others.missing.partition { others.early(it) }.let { (later, missed) ->
                    if (missed.isNotEmpty()) NoWord(others, missed, open)
                    if (later.isNotEmpty()) NoWord(others, later, open)
                }
                WaitsForYou(desk, day) { desk.load(ask) }
                if (day.outRules != null) OutNow(others, open)
                else if (others.out.isNotEmpty()) {
                    Heading(say("Out now"))
                    Rows(others.out, { row ->
                        val since = row.outSince
                        Triple(say("Out {0}", clock(since)), if (since == null || day.now == null) null else say("{0} so far", span(minutesBetween(since, day.now).coerceAtLeast(0))), outInk())
                    }, open)
                }
                if (day.offWhy == null) {
                    val late = others.people.filter { it.status == "late" }
                    if (late.isNotEmpty()) {
                        Heading(say("Late"))
                        Rows(late, onOpen = open)
                    }
                    val early = others.gone.filter { it.earlyMin != null }
                    if (early.isNotEmpty()) {
                        Heading(say("Left early"))
                        Rows(early, { Triple(clock(it.went), say("{0} early", span(it.earlyMin ?: 0)), lateInk()) }, open) { day.outOf(it.id)?.let { said -> whyOf(said.reason, said.note).ifEmpty { null } } }
                    }
                }
                Spacer(Modifier.height(18.dp))
                Card(padding = 0) { SettingRow(say("The day in short, and ask")) { desk.go(HeadPage.Short) } }
                Spacer(Modifier.height(12.dp))
                SoftButton(say("See all {0} people", day.people.size), Modifier.fillMaxWidth()) { desk.turnTo(HeadPage.Everyone()) }
            }
        }
    }
}

/** The principal's own day, in a row. */
@Composable
private fun Me(one: HeadDay.Row, day: HeadDay, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val said = day.outOf(one.id)
    val words = when {
        one.state == "out" -> say("Out {0}", clock(one.outSince)) + (whyOf(said?.reason, said?.note.orEmpty()).ifEmpty { null }?.let { ", $it" } ?: "")
        one.came != null -> listOfNotNull(
            say("Came at {0}", clock(one.came)), one.lateMin?.takeIf { one.status == "late" }?.let { say("{0} min late", it) },
            one.went?.let { say("left at {0}", clock(it)) } ?: one.insideMin?.let { say("{0} inside so far", span(it)) },
        ).joinToString(", ")
        day.early(one) -> say("Starts at {0}", clock(day.startOf(one)))
        else -> wordsOf(one).let { (word, more, _) -> listOfNotNull(word, more).joinToString(", ") }
    }
    Spacer(Modifier.height(14.dp))
    Card(padding = 0) {
        Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onOpen).heightIn(min = 66.dp).padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Face(one)
            Column(Modifier.weight(1f)) {
                Text(say("You"), fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                Text(words, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
            }
            Icon(AppIcons.Next, contentDescription = null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
        }
    }
}

/** What only the principal can settle: leave asked for, answered here, and finished tasks to look at. */
@Composable
private fun WaitsForYou(desk: HeadDesk, day: HeadDay, onDone: () -> Unit) {
    val denied = day.outings.filter { it.denied == "asked" }
    val many = day.asks.size + day.tasks.size + day.times.size + denied.size
    if (many == 0) return
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { Heading(say("Waits for you")) }
        Text(if (many == 1) say("1 thing") else say("{0} things", many), color = c.onSurfaceVariant, fontSize = 14.5.sp, modifier = Modifier.padding(top = 18.dp))
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (day.asks.isNotEmpty()) AskedFor(desk, day.asks, null, onDone)
        denied.forEach { key(it.id) { Denied(desk, it, onDone) } }
        day.times.forEach { task ->
            Card {
                Text(say("{0} asks for more time", task.name), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
                Text(task.title, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp, modifier = Modifier.padding(bottom = 4.dp))
                AskedTime(desk, task.id, task.due, task.more, onDone)
            }
        }
        if (day.tasks.isNotEmpty()) Card(padding = 0) {
            day.tasks.forEachIndexed { i, task ->
                if (i > 0) Rule()
                Row(
                    Modifier.fillMaxWidth().clickable(role = Role.Button) {
                        desk.turnTo(HeadPage.Tasks)
                        desk.go(HeadPage.Task(task.id, task.title))
                    }.heightIn(min = 62.dp).padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(c.primaryContainer), contentAlignment = Alignment.Center) { Text(initials(task.name), color = c.onPrimaryContainer, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, modifier = Modifier.clearAndSetSemantics {}) }
                    Column(Modifier.weight(1f)) {
                        Text(task.title, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                        Text(say("{0} finished it", task.name), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
                    }
                    Tag(say("Check"), c.primary)
                }
            }
        }
    }
}

private fun greeting(now: String) = if (now < "12:00") say("Good morning") else if (now < "17:00") say("Good afternoon") else say("Good evening")

/** What the colours of the board are, with how many of each. */
@Composable
private fun Counts(day: HeadDay) {
    fun many(status: String) = day.due.count { it.status == status }
    val (later, missed) = day.missing.partition { day.early(it) }
    Key(
        listOf(
            Kind(HereFill, say("Inside"), day.inside.count { it.status != "late" }),
            Kind(LateFill, say("Late"), day.inside.count { it.status == "late" }),
            Kind(OutFill, say("Out now"), day.out.size),
            Kind(GoneFill, say("Left"), day.gone.size),
            Kind(null, if (missed.any { it.status == "absent" }) say("Absent") else say("No word"), missed.size),
            // Before their time starts nobody owes a word yet.
            Kind(null, say("Not here yet"), later.size),
            Kind(LeaveFill, say("On leave"), many("leave")),
            Kind(DutyFill, say("On duty"), many("duty")),
        ).filter { it.many != 0 },
    )
}

private const val FEW = 4

/** Who of the [missing] is not here without a word, or whose time has not begun, with a way to call them. */
@Composable
private fun NoWord(day: HeadDay, missing: List<HeadDay.Row>, onOpen: (HeadDay.Row) -> Unit) {
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    var all by rememberSaveable { mutableStateOf(false) }
    val waiting = missing.any { it.status == "waiting" }
    Heading(if (!waiting) say("Did not come") else if (day.early(missing[0])) say("Not here yet") else say("No word from"))
    Card(padding = 0) {
        // One more is shown rather than a button for one.
        val shown = if (all || missing.size <= FEW + 1) missing else missing.take(FEW)
        shown.forEachIndexed { i, one ->
            if (i > 0) Rule()
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(one) }.heightIn(min = 66.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Face(one)
                Column(Modifier.weight(1f)) {
                    Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                    (if (day.early(one) && day.startOf(one) != day.hours.starts) say("Starts at {0}", clock(one.starts)) else one.usual?.let { say("Mostly here by {0}", minuteClock(it)) } ?: one.post.takeIf { it.isNotEmpty() })?.let { Text(it, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp) }
                }
                one.phone?.let { phone -> SmallButton(AppIcons.Phone, say("Call"), say("Call {0}", one.name)) { runCatching { uri.openUri("tel:$phone") } } }
            }
        }
        if (shown.size < missing.size) {
            Rule()
            LinkButton(say("{0} more", missing.size - shown.size), { all = true }, Modifier.align(Alignment.CenterHorizontally))
        }
    }
}

/** Why nobody may be seen: the device is not sending. */
@Composable
private fun DeviceNote(device: Device?) {
    val text = when (device?.state) {
        "cut_off" -> say("The device is cut off. Last heard from: {0}.", seen(device))
        "none" -> say("Nothing has come from the device yet.")
        else -> return
    }
    Spacer(Modifier.height(16.dp))
    Tip(text, mark = "!", tint = MaterialTheme.colorScheme.error)
}

/** "2026-12-29T10:05" in Dhaka. */
private fun seen(device: Device): String = device.seen?.let { dateTime("$it:00+06:00") } ?: "–"

@Composable
internal fun SoftButton(text: String, modifier: Modifier = Modifier, strong: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        modifier.heightIn(min = 50.dp).alpha(if (enabled) 1f else 0.5f).clip(RoundedCornerShape(14.dp)).background(if (strong) c.primary else c.primaryContainer).clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = if (strong) c.onPrimary else c.onPrimaryContainer, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, textAlign = TextAlign.Center) }
}

/** What a day says of someone, a second line, and its colour. */
@Composable
internal fun wordsOf(row: DayRow): Triple<String, String?, Color> {
    val c = MaterialTheme.colorScheme
    return when (row.status) {
        "on_time" -> Triple(clock(row.came).ifEmpty { say("Present") }, null, toneInk("g"))
        "late" -> Triple(clock(row.came), say("{0} min late", row.lateMin ?: 0), lateInk())
        "leave" -> Triple(onLeave(row.leaveKind), row.until?.let { say("Until {0}", briefDay(it)) }, c.onSurfaceVariant)
        "duty" -> Triple(say("On duty"), row.until?.let { say("Until {0}", briefDay(it)) }, toneInk("g"))
        "waiting" -> Triple(say("No word"), null, c.error)
        "absent" -> Triple(say("Absent"), null, c.error)
        "off" -> if (row.came != null) Triple(clock(row.came), null, toneInk("g")) else Triple(say("Holiday"), null, c.onSurfaceVariant)
        else -> Triple("–", null, c.onSurfaceVariant)
    }
}

@Composable
private fun Rows(people: List<HeadDay.Row>, words: @Composable (HeadDay.Row) -> Triple<String, String?, Color> = { wordsOf(it) }, onOpen: (HeadDay.Row) -> Unit, why: (HeadDay.Row) -> String? = { null }) {
    val c = MaterialTheme.colorScheme
    Card(padding = 0) {
        people.forEachIndexed { i, one ->
            if (i > 0) Rule()
            val (word, more, ink) = words(one)
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(one) }.heightIn(min = 62.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Face(one)
                Column(Modifier.weight(1f)) {
                    Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                    (why(one) ?: one.post.takeIf { it.isNotEmpty() })?.let { Text(it, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp) }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(word, color = ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    if (more != null) Text(more, color = c.onSurfaceVariant, fontSize = 13.sp)
                }
            }
        }
    }
}

/** Each person with their coming and leaving, and what the day adds up to. */
@Composable
private fun DayRows(day: HeadDay, people: List<HeadDay.Row>, onOpen: (HeadDay.Row) -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(padding = 0) {
        people.forEachIndexed { i, one ->
            if (i > 0) Rule()
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(one) }.heightIn(min = 62.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Face(one)
                Column(Modifier.weight(1f)) {
                    Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                    val seen = one.came != null || one.went != null || one.outs > 0
                    if (seen) FromTo(one) else if (day.early(one)) Text(say("Starts at {0}", clock(day.startOf(one))), color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 14.sp) else wordsOf(one).let { (word, more, ink) -> Text(word + if (more == null) "" else ", $more", color = ink, fontWeight = FontWeight.SemiBold, fontSize = 14.sp) }
                    if (seen) Text(sumOf(one), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
                }
                Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = c.primary)
            }
        }
    }
}

/** "8:55 AM to 5:04 PM", "9:03 AM, out since 11:10 AM", "8:58 AM, no leaving". */
@Composable
private fun FromTo(one: HeadDay.Row) {
    val c = MaterialTheme.colorScheme
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(color = if (one.status == "late") lateInk() else c.onSurface)) { append(if (one.came == null) say("No coming") else clock(one.came)) }
            when {
                one.went != null -> withStyle(SpanStyle(color = if (one.earlyMin != null) lateInk() else c.onSurface)) { append(" – " + clock(one.went)) }
                one.state == "out" -> withStyle(SpanStyle(color = outInk())) { append(", " + say("out since {0}", clock(one.outSince))) }
                one.state == "in" -> withStyle(SpanStyle(color = toneInk("g"))) { append(", " + say("still here")) }
                one.noOut -> withStyle(SpanStyle(color = c.error)) { append(", " + say("no leaving")) }
            }
        },
        fontWeight = FontWeight.SemiBold, fontSize = 14.sp,
    )
}

private fun sumOf(one: DayRow): String = listOfNotNull(
    when (one.status) {
        "leave" -> onLeave(one.leaveKind)
        "duty" -> say("On duty")
        else -> null
    },
    one.insideMin?.let { say("{0} inside", span(it)) },
    if (one.outs == 0) say("did not go out") else if (one.outs == 1) say("went out once") else say("went out {0} times", one.outs),
    one.lateMin?.let { say("{0} late", span(it)) },
    one.earlyMin?.let { say("left {0} early", span(it)) },
).joinToString(" · ")

@Composable
internal fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(MaterialTheme.colorScheme.outlineVariant))

/** "‹ December 2026 ›". */
@Composable
internal fun Turner(name: String, before: String, after: String, onBefore: (() -> Unit)?, onAfter: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    @Composable
    fun Arrow(icon: ImageVector, label: String, go: (() -> Unit)?) = Box(
        Modifier.size(48.dp).alpha(if (go == null) 0.4f else 1f).clip(CircleShape).background(c.surface).clickable(enabled = go != null, role = Role.Button) { go?.invoke() }.semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, Modifier.size(20.dp), tint = c.onSurface) }
    Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Arrow(AppIcons.Before, before, onBefore)
        Text(name, fontWeight = FontWeight.Bold, fontSize = 17.sp, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
        Arrow(AppIcons.Next, after, onAfter)
    }
}

// Everyone, on one day.

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EveryonePage(desk: HeadDesk, page: HeadPage.Everyone) {
    val ask = askDay(page.day)
    val got = answer(desk, ask)
    val day = got.data as? HeadDay
    var only by rememberSaveable { mutableStateOf("all") }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("People"), (page.day ?: day?.day)?.let { longDay(it) }) { SoftIcon(AppIcons.Sun, say("Everyone's leave")) { desk.go(HeadPage.Leave()) } }
        HeadBody(got, { desk.load(ask) }) {
            if (day == null) return@HeadBody
            Part {
                val on = LocalDate.parse(day.day)
                fun turn(to: LocalDate) = desk.swap(HeadPage.Everyone(to.toString().takeIf { it != day.today }))
                Turner(
                    if (day.day == day.today) say("Today") else shortDate(day.day), say("The day before"), say("The next day"),
                    { turn(on.minusDays(1)) }, if (day.day < day.today) ({ turn(on.plusDays(1)) }) else null,
                )
                if (day.offWhy != null) Text(say("Holiday") + ": " + say(day.offWhy), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                val early = day.people.filter { it.earlyMin != null }
                val open = day.people.filter { it.noOut }
                FlowRow(Modifier.padding(vertical = 14.dp).selectableGroup(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Chip(say("All {0}", day.people.size), only == "all", 12) { only = "all" }
                    Chip(say("Here {0}", day.here.size), only == "here", 12) { only = "here" }
                    Chip(say("Not here {0}", day.missing.size), only == "missing", 12) { only = "missing" }
                    Chip(say("Leave {0}", day.away.size), only == "away", 12) { only = "away" }
                    if (early.isNotEmpty() || only == "early") Chip(say("Left early {0}", early.size), only == "early", 12) { only = "early" }
                    if (open.isNotEmpty() || only == "open") Chip(say("No leaving {0}", open.size), only == "open", 12) { only = "open" }
                }
                val people = when (only) {
                    "here" -> day.here
                    "missing" -> day.missing
                    "away" -> day.away
                    "early" -> early
                    "open" -> open
                    else -> day.people
                }
                if (people.isEmpty()) Nothing(say("Nobody.")) else DayRows(day, people) { desk.go(if (day.day == day.today) HeadPage.One(it.id, it.name, day.today.take(8) + "01") else HeadPage.Day(it.id, it.name, day.day)) }
                Box(Modifier.padding(top = 14.dp)) { Card(padding = 0) { SettingRow(say("Everyone's leave"), icon = AppIcons.Next) { desk.go(HeadPage.Leave()) } } }
            }
        }
    }
}

// One person, a month.

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OnePage(desk: HeadDesk, page: HeadPage.One) {
    val ask = if (desk.mine) askMyMonth(page.month) else askPerson(page.id, page.month)
    val got = answer(desk, ask)
    val one = got.data as? HeadPerson
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    Column(Modifier.fillMaxSize()) {
        TopBar(page.name, one?.person?.post?.takeIf { it.isNotEmpty() }, onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (one == null) return@HeadBody
            Part {
                val first = LocalDate.parse(page.month)
                fun turn(to: LocalDate) = desk.swap(page.copy(month = to.toString()))
                if (!desk.mine) {
                    one.days.firstOrNull { it.day == one.today }?.let { today -> TodayOf(one, today) { desk.go(HeadPage.Day(page.id, page.name, today.day)) } }
                    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        one.person.phone?.let { phone -> Tile(AppIcons.Phone, say("Call"), Modifier.weight(1f)) { runCatching { uri.openUri("tel:$phone") } } }
                        Tile(AppIcons.Tasks, say("Give a task"), Modifier.weight(1f), strong = true) { desk.go(HeadPage.NewTask(one.today, page.id)) }
                        Tile(AppIcons.Sun, say("Leave"), Modifier.weight(1f)) { desk.go(HeadPage.Correct(page.id, page.name, maxOf(one.today, page.month))) }
                    }
                }
                Turner(monthName(page.month), say("The month before"), say("The next month"), { turn(first.minusMonths(1)) }, if (page.month <= one.today) ({ turn(first.plusMonths(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                MonthOf(one) { desk.go(if (it.day > one.today && !it.marked && !desk.mine) HeadPage.Correct(page.id, page.name, it.day) else HeadPage.Day(page.id, page.name, it.day)) }
                if (!desk.mine) {
                    TasksOf(desk, page.id)
                    LeaveOfYear(desk, page.id, page.name, one.today.take(4).toInt())
                }
                val trend = if (desk.mine) null else answer(desk, askTrend(page.id, page.month)).data as? HeadTrend
                trend?.months?.filter { it.days > 0 }?.takeIf { it.size > 1 }?.let { Trend(it) }
                val seen = one.days.filter { it.day <= one.today && (it.status != "off" || it.came != null) }.asReversed()
                Heading(say("Came and left"))
                if (seen.isEmpty()) {
                    Nothing(say("Nothing in this month."), AppIcons.Calendar)
                } else {
                    Card(padding = 0) {
                        seen.forEachIndexed { i, day ->
                            if (i > 0) Rule()
                            Column(Modifier.fillMaxWidth().clickable(role = Role.Button) { desk.go(HeadPage.Day(page.id, page.name, day.day)) }.padding(horizontal = 14.dp, vertical = 12.dp)) {
                                // With large letters the times go under the day.
                                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(briefDay(day.day), fontWeight = FontWeight.SemiBold, fontSize = 15.sp, modifier = Modifier.padding(end = 10.dp))
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        val (word, _, ink) = wordsOf(day)
                                        Text(word, color = if (day.status == "on_time" || day.status == "off") c.onSurface else ink, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                                        val left = leaving(day, one.today)
                                        if (left != null) Text(left, color = c.onSurfaceVariant, fontSize = 15.sp)
                                    }
                                }
                                if (day.insideMin != null || day.outs > 0) Text(sumOf(day), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 3.dp))
                                if (day.corrected) Text(corrected(day), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 3.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

/** A month of one person: its calendar, how many of each kind of day, and what is usual. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MonthOf(one: HeadPerson, onOpen: (HeadPerson.Day) -> Unit) {
    fun many(status: String) = one.days.count { it.status == status }
    Card {
        Calendar(one, LocalDate.parse(one.month), onOpen)
        Key(
            listOf(
                Kind(HereFill, say("On time"), many("on_time")), Kind(LateFill, say("Late"), many("late")), Kind(AbsentFill, say("Absent"), many("absent")),
                Kind(LeaveFill, say("Leave"), many("leave")), Kind(DutyFill, say("Duty"), many("duty")),
            ).filterIndexed { i, it -> i < 3 || it.many != 0 },
            Modifier.padding(top = 14.dp),
        )
    }
    val (came, inside) = usualOf(one.days)
    // With large letters under each other.
    if (came != null || inside != null) FlowRow(Modifier.padding(top = 10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = if (LocalDensity.current.fontScale > 1.4f) 1 else 2) {
        if (came != null) Fact(minuteClock(came), say("comes, on average"), Modifier.weight(1f))
        if (inside != null) Fact(span(inside), say("inside in a day"), Modifier.weight(1f))
    }
}

/** Today of one person, in a sentence. */
@Composable
private fun TodayOf(one: HeadPerson, day: HeadPerson.Day, onOpen: () -> Unit) {
    val late = one.days.count { it.status == "late" }
    val first = when {
        day.came == null -> wordsOf(day).let { (word, more, _) -> word + if (more == null) "" else ", $more" }
        day.went != null -> say("Left at {0}", clock(day.went))
        day.outSince != null -> say("Out since {0}", clock(day.outSince))
        else -> say("Inside, came at {0}", clock(day.came))
    }
    val second = listOfNotNull(
        day.came?.takeIf { day.went != null }?.let { say("Came at {0}", clock(it)) },
        day.lateMin?.takeIf { day.status == "late" }?.let { if (late > 1) say("{0} min late, late {1} times this month", it, late) else say("{0} min late", it) },
        day.insideMin?.let { if (day.went == null) say("{0} inside so far", span(it)) else say("{0} inside", span(it)) },
    ).joinToString(", ")
    val c = MaterialTheme.colorScheme
    val state = if (day.went != null) "left" else if (day.outSince != null) "out" else null
    Row(Modifier.padding(top = 16.dp).fillMaxWidth().clip(Soft).clickable(role = Role.Button, onClick = onOpen).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Face(one.person.name, fillNow(day.status, state, day.came), Modifier.size(76.dp), 28)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(first, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 25.sp)
            if (second.isNotEmpty()) Text(second, color = c.onSurfaceVariant, fontSize = 14.5.sp, lineHeight = 19.sp)
        }
        Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = c.primary)
    }
}

/** Their tasks that are not finished. */
@Composable
private fun TasksOf(desk: HeadDesk, id: String) {
    val all = answer(desk, ASK_TASKS).data as? HeadTasks ?: return
    TaskCard(say("Tasks"), all.tasks.filter { it.person == id && it.state != "done" }, all.today, false) { desk.go(HeadPage.Task(it.id, it.title)) }
}

@Composable
private fun LeaveOfYear(desk: HeadDesk, id: String, name: String, year: Int) {
    val one = answer(desk, askLeave(id, year)).data as? HeadLeave ?: return
    Heading(say("Leave in {0}", year))
    Card(onClick = { desk.go(HeadPage.OneLeave(id, name, year)) }) {
        Meter(one.casual, "casual")
        Spacer(Modifier.height(20.dp))
        Meter(one.medical, "medical")
    }
}

/** "to 5:04 PM", or why there is no time of leaving; null when there is nothing to say of it. */
private fun leaving(day: HeadPerson.Day, today: String): String? = when {
    day.came == null || day.status == "leave" || day.status == "duty" -> null
    day.went != null -> say("to {0}", clock(day.went))
    day.day == today -> if (day.outSince != null) say("out now") else say("still here")
    else -> say("leaving not marked")
}

/** The month from Saturday to Friday, each day in the colour of how it went. */
@Composable
private fun Calendar(one: HeadPerson, first: LocalDate, onOpen: (HeadPerson.Day) -> Unit) {
    val c = MaterialTheme.colorScheme
    val days = one.days.associateBy { it.day }
    val blank = (first.dayOfWeek.value + 1) % 7
    val cells = List(blank) { null } + List(first.lengthOfMonth()) { first.plusDays(it.toLong()) }
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.clearAndSetSemantics {}) {
            listOf(6, 0, 1, 2, 3, 4, 5).forEach { Text(weekdayInShort(it), color = c.onSurfaceVariant, fontSize = 12.sp, textAlign = TextAlign.Center, maxLines = 1, modifier = Modifier.weight(1f)) }
        }
        cells.chunked(7).forEach { week ->
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                week.forEach { date ->
                    if (date == null) return@forEach Spacer(Modifier.weight(1f))
                    val day = days[date.toString()]
                    val fill = fillOf(day?.status)
                    val ground = fill?.ground ?: Color.Transparent
                    val ink = fill?.ink ?: c.onSurfaceVariant
                    // A holiday too, when they came on it.
                    val opens = day != null && (day.status != "off" || day.came != null)
                    Box(
                        Modifier.weight(1f).heightIn(min = 40.dp).clip(RoundedCornerShape(10.dp)).background(ground)
                            .then(if (date.toString() == one.today) Modifier.border(1.5.dp, c.onSurface, RoundedCornerShape(10.dp)) else Modifier)
                            .then(if (opens) Modifier.clickable(role = Role.Button) { onOpen(day!!) } else Modifier)
                            .semantics { contentDescription = briefDay(date.toString()) + ", " + stateName(day?.status) },
                        contentAlignment = Alignment.Center,
                    ) { Text(digits("${date.dayOfMonth}"), color = ink, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.clearAndSetSemantics {}) }
                }
                repeat(7 - week.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

private fun stateName(status: String?): String = when (status) {
    "on_time" -> say("On time")
    "late" -> say("Late")
    "absent" -> say("Absent")
    "leave" -> say("On leave")
    "duty" -> say("On duty")
    "waiting" -> say("No word")
    "off" -> say("Holiday")
    else -> say("Nothing yet")
}

// One day of one person.

@Composable
private fun OneDayPage(desk: HeadDesk, page: HeadPage.Day) {
    val month = page.day.take(8) + "01"
    val ask = if (desk.mine) askMyMonth(month) else askPerson(page.id, month)
    val got = answer(desk, ask)
    val one = got.data as? HeadPerson
    val busy by desk.busy.collectAsStateWithLifecycle()
    var problem by remember(page.day) { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    val uri = LocalUriHandler.current
    Column(Modifier.fillMaxSize()) {
        TopBar(page.name, one?.person?.post?.takeIf { it.isNotEmpty() }, onBack = desk::back) {
            one?.person?.phone?.takeIf { !desk.mine }?.let { phone -> SoftIcon(AppIcons.Phone, say("Call {0}", page.name)) { runCatching { uri.openUri("tel:$phone") } } }
        }
        HeadBody(got, { desk.load(ask) }) {
            if (one == null) return@HeadBody
            Part {
                val on = LocalDate.parse(page.day)
                fun turn(to: LocalDate) = desk.swap(page.copy(day = to.toString()))
                Turner(briefDay(page.day), say("The day before"), say("The next day"), { turn(on.minusDays(1)) }, if (page.day < one.today) ({ turn(on.plusDays(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                val day = one.days.firstOrNull { it.day == page.day }
                if (day == null) return@Part Nothing(say("Not on the list on this day."), AppIcons.Calendar)
                Card {
                    if (day.times.isEmpty() || day.status in listOf("leave", "duty", "off", "late")) {
                        val (word, more, ink) = wordsOf(day)
                        Text(if (day.status == "late" || day.status == "off") listOfNotNull(stateName(day.status), day.offWhy?.let { say(it) }, more).joinToString(", ") else listOfNotNull(word, more).joinToString(", "), color = ink, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        if (day.times.isNotEmpty()) Spacer(Modifier.height(12.dp))
                    }
                    if (day.times.isNotEmpty()) DaySum(day, one.today)
                    if (day.starts != null && day.ends != null && day.status != "off") Text(say("Office time: {0}", clock(day.starts) + " – " + clock(day.ends)), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                    if (day.marked) Text(corrected(day), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                }
                if (day.times.isNotEmpty()) {
                    Heading(say("In and out"))
                    Card(padding = 0) {
                        day.times.forEachIndexed { i, look ->
                            if (i > 0) Rule()
                            LookRow(look, day.times.getOrNull(i - 1), !desk.mine) { desk.go(HeadPage.Time(page.id, page.name, page.day, look.at, look.button ?: buttonOf(look.kind), look.added)) }
                        }
                    }
                    if (day.times.any { it.made == "guess" && it.kind != "seen" }) {
                        Text(if (desk.mine) say("Guessed: no button was pressed, so it is taken as the other of the one before. If it is wrong, tell the principal.") else say("Guessed: no button was pressed, so it is taken as the other of the one before. Press a time to put it right."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(top = 10.dp))
                    }
                }
                if (day.outings.isNotEmpty()) {
                    Heading(say("Going out"))
                    OutingRows(day.outings)
                }
                ErrorText(problem)
                if (!desk.mine) Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (day.day <= one.today) SoftButton(say("Add a time"), Modifier.weight(1f), strong = true) { desk.go(HeadPage.Time(page.id, page.name, page.day)) }
                    if (day.status != "off") SoftButton(say("Leave or duty"), Modifier.weight(1f)) { desk.go(HeadPage.Correct(page.id, page.name, page.day)) }
                }
                if (day.marked && day.status != "off" && !desk.mine) QuietButton(say("Take the correction back"), {
                    problem = null
                    desk.send("mark", body("person" to page.id, "from" to page.day, "to" to page.day, "kind" to "device", "came" to null, "went" to null, "why" to ""), { problem = it }) { desk.load(ask) }
                }, Modifier.padding(top = 10.dp), enabled = !busy)
                LinkButton(say("The whole month"), { desk.go(HeadPage.One(page.id, page.name, page.day.take(8) + "01")) }, Modifier.align(Alignment.CenterHorizontally).padding(top = 6.dp))
            }
        }
    }
}

private fun corrected(day: HeadPerson.Day) = if (day.bySelf) say("By themselves: {0}", day.why.orEmpty()) else say("Corrected by the principal: {0}", day.why.orEmpty())

/** How long inside and outside, and the day as a line. */
@Composable
private fun DaySum(day: HeadPerson.Day, today: String) {
    val c = MaterialTheme.colorScheme
    @Composable
    fun Sum(value: String, name: String, ink: Color, modifier: Modifier) = Column(modifier) {
        Text(value, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp)
        Text(name, color = c.onSurfaceVariant, fontSize = 13.sp)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Sum(day.insideMin?.let { span(it) } ?: "–", say("Inside"), c.primary, Modifier.weight(1.2f))
        Sum(day.outsideMin?.let { span(it) } ?: "–", say("Outside"), outInk(), Modifier.weight(1.2f))
        Sum(digits("${day.outs}"), say("Times out"), c.onSurface, Modifier.weight(0.8f))
    }
    val looks = day.times.filter { it.kind != "seen" }
    if (looks.size > 1) {
        Row(Modifier.padding(top = 14.dp).fillMaxWidth().height(24.dp).clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            looks.zipWithNext { a, b ->
                Box(Modifier.weight(minutesBetween(a.at, b.at).coerceAtLeast(1).toFloat()).fillMaxSize().clip(RoundedCornerShape(5.dp)).background(if (a.kind == "out" || a.kind == "left") OutFill.ground.copy(alpha = 0.25f) else c.primary))
            }
        }
        Row(Modifier.padding(top = 5.dp).clearAndSetSemantics {}) {
            Text(clock(looks.first().at), color = c.onSurfaceVariant, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Text(clock(looks.last().at), color = c.onSurfaceVariant, fontSize = 13.sp)
        }
    }
    if (day.noOut) Text(say("No time of leaving, so the hours are not known."), color = c.error, fontSize = 14.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
    else if (day.earlyMin != null) Text(say("Left {0} before the end.", span(day.earlyMin)), color = lateInk(), fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
    else if (day.day == today && day.went == null) Text(say("Counted until now."), color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
}

private fun buttonOf(kind: String) = when (kind) {
    "out" -> "break_out"
    "back" -> "break_in"
    "left" -> "out"
    else -> "in"
}

@Composable
private fun LookRow(look: Look, before: Look?, opens: Boolean, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val out = look.kind == "out" || look.kind == "left"
    Row(Modifier.fillMaxWidth().then(if (opens) Modifier.clickable(role = Role.Button, onClick = onOpen) else Modifier).heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(if (out) OutFill.ground.copy(alpha = 0.2f) else c.primaryContainer), contentAlignment = Alignment.Center) {
            Icon(if (look.kind == "seen") AppIcons.Face else if (out) AppIcons.GoOut else AppIcons.GoIn, contentDescription = null, Modifier.size(21.dp), tint = if (out) outInk() else c.onPrimaryContainer)
        }
        Column(Modifier.weight(1f)) {
            Text(if (look.kind == "back" && before?.kind == "out") say("Back after {0}", span(minutesBetween(before.at, look.at))) else kindName(look.kind), fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
            Text(madeName(look.made, look.button, look.bySelf) + if (look.made == "principal" && !look.why.isNullOrEmpty()) ": " + look.why else "", color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
            if (look.made == "guess" && look.kind != "seen") Text(say("Guessed"), color = lateInk(), fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
        }
        Text(clock(look.at), fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
}

// A time that was missed, or a record put right.

@Composable
private fun TimePage(desk: HeadDesk, page: HeadPage.Time) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    val got by desk.got.collectAsStateWithLifecycle()
    val day = (got[askPerson(page.id, page.day.take(8) + "01").key]?.data as? HeadPerson)?.days?.firstOrNull { it.day == page.day }
    var button by rememberSaveable { mutableStateOf(page.button.orEmpty()) }
    var at by rememberSaveable { mutableStateOf(page.at.orEmpty()) }
    var why by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(if (page.at == null) say("Add a time") else say("Correct a time"), page.name + ", " + briefDay(page.day), onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            if (page.at == null && day != null) Card {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Icon(AppIcons.Face, contentDescription = null, Modifier.size(32.dp), tint = c.primary)
                    Text(
                        if (day.times.isEmpty()) say("Nothing is known of this day") else day.times.joinToString(", ") { kindName(it.kind) + " " + clock(it.at) },
                        fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f),
                    )
                }
            }
            Choice(if (page.at == null) say("What was missed") else say("What it was"), listOf(listOf("in", say("Came")), listOf("break_out", say("Went out")), listOf("break_in", say("Came back")), listOf("out", say("Left"))), button) {
                button = it
                problem = null
            }
            // The time of a record is the device's, and stays.
            if (page.at == null) TimeOf(say("Time"), at, Modifier.fillMaxWidth()) { at = it } else Text(clock(page.at), fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
            Words(say("Why"), why, { why = it }, most = 200, single = true)
            Text(say("The day shows that the principal corrected it, with the reason. What the device recorded stays."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            ErrorText(problem)
            MainButton(say("Save"), {
                problem = when {
                    button.isEmpty() -> say("Choose what it was.")
                    at.isEmpty() -> say("Choose the time.")
                    else -> null
                }
                if (problem == null) desk.send("add-time", body("person" to page.id, "day" to page.day, "at" to at, "button" to button, "why" to why.trim()), { problem = it }, desk::back)
            }, busy = busy, icon = AppIcons.Check)
            if (page.added != null) QuietButton(say("Take this back"), {
                problem = null
                desk.send("remove-time", JsonObject(mapOf("id" to JsonPrimitive(page.added))), { problem = it }, desk::back)
            }, enabled = !busy)
        }
    }
}

/** A time, or none yet (""). */
@Composable
private fun TimeOf(label: String, at: String, modifier: Modifier, onPick: (String) -> Unit) {
    var picking by rememberSaveable { mutableStateOf(false) }
    Column(modifier) {
        Label(label)
        Opener(clock(at).ifEmpty { "–" }, AppIcons.Clock, label) { picking = true }
    }
    if (picking) {
        ClockDialog(runCatching { LocalTime.parse(at) }.getOrDefault(LocalTime.of(17, 0)), { picking = false }) {
            onPick(it)
            picking = false
        }
    }
}

// The month's report.

@Composable
private fun MonthPage(desk: HeadDesk, page: HeadPage.Month, snack: SnackbarHostState) {
    val now = page.month ?: remember { LocalDate.now(ZoneId.of("Asia/Dhaka")).withDayOfMonth(1).toString() }
    val ask = askMonth(now)
    val got = answer(desk, ask)
    val all = got.data as? HeadMonth
    val c = MaterialTheme.colorScheme
    val brand = LocalBrand.current
    val files = rememberFileSaver(snack)
    var tab by rememberSaveable { mutableStateOf("days") }
    val hours = tab == "hours"
    val given = if (tab == "tasks") answer(desk, askTaskMonth(now)) else null
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Month report"), all?.let { if (it.to < it.today) say("{0} working days", it.days) else say("{0} working days so far", it.days) })
        HeadBody(got, { desk.load(ask) }) {
            if (all == null) return@HeadBody
            Part {
                val first = LocalDate.parse(now)
                fun turn(to: LocalDate) = desk.swap(HeadPage.Month(to.toString()))
                Turner(monthName(now), say("The month before"), say("The next month"), { turn(first.minusMonths(1)) }, if (first.plusMonths(1).toString() <= all.today) ({ turn(first.plusMonths(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                if (all.people.isEmpty()) return@Part Nothing(say("Nobody is on the list in this month."), AppIcons.Person)
                StandsOut(desk, now) { desk.go(HeadPage.Insight(now)) }
                Segments(listOf("days" to say("Days"), "hours" to say("Hours"), "tasks" to say("Tasks")), tab) { tab = it }
                Spacer(Modifier.height(14.dp))
                val duty = all.people.any { it.duty > 0 }
                if (given != null) TaskCounts(given) else if (!hours && all.people.any { it.line.isNotEmpty() }) DayLines(all) { desk.go(HeadPage.One(it.id, it.name, now)) } else Card(padding = 0) {
                    Row(Modifier.padding(start = 14.dp, end = 6.dp, top = 11.dp, bottom = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(say("Name"), color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp, modifier = Modifier.weight(2.7f))
                        (if (hours) listOf(say("Hours inside"), say("Times out"), say("Left early"), say("No leaving")) else listOf(say("On time"), say("Late"), say("Absent"), say("Leave")) + if (duty) listOf(say("Duty")) else emptyList()).forEach {
                            // Smaller rather than broken inside a word.
                            Fitting(it.replaceFirst(' ', '\n'), TextStyle(color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center), if (' ' in it) 2 else 1, 7, 12, Modifier.weight(1f).padding(horizontal = 1.dp))
                        }
                    }
                    all.people.forEach { p ->
                        Rule()
                        Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { desk.go(HeadPage.One(p.id, p.name, now)) }.heightIn(min = 48.dp).padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(p.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(2.7f))
                            @Composable
                            fun Number(many: Int, name: String, ink: Color, bold: Boolean = false) = Text(
                                digits("$many"), color = if (many == 0) c.onSurfaceVariant else ink, fontWeight = if (bold && many > 0) FontWeight.Bold else FontWeight.Normal, fontSize = 15.sp,
                                textAlign = TextAlign.Center, modifier = Modifier.weight(1f).semantics { contentDescription = "$name ${digits("$many")}" },
                            )
                            if (hours) {
                                Number((p.insideMin + 30) / 60, say("Hours inside"), c.onSurface)
                                Number(p.outs, say("Times out"), outInk())
                                Number(p.early, say("Left early"), lateInk(), bold = true)
                                Number(p.noOut, say("No leaving"), c.error, bold = true)
                            } else {
                                Number(p.onTime, say("On time"), c.onSurface)
                                Number(p.late, say("Late"), lateInk(), bold = true)
                                Number(p.absent, say("Absent"), c.error, bold = true)
                                Number(p.leave, say("Leave"), c.onSurfaceVariant)
                                if (duty) Number(p.duty, say("Duty"), toneInk("g"))
                            }
                        }
                    }
                }
                Text(if (given != null) say("Of the tasks due in this month. On time or late goes by the day it was first sent.") else if (hours) say("Days without a time of leaving, and today until they leave, are not in the hours.") else say("The Excel file has every time in and out too, and the leave of the year."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
                if (all.self.isNotEmpty() && given == null) {
                    Heading(say("By themselves"))
                    Card(padding = 0) {
                        all.self.forEachIndexed { i, one ->
                            if (i > 0) Rule()
                            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp).semantics(mergeDescendants = true) {}) {
                                Text(one.name + ", " + ownDays(one), color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
                                Text(ownWhat(one), fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp)
                                if (one.why.isNotEmpty()) Text(one.why, fontSize = 14.sp, lineHeight = 19.sp)
                            }
                        }
                    }
                    Text(say("What the principal set for themselves. Nobody else had to allow it."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp))
                }
                if (hours) Card(Modifier.padding(top = 12.dp), padding = 0) { SettingRow(say("Going out: why, and who was late back")) { desk.go(HeadPage.Outs(now)) } }
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SoftButton(if (files.saving == "pdf") say("Saving…") else say("Save as PDF"), Modifier.weight(1f), strong = true, enabled = files.saving == null) {
                        files.save(SaveJob("pdf", monthFile(all, "pdf"), "application/pdf", "report") { monthPdf(all, brand.name ?: "MY ITTC", brand.logoBytes, desk.fetch(askTaskMonth(now))) })
                    }
                    SoftButton(if (files.saving == "xlsx") say("Saving…") else say("Save as Excel"), Modifier.weight(1f), enabled = files.saving == null) {
                        files.save(SaveJob("xlsx", monthFile(all, "xlsx"), SHEET, "report") { monthSheet(all, desk.fetch(askTimes(now)), desk.fetch(askLeaves(now.take(4).toInt())), desk.fetch(askTaskMonth(now))) })
                    }
                }
            }
        }
    }
}

/** The first things that stand out in the month, and the way to all of them. */
@Composable
private fun StandsOut(desk: HeadDesk, month: String, onOpen: () -> Unit) {
    val all = answer(desk, askInsight(month)).data as? HeadInsight
    val soft = Color(0xFFC9DDED)
    val finds = all?.people.orEmpty().mapNotNull { one -> one.finds.firstOrNull { !it.record && it.words != null }?.let { one.name to it.words } }.take(2)
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Ink).clickable(role = Role.Button, onClick = onOpen).padding(horizontal = 18.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(say("What stands out"), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, lineHeight = 23.sp, modifier = Modifier.weight(1f))
            Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = Color.White)
        }
        if (finds.isEmpty()) Text(if (all == null) say("Patterns, records and the month before") else say("No pattern stands out."), color = soft, fontSize = 14.5.sp, lineHeight = 19.sp)
        finds.forEach { (name, words) ->
            Column {
                Text(name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                Text(words.orEmpty(), color = soft, fontSize = 14.sp, lineHeight = 19.sp)
            }
        }
    }
    Spacer(Modifier.height(14.dp))
}

/** Each person's month as a line of days. */
@Composable
private fun DayLines(all: HeadMonth, onOpen: (HeadMonth.Row) -> Unit) {
    val c = MaterialTheme.colorScheme
    val shown = remember(all) { shownDays(all.people.map { it.line }) }
    Card(padding = 0) {
        Key(
            listOfNotNull(
                Kind(HereFill, say("On time")), Kind(LateFill, say("Late")), Kind(AbsentFill, say("Absent")), Kind(LeaveFill, say("Leave")),
                Kind(DutyFill, say("Duty")).takeIf { all.people.any { it.duty > 0 } },
            ),
            Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        )
        all.people.forEach { p ->
            Rule()
            val others = listOf(p.late to say("Late"), p.absent to say("Absent"), p.leave to say("Leave"), p.duty to say("Duty")).filter { it.first > 0 }.joinToString(" · ") { (many, name) -> name + " " + digits("$many") }
            Column(Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(p) }.padding(horizontal = 14.dp, vertical = 11.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(p.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(say("{0} of {1} on time", p.onTime, p.days), color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp)
                }
                MonthLine(p.line, shown)
                if (others.isNotEmpty()) Text(others, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
            }
        }
    }
}

/** Each person's tasks of the month. */
@Composable
private fun TaskCounts(got: Got) {
    val c = MaterialTheme.colorScheme
    val all = got.data as? HeadTaskMonth ?: return if (got.error != null) ErrorText(got.error) else Box(Modifier.fillMaxWidth().padding(36.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
    if (all.people.isEmpty()) return Nothing(say("No task was due in this month."), AppIcons.Tasks)
    Card(padding = 0) {
        val names = listOf(say("Given"), say("On time"), say("Late"), say("Not yet"))
        Row(Modifier.padding(start = 14.dp, end = 6.dp, top = 11.dp, bottom = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(say("Name"), color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp, modifier = Modifier.weight(2.7f))
            names.forEach { Fitting(it.replaceFirst(' ', '\n'), TextStyle(color = c.onSurfaceVariant, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center), if (' ' in it) 2 else 1, 7, 12, Modifier.weight(1f).padding(horizontal = 1.dp)) }
        }
        all.people.forEach { p ->
            Rule()
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(p.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(2.7f))
                listOf(p.given to c.onSurface, p.onTime to toneInk("g"), p.late to lateInk(), p.notYet to c.onSurface).forEachIndexed { i, (many, ink) ->
                    Text(
                        digits("$many"), color = if (many == 0) c.onSurfaceVariant else ink, fontWeight = if (many > 0 && i in 1..2) FontWeight.Bold else FontWeight.Normal, fontSize = 15.sp,
                        textAlign = TextAlign.Center, modifier = Modifier.weight(1f).semantics { contentDescription = "${names[i]} ${digits("$many")}" },
                    )
                }
            }
        }
    }
}

// What stands out.

@Composable
private fun InsightPage(desk: HeadDesk, page: HeadPage.Insight) {
    val ask = askInsight(page.month)
    val got = answer(desk, ask)
    val all = got.data as? HeadInsight
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("What stands out"), say("From this month and the one before"), onBack = desk::back)
        HeadBody(got, { desk.load(ask) }) {
            if (all == null) return@HeadBody
            Part {
                val first = LocalDate.parse(page.month)
                fun turn(to: LocalDate) = desk.swap(HeadPage.Insight(to.toString()))
                Turner(monthName(page.month), say("The month before"), say("The next month"), { turn(first.minusMonths(1)) }, if (first.plusMonths(1).toString() <= all.today) ({ turn(first.plusMonths(1)) }) else null)
                Spacer(Modifier.height(14.dp))
                if (all.now.days == 0) return@Part Nothing(say("Nothing in this month."), AppIcons.Calendar)
                Against(all.now, all.before)
                if (all.weekdays.sumOf { it.days } >= 10) {
                    Heading(say("By weekday"))
                    Weekdays(all.weekdays)
                }
                @Composable
                fun Finds(records: Boolean, none: String) {
                    val people = all.people.map { p -> p to p.finds.filter { it.record == records }.mapNotNull { it.words } }.filter { it.second.isNotEmpty() }
                    if (people.isEmpty()) return Card { Text(none, color = c.onSurfaceVariant, fontSize = 14.sp) }
                    Card(padding = 0) {
                        people.forEachIndexed { i, (one, words) ->
                            if (i > 0) Rule()
                            Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { desk.go(HeadPage.One(one.id, one.name, page.month)) }.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(one.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 19.sp)
                                    words.forEach { Text(it, color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp) }
                                }
                                Icon(AppIcons.Next, contentDescription = null, Modifier.size(18.dp), tint = c.primary)
                            }
                        }
                    }
                }
                Heading(say("Patterns"))
                Finds(false, say("No pattern stands out."))
                Heading(say("Records to look at"))
                Finds(true, say("No record stands out."))
                Text(say("These are signs, not proof. There may be a good reason: ask first."), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp))
            }
        }
    }
}

private fun percent(part: Int, of: Int) = if (of == 0) 0 else (part * 100 + of / 2) / of

/** The month's numbers beside those of the one before. */
@Composable
private fun Against(now: Sum, before: Sum) {
    val c = MaterialTheme.colorScheme
    val old = before.takeIf { it.days > 0 }
    Card(padding = 0) {
        listOf(
            Triple(say("On time"), digits("${percent(now.onTime, now.days)}%"), old?.let { digits("${percent(it.onTime, it.days)}%") }),
            Triple(say("Late"), digits("${percent(now.late, now.days)}%"), old?.let { digits("${percent(it.late, it.days)}%") }),
            Triple(say("Absent"), digits("${percent(now.absent, now.days)}%"), old?.let { digits("${percent(it.absent, it.days)}%") }),
            Triple(say("Average arrival"), now.came?.let { minuteClock(it) } ?: "–", old?.came?.let { minuteClock(it) }),
            Triple(say("Outside, a day"), now.outside?.let { span(it) } ?: "–", old?.outside?.let { span(it) }),
        ).forEachIndexed { i, (what, value, was) ->
            if (i > 0) Rule()
            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(what, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
                Column(horizontalAlignment = Alignment.End) {
                    Text(value, color = c.primary, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 21.sp)
                    if (was != null) Text(say("before: {0}", was), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp)
                }
            }
        }
    }
}

/** How often someone is late or absent, by weekday; both on one scale. */
@Composable
private fun Weekdays(days: List<HeadInsight.Weekday>) {
    val c = MaterialTheme.colorScheme
    val most = days.maxOf { maxOf(percent(it.late, it.here), percent(it.absent, it.days)) }.coerceAtLeast(10)
    @Composable
    fun Bar(value: Int, colour: Color, ink: Color, name: String) = Row(Modifier.semantics(mergeDescendants = true) { contentDescription = "$name ${digits("$value%")}" }, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { if (value > 0) Box(Modifier.fillMaxWidth(value / most.toFloat()).height(10.dp).clip(RoundedCornerShape(topEnd = 4.dp, bottomEnd = 4.dp)).background(colour)) }
        Text(digits("$value%"), color = if (value == 0) c.onSurfaceVariant else ink, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.End, modifier = Modifier.clearAndSetSemantics {}.padding(start = 6.dp).widthIn(min = 36.dp))
    }
    Card {
        Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
            listOf(say("Late") to LateFill.ground, say("Absent") to Red).forEach { (name, colour) ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(11.dp).clip(RoundedCornerShape(3.dp)).background(colour))
                    Text(name, color = c.onSurfaceVariant, fontSize = 13.sp)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            days.filter { it.days > 0 }.forEach { d ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(weekday(d.dow), fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 18.sp, modifier = Modifier.weight(0.42f))
                    Column(Modifier.weight(0.58f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Bar(percent(d.late, d.here), LateFill.ground, lateInk(), say("Late"))
                        Bar(percent(d.absent, d.days), Red, c.error, say("Absent"))
                    }
                }
            }
        }
    }
}

/** One person's months, the newest first. */
@Composable
private fun Trend(months: List<Sum>) {
    val c = MaterialTheme.colorScheme
    Heading(say("Month by month"))
    Card(padding = 0) {
        months.asReversed().forEachIndexed { i, m ->
            if (i > 0) Rule()
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(monthName(m.month), fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(end = 10.dp))
                    if (m.came != null) Text(say("comes at {0}", minuteClock(m.came)), color = c.primary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }
                Text(
                    listOfNotNull(say("late {0} of {1} days", m.late, m.days), say("absent {0}", m.absent), m.outside?.let { say("outside {0} a day", span(it)) }).joinToString(" · "),
                    color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 17.sp,
                )
            }
        }
    }
}

// The settings.

@Composable
internal fun SettingRow(name: String, value: String? = null, icon: ImageVector? = AppIcons.Next, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
        if (value != null) Text(value, color = c.onSurfaceVariant, fontSize = 14.sp, textAlign = TextAlign.End, modifier = Modifier.widthIn(max = 170.dp))
        if (icon != null) Icon(icon, contentDescription = null, Modifier.size(18.dp), tint = c.primary)
    }
}

private fun minutes(many: Int): String = if (many == 0) say("At once") else say("{0} minutes", many)

@Composable
private fun SettingsPage(desk: HeadDesk, vm: AppViewModel) {
    val got = answer(desk, ASK_SETTINGS)
    val all = got.data as? HeadSettings
    val busy by desk.busy.collectAsStateWithLifecycle()
    var asking by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val again = { desk.load(ASK_SETTINGS) }
    fun hours(to: Hours) {
        asking = ""
        problem = null
        desk.send("save-week", weekBody(to), { problem = it }, again)
    }
    fun tell(to: Tell) {
        asking = ""
        problem = null
        desk.send("save-tell", JsonObject(mapOf("absent_at" to (to.absentAt?.let { JsonPrimitive(it) } ?: JsonNull), "cut_off" to JsonPrimitive(to.cutOff), "out_min" to JsonPrimitive(to.outMin ?: 0), "early" to JsonPrimitive(to.early), "no_out" to JsonPrimitive(to.noOut), "summary" to JsonPrimitive(to.summary))), { problem = it }, again)
    }
    fun looks(to: Looks) {
        asking = ""
        problem = null
        desk.send("save-looks", JsonObject(mapOf("once_min" to JsonPrimitive(to.onceMin), "guess" to JsonPrimitive(to.guess))), { problem = it }, again)
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Settings"), onBack = desk::back)
        HeadBody(got, again) {
            if (all == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                DeviceCard(all.device, all.pressed)
                if (problem != null) {
                    Spacer(Modifier.height(12.dp))
                    ErrorText(problem)
                }
                Heading(say("Office time"))
                val h = all.hours
                Card(Modifier.alpha(if (busy) 0.6f else 1f), padding = 0) {
                    val times = h.runs()
                    SettingRow(say("Office hours"), if (times.map { it.second }.distinct().size == 1) hoursOf(times[0].second) else say("By the day")) { desk.go(HeadPage.Week) }
                    Rule()
                    SettingRow(say("Staff with their own time"), all.people.count { it.hours != null }.let { if (it == 0) say("None") else digits("$it") }) { desk.go(HeadPage.OwnWeeks) }
                    Rule()
                    SettingRow(say("Late after"), minutes(h.lateAfter)) { asking = "late" }
                    Rule()
                    SettingRow(say("Weekly holiday"), h.weeklyOff.sortedBy { (it + 1) % 7 }.joinToString(", ") { weekday(it) }.ifEmpty { say("None") }) { desk.go(HeadPage.Week) }
                    Rule()
                    SettingRow(say("Other holidays"), say("{0} ahead", all.holidays.count { it.day >= all.today })) { desk.go(HeadPage.Holidays) }
                }
                Heading(say("In and out"))
                Card(Modifier.alpha(if (busy) 0.6f else 1f), padding = 0) {
                    SettingRow(say("The same face again counts once within"), say("{0} minutes", all.looks.onceMin)) { asking = "once" }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Guess in or out"), say("When no button is pressed on the device"), all.looks.guess) { looks(all.looks.copy(guess = it)) } }
                    if (all.outRules != null) {
                        Rule()
                        SettingRow(say("Rules for going out")) { desk.go(HeadPage.OutRules) }
                    }
                }
                Heading(say("People"))
                Card(padding = 0) {
                    SettingRow(say("Staff and device numbers"), digits("${all.people.size}")) { desk.go(HeadPage.People) }
                    if (all.unknown.isNotEmpty()) {
                        Rule()
                        SettingRow(say("New numbers on the device"), digits("${all.unknown.size}")) { desk.go(HeadPage.People) }
                    }
                    if (all.people.isNotEmpty()) {
                        Rule()
                        SettingRow(say("Which one is me"), all.people.firstOrNull { it.id == all.me }?.name ?: say("Not said yet")) { desk.go(HeadPage.Me) }
                    }
                }
                Heading(say("Leave"))
                Card(padding = 0) { SettingRow(say("Leave a year")) { desk.go(HeadPage.LeaveRules()) } }
                Heading(say("Tell me"))
                val t = all.tell ?: Tell()
                val phone = desk.phone()
                Card(padding = 0) {
                    SettingRow(say("Who is not here"), t.absentAt?.let { clock(it) } ?: say("Off")) { asking = "absent" }
                    Rule()
                    SettingRow(say("Someone is out too long"), t.outMin?.let { span(it) } ?: say("Off")) { asking = "out-min" }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Someone left early"), null, t.early) { tell(t.copy(early = it)) } }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("Who has no time of leaving"), say("The next morning"), t.noOut) { tell(t.copy(noOut = it)) } }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("The day in short"), say("After the office has ended"), t.summary) { tell(t.copy(summary = it)) } }
                    Rule()
                    Box(Modifier.padding(horizontal = 14.dp)) { Turn(say("The device is cut off"), say("In office time"), t.cutOff) { tell(t.copy(cutOff = it)) } }
                    if (phone != null) {
                        Rule()
                        SettingRow(say("Try news at once"), if (t.push) say("Works") else null) {
                            asking = ""
                            problem = null
                            desk.send("test-push", body("token" to phone), { problem = it }, again)
                        }
                    }
                }
                Text(
                    if (phone != null && t.push) say("This phone is told at once while the device is online, else up to 15 minutes later.") else say("This phone tells you by a notification, up to 15 minutes later. A very strict battery saver can hold it back longer."),
                    color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 8.dp),
                )
                Heading(say("This account"))
                Card(padding = 0) {
                    SettingRow(say("My profile")) { desk.go(HeadPage.Profile) }
                    Rule()
                    SettingRow(say("Change password")) { desk.go(HeadPage.Password) }
                    Rule()
                    SettingRow(if (Tongue.bangla) "English" else "বাংলা", icon = AppIcons.Language) { Tongue.turn(!Tongue.bangla) }
                    Rule()
                    SettingRow(say("Sign out"), icon = AppIcons.Exit) { asking = "out" }
                }
                val close = { asking = "" }
                when (asking) {
                    "late" -> ListOf(say("Late after"), (listOf(0, 5, 10, 15, 20, 30, 45, 60) + h.lateAfter).distinct().sorted().map { listOf("$it", minutes(it)) }, "${h.lateAfter}", close) { hours(h.copy(lateAfter = it.toInt())) }
                    "once" -> ListOf(say("The same face again counts once within"), (listOf(1, 2, 3, 5, 10) + all.looks.onceMin).distinct().sorted().map { listOf("$it", say("{0} minutes", it)) }, "${all.looks.onceMin}", close) { looks(all.looks.copy(onceMin = it.toInt())) }
                    "out-min" -> ListOf(say("Someone is out too long"), listOf(listOf("0", say("Off"))) + (listOf(15, 30, 45, 60, 90, 120) + listOfNotNull(t.outMin)).distinct().sorted().map { listOf("$it", span(it)) }, "${t.outMin ?: 0}", close) { tell(t.copy(outMin = it.toInt().takeIf { m -> m > 0 })) }
                    "absent" -> ClockDialog(timeOf(t.absentAt ?: "10:15"), close, none = say("Off")) { tell(t.copy(absentAt = it.ifEmpty { null })) }
                    "out" -> Certain(signOutAsk(vm), say("Sign out"), close, vm::leaveAll)
                }
            }
        }
    }
}

internal fun timeOf(at: String): LocalTime = runCatching { LocalTime.parse(at) }.getOrDefault(LocalTime.of(9, 0))

@Composable
private fun DeviceCard(device: Device?, pressed: HeadSettings.Pressed?) {
    val state = device?.state ?: "none"
    val good = state == "ok" || state == "quiet"
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(if (good) Ink else Color(0xFF8E1016)).padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Icon(AppIcons.Face, contentDescription = null, Modifier.size(36.dp), tint = Color.White)
        Column(Modifier.weight(1f)) {
            Text(
                when (state) {
                    "ok" -> say("The device is connected")
                    "quiet" -> say("The device is quiet")
                    "cut_off" -> say("The device is cut off")
                    else -> say("Nothing has come from the device yet.")
                },
                color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 21.sp,
            )
            Text(
                if (device?.seen == null) say("The office connects it on the panel, under Settings.") else say("Last heard from: {0}.", seen(device)) + if (state == "quiet") " " + say("It sends only when someone comes.") else "",
                color = Color(0xFFE6F1F9), fontSize = 14.sp, lineHeight = 18.sp,
            )
            if (pressed != null && pressed.all > 0) Text(say("Today a button was pressed {0} times of {1}.", pressed.button, pressed.all), color = Color(0xFFE6F1F9), fontSize = 14.sp, lineHeight = 18.sp)
        }
    }
}

@Composable
internal fun Certain(ask: String, press: String, onClose: () -> Unit, onYes: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    text = { Text(ask, fontSize = 16.sp) },
    confirmButton = {
        LinkButton(press, {
            onClose()
            onYes()
        })
    },
    dismissButton = { LinkButton(say("Cancel"), onClose, muted = true) },
)

@Composable
private fun HolidaysPage(desk: HeadDesk) {
    val got = answer(desk, ASK_SETTINGS)
    val all = got.data as? HeadSettings
    val busy by desk.busy.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    var from by rememberSaveable { mutableStateOf("") }
    var to by rememberSaveable { mutableStateOf("") }
    var title by rememberSaveable { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    var gone by rememberSaveable { mutableStateOf("") }
    val again = { desk.load(ASK_SETTINGS) }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("Other holidays"), onBack = desk::back)
        HeadBody(got, again) {
            if (all == null) return@HeadBody
            Part {
                Heading(say("New holiday"))
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.weight(1f)) {
                            DayField(say("From"), from, {
                                from = it
                                if (to < it) to = it
                            })
                        }
                        Box(Modifier.weight(1f)) { DayField(say("To"), to, { to = it }) }
                    }
                    Words(say("What for"), title, { title = it }, most = 80, single = true)
                    ErrorText(problem)
                    MainButton(say("Add"), {
                        problem = null
                        if (from.isEmpty()) problem = say("Choose the days.") else desk.send("save-holiday", body("from" to from, "to" to to.ifEmpty { from }, "title" to title.trim()), { problem = it }) {
                            from = ""
                            to = ""
                            title = ""
                            again()
                        }
                    }, busy = busy, icon = AppIcons.Plus)
                }
                Heading(say("Holidays of this year"))
                if (all.holidays.isEmpty()) Nothing(say("None yet."), AppIcons.Calendar) else Card(padding = 0) {
                    all.holidays.forEachIndexed { i, day ->
                        if (i > 0) Rule()
                        Row(Modifier.padding(start = 14.dp, end = 4.dp, top = 4.dp, bottom = 4.dp).heightIn(min = 52.dp).alpha(if (day.day < all.today) 0.6f else 1f), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(day.title, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 19.sp)
                                Text(shortDate(day.day), color = c.onSurfaceVariant, fontSize = 13.sp)
                            }
                            LinkButton(say("Remove"), { gone = day.day }, enabled = !busy, muted = true)
                        }
                    }
                }
                if (gone.isNotEmpty()) Certain(say("Take away the holiday of {0}?", shortDate(gone)), say("Remove"), { gone = "" }) {
                    problem = null
                    desk.send("save-holiday", body("from" to gone, "to" to gone, "title" to null), { problem = it }, again)
                }
            }
        }
    }
}

@Composable
private fun PeoplePage(desk: HeadDesk) {
    val got = answer(desk, ASK_SETTINGS)
    val all = got.data as? HeadSettings
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize()) {
        TopBar(say("Staff and device numbers"), onBack = desk::back)
        HeadBody(got, { desk.load(ASK_SETTINGS) }) {
            if (all == null) return@HeadBody
            Part {
                Spacer(Modifier.height(18.dp))
                MainButton(say("Add staff"), { desk.go(HeadPage.Edit()) }, icon = AppIcons.Plus)
                if (all.unknown.isNotEmpty()) {
                    Heading(say("New numbers on the device"))
                    Text(say("They showed their faces, but are not on the list. Press one to add them."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp, modifier = Modifier.padding(bottom = 10.dp))
                    Card(padding = 0) {
                        all.unknown.forEachIndexed { i, one ->
                            if (i > 0) Rule()
                            SettingRow(one.name?.ifBlank { null } ?: say("No name"), say("No. {0}", one.deviceNo), AppIcons.Plus) { desk.go(HeadPage.Edit(name = one.name.orEmpty(), deviceNo = one.deviceNo)) }
                        }
                    }
                }
                Heading(say("On the list"))
                if (all.people.isEmpty()) Nothing(say("Nobody yet."), AppIcons.Person) else Card(padding = 0) {
                    all.people.forEachIndexed { i, one ->
                        if (i > 0) Rule()
                        SettingRow(one.name, one.deviceNo?.let { say("No. {0}", it) } ?: say("No number")) { desk.go(HeadPage.Edit(one.id, one.name, one.post, one.phone.orEmpty(), one.deviceNo.orEmpty())) }
                    }
                }
            }
        }
    }
}

@Composable
private fun EditPage(desk: HeadDesk, page: HeadPage.Edit) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var name by rememberSaveable { mutableStateOf(page.name) }
    var post by rememberSaveable { mutableStateOf(page.post) }
    var phone by rememberSaveable { mutableStateOf(page.phone) }
    var number by rememberSaveable { mutableStateOf(page.deviceNo) }
    var problem by remember { mutableStateOf<String?>(null) }
    var sure by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(if (page.id == null) say("Add staff") else say("Change"), page.name.ifEmpty { null }, onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Words(say("Name"), name, { name = it }, most = 100, single = true)
            Words(say("Post"), post, { post = it }, most = 60, single = true)
            Words(say("Mobile number"), phone, { phone = it }, most = 20, single = true, keyboard = KeyboardType.Phone)
            Column {
                Words(say("Number on the device"), number, { number = it }, most = 40, single = true)
                Text(say("The employee number the device has for this person. Without it nobody is seen."), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 6.dp))
            }
            ErrorText(problem)
            MainButton(say("Save"), {
                problem = null
                desk.send("save-person", body("id" to page.id, "name" to name.trim(), "post" to post.trim(), "phone" to latinDigits(phone).trim().ifEmpty { null }, "device_no" to latinDigits(number).trim().ifEmpty { null }), { problem = it }, desk::back)
            }, busy = busy, icon = AppIcons.Check)
            if (page.id != null) (answer(desk, ASK_SETTINGS).data as? HeadSettings)?.people?.firstOrNull { it.id == page.id }?.let { one ->
                val changed = listOf(name, post, phone, number).map { it.trim() } != listOf(page.name, page.post, page.phone, page.deviceNo).map { it.trim() }
                Card(padding = 0) { SettingRow(say("Office hours"), weekOf(one.hours)) { if (changed) problem = say("Save the change first.") else if (!busy) desk.go(HeadPage.OwnWeek(one.id, one.name)) } }
            }
            if (page.id != null) OwnSignIn(desk, page.id, page.name, page.phone, latinDigits(phone).trim() != latinDigits(page.phone).trim())
            if (page.id != null) QuietButton(say("Take off the list"), { sure = true }, enabled = !busy)
        }
    }
    if (sure) Certain(say("Take {0} off the list? The days until now stay in the reports.", page.name), say("Take off the list"), { sure = false }) {
        problem = null
        desk.send("remove-person", body("id" to page.id), { problem = it }, desk::back)
    }
}

@Composable
private fun PasswordPage(desk: HeadDesk) {
    val busy by desk.busy.collectAsStateWithLifecycle()
    var current by remember { mutableStateOf("") }
    var new by remember { mutableStateOf("") }
    var again by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }
    val save = {
        problem = if (current.isEmpty()) say("Enter your current password.") else newPasswordProblem(new, again, null, current)
        if (problem == null) desk.changePassword(current, new, { problem = it }, desk::back)
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        TopBar(say("Change password"), onBack = { if (!busy) desk.back() })
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = Edge, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            SecretField(current, { current = it.take(200) }, say("Current password"), !busy, false, ImeAction.Next, modifier = PasswordHere)
            SecretField(new, { new = it.take(72) }, say("New password"), !busy, problem != null, ImeAction.Next, modifier = NewPasswordHere)
            StrengthBar(passwordStrength(new))
            SecretField(again, { again = it.take(72) }, say("Confirm password"), !busy, problem != null, ImeAction.Done, save, NewPasswordHere)
            ErrorText(problem)
            MainButton(say("Save"), save, busy = busy, icon = AppIcons.Check)
        }
    }
}
