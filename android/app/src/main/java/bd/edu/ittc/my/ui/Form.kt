package bd.edu.ittc.my.ui

import android.content.ActivityNotFoundException
import android.net.Uri
import android.webkit.MimeTypeMap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Form
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.util.Locale
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// A teacher's forms, drawn as the website gives them, and the parts they are made of.

/** What is typed on a [page], by its fields' names. It stays while other pages are looked at, until it is sent. */
@Stable
internal class Typed(private val lms: Academic, private val page: String) {
    private val all = mutableStateMapOf<String, String>().apply { lms.drafts.forEach { (key, value) -> if (key.startsWith("$page#")) put(key.removePrefix("$page#"), value) } }

    operator fun get(name: String): String? = all[name]

    operator fun set(name: String, value: String) {
        all[name] = value
        lms.drafts["$page#$name"] = value
    }

    val any: Boolean get() = all.isNotEmpty()

    /** The names of what was typed. */
    val names: Set<String> get() = all.keys

    fun clear() {
        all.clear()
        lms.drafts.keys.removeAll { it.startsWith("$page#") }
    }
}

@Composable
internal fun typed(lms: Academic, page: String): Typed = remember(lms, page) { Typed(lms, page) }

@Composable
internal fun FormPage(path: String, leaf: Leaf, s: Place) {
    val form = read(leaf.sheet, Form.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = { Hero(form.title, form.sub) }) {
        Spacer(Modifier.height(18.dp))
        form.note?.let {
            Tip(it)
            Spacer(Modifier.height(16.dp))
        }
        Fields(form, path, path, leaf, s)
        form.many?.let {
            Heading(it.title)
            Fields(it, "many:$path", path, leaf, s)
        }
        form.drop?.let { Sure(it.title, form.ask ?: say("Delete it for good?"), it.to, path, s, press = if (form.ask != null) it.title else say("Delete")) }
    }
}

@Composable
private fun Fields(form: Form, name: String, path: String, leaf: Leaf, s: Place) {
    val typed = typed(s.lms, name)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    var problem by remember { mutableStateOf<String?>(null) }
    fun of(field: Form.Field) = typed[field.name] ?: field.value
    val shown = form.fields.filter { f -> f.on.isEmpty() || form.fields.firstOrNull { it.name == f.on[0] }?.let(::of) in f.on.drop(1) }
    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        var all by rememberSaveable(name) { mutableStateOf(false) }
        val (later, now) = shown.partition { it.more }
        now.forEach { f -> key(f.name) { FieldOf(f, of(f), typed, s.lms) } }
        if (later.isNotEmpty()) {
            QuietButton(if (all) say("Fewer options") else say("More options"), { all = !all }, soft = true)
            if (all) later.forEach { f -> key(f.name) { FieldOf(f, of(f), typed, s.lms) } }
        }
        ErrorText(problem)
        // One that is only to be read.
        if (form.send.isNotEmpty()) MainButton(form.press, {
            problem = null
            val files = shown.filter { it.kind == "file" || it.kind == "files" || it.kind == "picture" }.flatMap { f ->
                pathsOf(typed[f.name]).mapIndexed { i, file -> (if (f.kind == "files") "${f.name}[$i]" else f.name) to file }
            }
            val each: ((File) -> Unit)? = if (!form.each) null else { file ->
                // Those that did not go are still chosen.
                shown.filter { it.kind == "files" }.forEach { f -> typed[f.name] = (pathsOf(typed[f.name]) - file).joinToString("\n") { it.path } }
                file.delete()
            }
            val body = bodyOf(shown, typed::get).let { if (form.each && files.isNotEmpty()) JsonObject(it + ("count" to JsonPrimitive(files.size))) else it }
            s.lms.send(form.send, body, files = files, sent = each, failed = { problem = it }) { done ->
                // With a notice it was not taken.
                if (done.notice == null) {
                    files.forEach { (_, file) -> file.delete() }
                    typed.clear()
                    s.lms.follow(done.to, path)
                }
            }
        }, enabled = leaf.fresh, busy = form.send in busy, icon = AppIcons.Check)
    }
}

/** The files chosen, those still on the phone. */
internal fun pathsOf(typed: String?): List<File> = typed.orEmpty().split('\n').filter { it.isNotEmpty() }.map(::File).filter { it.isFile }

private fun rowsOf(f: Form.Field, typed: (String) -> String?): Int = maxOf(f.rows.size, typed("${f.name}.count")?.toIntOrNull() ?: 0, if (f.kind == "answers") 4 else 1)

private fun cell(f: Form.Field, i: Int, j: Int, typed: (String) -> String?): String = typed("${f.name}[$i][$j]") ?: f.rows.getOrNull(i)?.getOrNull(j).orEmpty()

private fun pickedOf(f: Form.Field, typed: (String) -> String?): List<Long> = typed(f.name)?.split(',')?.mapNotNull { it.toLongOrNull() } ?: f.picked

/** What the form at the website has for these fields. */
internal fun bodyOf(fields: List<Form.Field>, typed: (String) -> String?): JsonObject = JsonObject(
    buildMap {
        fields.forEach { f ->
            when (f.kind) {
                "note" -> Unit
                // Those it had that are to go.
                "file", "files", "picture" -> typed("${f.name}_gone")?.takeIf { it.isNotEmpty() }?.let { put("${f.name}_gone", JsonPrimitive(it)) }
                "points" -> put(f.name, JsonArray(List(rowsOf(f, typed)) { i -> JsonArray(List(2) { j -> JsonPrimitive(latinDigits(cell(f, i, j, typed)).trim()) }) }))
                "answers" -> {
                    put(f.name, JsonArray(List(rowsOf(f, typed)) { i -> JsonPrimitive(cell(f, i, 0, typed).trim()) }))
                    put("right", JsonPrimitive(typed(f.name) ?: f.value))
                }
                "pick" -> put(f.name, JsonArray(pickedOf(f, typed).map { JsonPrimitive(it) }))
                "number" -> put(f.name, JsonPrimitive(latinDigits(typed(f.name) ?: f.value).trim()))
                else -> put(f.name, JsonPrimitive((typed(f.name) ?: f.value).trim()))
            }
        }
    },
)

@Composable
private fun FieldOf(f: Form.Field, value: String, typed: Typed, lms: Academic) {
    val c = MaterialTheme.colorScheme
    Column {
        when (f.kind) {
            "area" -> Words(f.label, value, { typed[f.name] = it }, lines = 5, most = f.most ?: 5000)
            "number" -> Words(f.label, value, { typed[f.name] = it }, most = 6, single = true, keyboard = KeyboardType.Number)
            "date" -> DayField(f.label, value, { typed[f.name] = it }, empty = !f.required)
            "time" -> Column {
                val (day, clock) = value.split('T').let { it[0] to it.getOrElse(1) { "09:00" } }
                Label(f.label)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1.4f)) { DayField(null, day, { typed[f.name] = "${it}T$clock" }, about = f.label) }
                    Box(Modifier.weight(1f)) { ClockField(clock, f.label) { typed[f.name] = "${day}T$it" } }
                }
            }
            "choice" -> Choice(f.label, f.options, value) { typed[f.name] = it }
            "check" -> Turn(f.label, null, value == "1") { typed[f.name] = if (it) "1" else "" }
            "file", "files" -> FileField(f, typed)
            "picture" -> PictureField(f, typed, lms)
            "stars" -> StarsField(f.label, value.toIntOrNull() ?: 0) { typed[f.name] = "$it" }
            "note" -> {
                Label(f.label)
                Tip(f.value)
            }
            "points" -> PointsField(f, typed)
            "answers" -> AnswersField(f, value, typed)
            "pick" -> PickField(f, typed)
            else -> Words(f.label, value, { typed[f.name] = it }, most = f.most ?: 200, single = true)
        }
        f.help?.let { Text(it, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 6.dp)) }
    }
}

@Composable
internal fun Label(text: String) = Text(text, color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.padding(bottom = 6.dp))

/** Looks as a text field, and opens something when it is pressed. */
@Composable
internal fun Opener(text: String, icon: ImageVector, about: String, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft).clickable(role = Role.Button, onClickLabel = say("Choose"), onClick = onOpen).semantics { contentDescription = "$about: $text" }.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(text, color = c.onSurface, fontSize = 16.sp, modifier = Modifier.weight(1f))
        Icon(icon, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
    }
}

/** A day, "2026-12-22". [empty]: it may also be none. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DayField(label: String?, day: String, onChange: (String) -> Unit, empty: Boolean = false, about: String = label.orEmpty()) {
    var picking by rememberSaveable { mutableStateOf(false) }
    Column {
        if (label != null) Label(label)
        Opener(if (day.isEmpty()) say("No day chosen") else shortDate(day), AppIcons.Calendar, about) { picking = true }
    }
    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = runCatching { LocalDate.parse(day).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrNull())
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                LinkButton(say("Choose"), {
                    state.selectedDateMillis?.let { onChange(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                    picking = false
                })
            },
            dismissButton = {
                if (empty && day.isNotEmpty()) {
                    LinkButton(say("No day"), {
                        onChange("")
                        picking = false
                    }, muted = true)
                }
                LinkButton(say("Cancel"), { picking = false }, muted = true)
            },
        ) { DatePicker(state) }
    }
}

/** A time of day, "14:30". */
@Composable
private fun ClockField(at: String, about: String, onChange: (String) -> Unit) {
    var picking by rememberSaveable { mutableStateOf(false) }
    val time = runCatching { LocalTime.parse(at) }.getOrDefault(LocalTime.of(9, 0))
    Opener(clockWords(time), AppIcons.Clock, about) { picking = true }
    if (picking) {
        ClockDialog(time, { picking = false }) {
            onChange(it)
            picking = false
        }
    }
}

/** Asks for a time of day. [none]: the words of a button for no time at all, which gives "". */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ClockDialog(time: LocalTime, onClose: () -> Unit, none: String? = null, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val state = rememberTimePickerState(time.hour, time.minute, is24Hour = false)
    AlertDialog(
        onDismissRequest = onClose,
        text = { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TimePicker(state, colors = TimePickerDefaults.colors(clockDialColor = c.surfaceVariant, periodSelectorSelectedContainerColor = c.primary, periodSelectorSelectedContentColor = c.onPrimary, timeSelectorUnselectedContainerColor = c.surfaceVariant)) } },
        confirmButton = {
            LinkButton(say("Choose"), { onPick(String.format(Locale.US, "%02d:%02d", state.hour, state.minute)) })
        },
        dismissButton = {
            if (none != null) LinkButton(none, { onPick("") }, muted = true)
            LinkButton(say("Cancel"), onClose, muted = true)
        },
    )
}

/** "2:30 PM". */
internal fun clockWords(at: LocalTime): String = clock(at.toString())

/** One of [options], [[value, name], ...]: a few as chips, more in a list of their own. */
@Composable
internal fun Choice(label: String, options: List<List<String>>, value: String, onPick: (String) -> Unit) {
    val all = options.filter { it.size == 2 }
    if (all.size <= 4) {
        Column(Modifier.selectableGroup()) {
            Label(label)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { all.forEach { (key, name) -> Chip(name, key == value) { onPick(key) } } }
        }
        return
    }
    var open by rememberSaveable { mutableStateOf(false) }
    Column {
        Label(label)
        Opener(all.firstOrNull { it[0] == value }?.get(1) ?: say("Choose"), AppIcons.Next, label) { open = true }
    }
    if (open) {
        ListOf(label, all, value, { open = false }) {
            open = false
            onPick(it)
        }
    }
}

/** A list to choose one from, over the page. */
@Composable
internal fun ListOf(title: String, options: List<List<String>>, value: String?, onClose: () -> Unit, onPick: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    Dialog(onClose) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(c.surface).padding(vertical = 18.dp)) {
            Text(title, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, modifier = Modifier.padding(horizontal = 20.dp).padding(bottom = 8.dp).semantics { heading() })
            Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()).selectableGroup()) {
                options.forEach { (key, name) ->
                    val on = key == value
                    Row(Modifier.fillMaxWidth().background(if (on) c.primary.copy(alpha = 0.10f) else Color.Transparent).selectable(on, role = Role.RadioButton) { onPick(key) }.heightIn(min = 52.dp).padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(name, color = c.onSurface, fontWeight = if (on) FontWeight.Bold else FontWeight.Medium, fontSize = 16.sp, modifier = Modifier.weight(1f))
                        if (on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
                    }
                }
            }
        }
    }
}

/** Yes or no. */
@Composable
internal fun Turn(name: String, sub: String?, on: Boolean, onTurn: (Boolean) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clip(Soft).toggleable(on, role = Role.Switch, onValueChange = onTurn).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            Text(name, color = c.onBackground, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp)
            if (sub != null) Text(sub, color = c.onSurfaceVariant, fontSize = 13.sp)
        }
        Switch(on, null, colors = SwitchDefaults.colors(uncheckedTrackColor = c.surface, uncheckedThumbColor = c.onSurfaceVariant, uncheckedBorderColor = c.outline))
    }
}

@Composable
private fun FileField(f: Form.Field, typed: Typed) {
    val c = MaterialTheme.colorScheme
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    var bringing by remember { mutableIntStateOf(0) }
    var problem by remember { mutableStateOf<String?>(null) }
    val chosen = pathsOf(typed[f.name])
    val many = f.kind == "files"

    fun add(from: List<Uri>) {
        problem = null
        scope.launch {
            bringing++
            from.forEach { uri ->
                val file = files.whole(uri)
                when {
                    file == null -> problem = say("This file cannot be read.")
                    f.accept.isNotEmpty() && file.extension.lowercase() !in f.accept -> {
                        problem = say("This type of file is not taken: {0}", file.name)
                        file.delete()
                    }
                    !many -> typed[f.name] = file.path
                    pathsOf(typed[f.name]).size < (f.most ?: 20) -> typed[f.name] = (pathsOf(typed[f.name]) + file).joinToString("\n") { it.path }
                    else -> problem = say("At most {0} files.", f.most ?: 20)
                }
            }
            bringing--
        }
    }
    val one = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { uri -> add(listOf(uri)) } }
    val several = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { add(it) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(f.label, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
        val gone = typed["${f.name}_gone"].orEmpty().split(',').filter { it.isNotEmpty() }
        f.had.filter { it.size == 2 && it[0] !in gone }.forEach { (key, name) ->
            // One file takes the place of the other.
            if (many || chosen.isEmpty()) FileRow(name, null) { typed["${f.name}_gone"] = (gone + key).joinToString(",") }
        }
        chosen.forEach { file ->
            FileRow(file.name, sizeOf(file.length())) {
                typed[f.name] = (chosen - file).joinToString("\n") { it.path }
                file.delete()
            }
        }
        if (bringing > 0) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
        QuietButton(if (chosen.isEmpty()) say("Choose a file") else if (many) say("Choose more") else say("Choose another file"), {
            // Phones name sounds and pictures in many ways; one unknown type opens them all. [add] looks at each.
            val known = f.accept.map { MimeTypeMap.getSingleton().getMimeTypeFromExtension(it) ?: "*/*" }.map { if (it.startsWith("audio/") || it.startsWith("image/")) it.substringBefore('/') + "/*" else it }
            val kinds = if (known.isEmpty() || "*/*" in known) arrayOf("*/*") else known.distinct().toTypedArray()
            try {
                if (many) several.launch(kinds) else one.launch(kinds)
            } catch (_: ActivityNotFoundException) {
                problem = say("This phone has no app that opens it.")
            }
        }, enabled = bringing == 0)
        problem?.let { Text(it, color = c.error, fontSize = 14.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) }
    }
}

@Composable
private fun FileRow(name: String, size: String?, onOut: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Icon(AppIcons.Document, contentDescription = null, Modifier.size(20.dp), tint = c.primary)
        Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
            Text(name, color = c.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (size != null) Text(size, color = c.onSurfaceVariant, fontSize = 12.5.sp)
        }
        Small(AppIcons.Cross, say("Remove {0}", name), true, 0f, onOut)
    }
}

/** What the marks are for, and how many. */
@Composable
private fun PointsField(f: Form.Field, typed: Typed) {
    val n = rowsOf(f, typed::get)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Label(f.label)
        repeat(n) { i ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.weight(1f)) { Bare(cell(f, i, 0, typed::get), say("What for, line {0}", i + 1), 100) { typed["${f.name}[$i][0]"] = it } }
                Box(Modifier.width(84.dp)) { Bare(cell(f, i, 1, typed::get), say("How many, line {0}", i + 1), 3, KeyboardType.Number) { typed["${f.name}[$i][1]"] = it } }
            }
        }
        if (n < 12) LinkButton(say("Add a line"), { typed["${f.name}.count"] = "${n + 1}" })
    }
}

/** The answers to choose from, and which is right. */
@Composable
private fun AnswersField(f: Form.Field, right: String, typed: Typed) {
    val c = MaterialTheme.colorScheme
    val n = rowsOf(f, typed::get)
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Label(f.label)
        repeat(n) { i ->
            val on = right == "$i"
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val name = say("Answer {0} is right", i + 1)
                Box(Modifier.size(48.dp).clip(CircleShape).selectable(on, role = Role.RadioButton) { typed[f.name] = "$i" }.semantics { contentDescription = name }, contentAlignment = Alignment.Center) {
                    Box(Modifier.size(28.dp).clip(CircleShape).background(if (on) Good else Color.Transparent).border(2.dp, if (on) Good else c.outline, CircleShape), contentAlignment = Alignment.Center) {
                        if (on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(17.dp), tint = Color.White)
                    }
                }
                Box(Modifier.weight(1f)) { Bare(cell(f, i, 0, typed::get), say("Answer {0}", i + 1), 300) { typed["${f.name}[$i][0]"] = it } }
            }
        }
        if (n < (f.most ?: 6)) LinkButton(say("Add an answer"), { typed["${f.name}.count"] = "${n + 1}" })
    }
}

/** Some of many: the questions of a quiz, by chapter. */
@Composable
private fun PickField(f: Form.Field, typed: Typed) {
    val c = MaterialTheme.colorScheme
    val picked = pickedOf(f, typed::get)
    fun put(all: List<Long>) {
        typed[f.name] = all.joinToString(",")
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(f.label + if (picked.isEmpty()) "" else ": " + say("{0} chosen", picked.size), color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
        f.groups.forEach { group ->
            val ids = group.rows.map { it.id }
            val all = ids.all { it in picked }
            Card(padding = 0) {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(group.title, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    LinkButton(if (all) say("None of them") else say("All of them"), { put(if (all) picked - ids.toSet() else (picked + ids).distinct()) })
                }
                group.rows.forEach { q ->
                    val on = q.id in picked
                    Box(Modifier.fillMaxWidth().height(1.dp).background(c.outlineVariant))
                    Row(Modifier.fillMaxWidth().toggleable(on, role = Role.Checkbox) { put(if (it) picked + q.id else picked - q.id) }.heightIn(min = 52.dp).padding(horizontal = 14.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.size(24.dp).clip(RoundedCornerShape(7.dp)).background(if (on) c.primary else Color.Transparent).border(2.dp, if (on) c.primary else c.outline, RoundedCornerShape(7.dp)), contentAlignment = Alignment.Center) {
                            if (on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(15.dp), tint = c.onPrimary)
                        }
                        Text(q.name, color = c.onSurface, fontSize = 15.sp, lineHeight = 20.sp, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

/** A small field without a name above it. [hint] shows while it is empty. */
@Composable
internal fun Bare(value: String, about: String, most: Int, keyboard: KeyboardType = KeyboardType.Text, hint: String = "", onChange: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val number = keyboard != KeyboardType.Text
    BasicTextField(
        value, { onChange(it.take(most)) },
        Modifier.fillMaxWidth().semantics { contentDescription = about },
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.onSurface, fontSize = 16.sp, fontWeight = if (number) FontWeight.Bold else FontWeight.Normal, textAlign = if (number) TextAlign.Center else TextAlign.Start),
        cursorBrush = SolidColor(c.primary),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, keyboardType = keyboard),
        decorationBox = { field ->
            Box(Modifier.clip(RoundedCornerShape(12.dp)).background(c.surface).border(1.dp, c.outlineVariant, RoundedCornerShape(12.dp)).heightIn(min = 50.dp).padding(horizontal = if (number) 4.dp else 14.dp), contentAlignment = if (number) Alignment.Center else Alignment.CenterStart) {
                if (value.isEmpty()) Text(hint, color = c.onSurfaceVariant, fontSize = 15.sp)
                field()
            }
        },
    )
}
