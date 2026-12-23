package bd.edu.ittc.my.ui

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.Board
import bd.edu.ittc.my.learn.Form
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Letter
import bd.edu.ittc.my.learn.OfficeHome
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.greeting
import bd.edu.ittc.my.util.say
import java.io.File
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The office's part of the app: the staff panel's work, drawn as the website gives it (OfficeController).

@Composable
fun OfficeScreen(vm: AppViewModel) {
    val desk = vm.office ?: return
    val open by desk.open.collectAsStateWithLifecycle()
    BackHandler(enabled = open.size > 1) { desk.back() }
    Pages(null, vm, desk)
}

@Composable
internal fun OfficePage(path: String, leaf: Leaf, s: Place) {
    when (leaf.sheet?.frame?.page) {
        "office.home" -> OfficeHomePage(path, leaf, s)
        "office.board" -> BoardPage(path, leaf, s)
        "office.form" -> FormPage(path, leaf, s)
        "office.message" -> LetterPage(path, leaf, s)
        else -> Unreadable(path, s.lms)
    }
}

/** The website's name of a picture; one this app does not know is a page. */
internal fun officeIcon(name: String): ImageVector = when (name) {
    "bell" -> AppIcons.Bell
    "calendar" -> AppIcons.Calendar
    "mail" -> AppIcons.Mail
    "star" -> AppIcons.Star
    "picture" -> AppIcons.Picture
    "play" -> AppIcons.Video
    "link" -> AppIcons.Link
    "folder" -> AppIcons.Folder
    "chat" -> AppIcons.Chat
    "people" -> AppIcons.Person
    else -> AppIcons.Document
}

@Composable
private fun OfficeHomePage(path: String, leaf: Leaf, s: Place) {
    val home = read(leaf.sheet, OfficeHome.serializer()) ?: return Unreadable(path, s.lms)
    var account by rememberSaveable { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = {
        LightStatusIcons()
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)).background(Ink).statusBarsPadding().padding(start = Edge, end = Edge, top = 16.dp, bottom = 24.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(greeting(LocalTime.now(ZoneId.of("Asia/Dhaka")).hour), color = Color(0xFFA9C4D8), fontSize = 14.sp)
                Text(home.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 27.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
            }
            RoundIcon(AppIcons.Person, say("Your account")) { account = true }
        }
    }) {
        Heading(say("To do now"))
        if (home.todo.isEmpty()) Nothing(say("Nothing is waiting. Well done.")) else Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { home.todo.forEach { BoardRow(it, s) } }
        home.groups.forEach { group ->
            Heading(group.title)
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                // Large letters need wider tiles.
                val across = if (LocalDensity.current.fontScale > 1.2f) 2 else 3
                group.tiles.chunked(across).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        row.forEach { tile -> OfficeTile(tile, Modifier.weight(1f)) { s.lms.go(tile.to) } }
                        repeat(across - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
    if (account) OfficeAccount(home.name, s) { account = false }
}

@Composable
private fun OfficeTile(tile: OfficeHome.Tile, modifier: Modifier, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        modifier.clip(Soft).background(c.surface).border(1.dp, c.outlineVariant, Soft).clickable(role = Role.Button, onClick = onOpen).heightIn(min = 104.dp).padding(horizontal = 6.dp, vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(c.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Icon(officeIcon(tile.icon), contentDescription = null, Modifier.size(21.dp), tint = c.primary) }
        Text(tile.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
    }
}

@Composable
private fun OfficeAccount(name: String, s: Place, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Dialog(onClose) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(c.surface).padding(vertical = 18.dp)) {
            Text(name, color = c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, modifier = Modifier.padding(horizontal = 20.dp).semantics { heading() })
            Text(say("College office"), color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.padding(horizontal = 20.dp).padding(bottom = 10.dp))
            AccountRow(AppIcons.Language, if (Tongue.bangla) "English" else "বাংলা") {
                Tongue.turn(!Tongue.bangla)
                onClose()
            }
            AccountRow(AppIcons.Exit, say("Sign out"), s.vm::leaveOffice)
        }
    }
}

@Composable
private fun BoardPage(path: String, leaf: Leaf, s: Place) {
    val board = read(leaf.sheet, Board.serializer()) ?: return Unreadable(path, s.lms)
    PageBody(path, leaf, s.lms, top = { Hero(board.title, board.sub, onBack = s.back) }) {
        Spacer(Modifier.height(18.dp))
        board.add?.let {
            MainButton(it.title, { s.lms.go(it.to) }, icon = AppIcons.Plus)
            Spacer(Modifier.height(16.dp))
        }
        if (board.rows.isEmpty()) Nothing(board.none ?: say("Nothing here yet."))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            board.rows.forEachIndexed { i, row ->
                if (row.group != null && row.group != board.rows.getOrNull(i - 1)?.group) Heading(row.group)
                BoardRow(row, s)
            }
        }
        More(path, leaf, s.lms)
    }
}

@Composable
private fun BoardRow(row: Board.Row, s: Place) {
    val c = MaterialTheme.colorScheme
    Card(onClick = row.to?.let { to -> { s.lms.go(to) } }, padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(c.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Icon(officeIcon(row.icon), contentDescription = null, Modifier.size(20.dp), tint = c.primary) }
            Column(Modifier.weight(1f)) {
                Text(row.title, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                if (row.sub.isNotEmpty()) Text(row.sub, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            row.tag?.let { Tag(it, row.tone) }
        }
        if (row.tel != null || row.email != null) Reach(row.tel, row.email, Modifier.padding(top = 12.dp))
    }
}

/** The ways to answer somebody. [phone] is 8801... */
@Composable
private fun Reach(phone: String?, email: String?, modifier: Modifier = Modifier) {
    val uri = LocalUriHandler.current
    fun open(address: String) {
        runCatching { uri.openUri(address) }
    }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (phone != null) {
            QuietButton(say("Call"), { open("tel:+$phone") }, Modifier.weight(1f))
            QuietButton("WhatsApp", { open("https://wa.me/$phone") }, Modifier.weight(1f))
        }
        if (email != null && phone == null) QuietButton(say("Write an email"), { open("mailto:$email") }, Modifier.weight(1f))
    }
}

@Composable
private fun LetterPage(path: String, leaf: Leaf, s: Place) {
    val c = MaterialTheme.colorScheme
    val one = read(leaf.sheet, Letter.serializer()) ?: return Unreadable(path, s.lms)
    val busy by s.lms.busy.collectAsStateWithLifecycle()
    PageBody(path, leaf, s.lms, top = { Hero(one.title, one.sub, onBack = s.back) }) {
        Spacer(Modifier.height(18.dp))
        Card {
            SelectionContainer {
                Column {
                    Text(one.contact, color = c.primary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(one.text, color = c.onSurface, fontSize = 16.sp, lineHeight = 23.sp, modifier = Modifier.padding(top = 10.dp))
                }
            }
        }
        Reach(one.tel, one.email, Modifier.padding(top = 14.dp))
        Spacer(Modifier.height(18.dp))
        one.by?.let { Text(it, color = toneInk("g"), fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.padding(bottom = 10.dp)) }
        fun mark() = s.lms.send(one.send, JsonObject(mapOf("answered" to JsonPrimitive(!one.done)))) { s.lms.load(path) }
        if (one.done) QuietButton(say("Put it back in waiting"), ::mark, enabled = one.send !in busy) else MainButton(say("I have answered it"), ::mark, busy = one.send in busy, icon = AppIcons.Check)
    }
}

/** A picture of the website, by its address. */
@Composable
internal fun NetPicture(url: String, lms: Academic, modifier: Modifier) {
    val come = coming(Attached(url = url, name = "a." + url.substringBefore('?').substringAfterLast('.', "webp")), lms)
    Drawing(come.file, modifier, failed = come.error != null)
}

@Composable
private fun Drawing(file: File?, modifier: Modifier, failed: Boolean = false) {
    val c = MaterialTheme.colorScheme
    val picture by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, file) { value = file?.let { withContext(Dispatchers.IO) { readPicture(it, 900)?.asImageBitmap() } } }
    Box(modifier.clip(Soft).background(c.surfaceVariant), contentAlignment = Alignment.Center) {
        val shown = picture
        when {
            shown != null -> Image(shown, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
            failed -> Icon(AppIcons.Picture, contentDescription = null, Modifier.size(28.dp), tint = c.onSurfaceVariant)
            else -> CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 3.dp)
        }
    }
}

/** One picture: taken now, or chosen from the phone. It is made small enough before it is sent. */
@Composable
internal fun PictureField(f: Form.Field, typed: Typed, lms: Academic) {
    val c = MaterialTheme.colorScheme
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    var bringing by remember { mutableIntStateOf(0) }
    var problem by remember { mutableStateOf<String?>(null) }
    var shot by rememberSaveable { mutableStateOf<String?>(null) }
    val chosen = typed[f.name]?.takeIf { it.isNotEmpty() }?.let(::File)?.takeIf { it.isFile }
    val gone = !typed["${f.name}_gone"].isNullOrEmpty()

    fun take(from: Uri) {
        problem = null
        scope.launch {
            bringing++
            val file = files.page(from)
            if (file == null || file.extension == "pdf") problem = say("This is not a picture this phone can read.") else typed[f.name] = file.path
            bringing--
        }
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val picture = shot?.let(::File)
        shot = null
        if (taken && picture != null && picture.length() > 0) take(files.address(picture))
    }
    val chooser = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(::take) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(f.label, color = c.onBackground, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
        val frame = Modifier.fillMaxWidth().height(190.dp)
        when {
            chosen != null -> Drawing(chosen, frame)
            f.value.isNotEmpty() && !gone -> NetPicture(f.value, lms, frame)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuietButton(say("Take a photo"), {
                val place = files.newShot()
                shot = place.path
                runCatching { camera.launch(files.address(place)) }.onFailure { problem = say("This phone has no app that opens it.") }
            }, Modifier.weight(1f), enabled = bringing == 0)
            QuietButton(say("From gallery"), { runCatching { chooser.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }.onFailure { problem = say("This phone has no app that opens it.") } }, Modifier.weight(1f), enabled = bringing == 0)
        }
        if (bringing > 0) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
        if (chosen != null || (f.value.isNotEmpty() && !gone)) {
            LinkButton(say("Remove the picture"), { if (chosen != null) typed[f.name] = "" else typed["${f.name}_gone"] = f.name }, muted = true)
        }
        problem?.let { Text(it, color = c.error, fontSize = 14.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) }
    }
}
