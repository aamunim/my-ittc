package bd.edu.ittc.my.ui

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.ExifInterface
import android.media.MediaPlayer
import android.os.ParcelFileDescriptor
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.LifecycleStartEffect
import bd.edu.ittc.my.MyIttcApp
import bd.edu.ittc.my.Page
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.learn.LearnFiles
import bd.edu.ittc.my.learn.Pin
import bd.edu.ittc.my.marks
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

// What the LMS's pages show besides words: PDFs, pictures, voices and videos.

/** The phone's own files of the LMS. */
@Composable
internal fun phoneFiles(): LearnFiles {
    val context = LocalContext.current
    return remember { (context.applicationContext as MyIttcApp).learnFiles }
}

/** A file on its way to the phone: how much of it is here, then the file, or why it did not come. */
internal class Coming(val part: Float = 0f, val file: File? = null, val error: String? = null)

/** Brings [file] to be read here. Pressing "Try again" changes [turn]. */
@Composable
internal fun coming(file: Attached, lms: Academic, turn: Int = 0): Coming {
    val files = phoneFiles()
    val state by produceState(Coming(), file.url, file.size, turn) {
        files.ofRepo(file)?.let {
            value = Coming(1f, it)
            return@produceState
        }
        val place = files.toRead(file)
        value = if (place.isNew()) {
            Coming(1f, place)
        } else {
            value = Coming()
            try {
                lms.bring(file.url, place) { value = Coming(it) }
                Coming(1f, place)
            } catch (e: ApiException) {
                if (place.isFile) Coming(1f, place) else Coming(error = e.message)
            } catch (_: SignedOut) {
                Coming(error = errorText("unauthorized"))
            }
        }
    }
    return state
}

/** The teacher may put another file in its place, so an older one is brought again. */
private fun File.isNew() = isFile && System.currentTimeMillis() - lastModified() < 12 * 3600_000L

/** The words of a lesson: paragraphs, lines that begin with a dash as a list, and links (Learn::text). */
@Composable
internal fun Prose(text: String?, onLink: (String) -> Unit, modifier: Modifier = Modifier) {
    if (text.isNullOrBlank()) return
    val c = MaterialTheme.colorScheme
    val parts = remember(text) { proseOf(text) }
    SelectionContainer(modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            parts.forEach { (list, lines) ->
                if (list) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        lines.forEach { line ->
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Box(Modifier.padding(top = 9.dp).size(6.dp).clip(CircleShape).background(c.primary))
                                Text(linked(line, c.primary, onLink), color = c.onBackground, fontSize = 16.sp, lineHeight = 25.sp, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                } else {
                    Text(linked(lines.joinToString("\n"), c.primary, onLink), color = c.onBackground, fontSize = 16.sp, lineHeight = 25.sp)
                }
            }
        }
    }
}

private val DASH = Regex("^\\s*[-•*]\\s+")
private val WEB = Regex("https://[^\\s<]+[^\\s<.,;:!?)।]")

/** Its paragraphs: is it a list, and its lines. */
internal fun proseOf(text: String): List<Pair<Boolean, List<String>>> = text.trim().split(Regex("(?:\\r?\\n){2,}")).filter { it.isNotBlank() }.map { part ->
    val lines = part.split(Regex("\\r?\\n"))
    val list = lines.all { DASH.containsMatchIn(it) }
    list to if (list) lines.map { it.replaceFirst(DASH, "") } else lines
}

private fun linked(text: String, colour: Color, onLink: (String) -> Unit): AnnotatedString = buildAnnotatedString {
    var at = 0
    WEB.findAll(text).forEach { m ->
        append(text.substring(at, m.range.first))
        withLink(LinkAnnotation.Clickable("web", TextLinkStyles(SpanStyle(color = colour, textDecoration = TextDecoration.Underline))) { onLink(m.value) }) { append(m.value) }
        at = m.range.last + 1
    }
    append(text.substring(at))
}

/** A video of YouTube, or of Google [drive], in its own small player. It can fill the screen. [from]: it plays at once, from that second. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun Film(id: String, title: String, site: String, onLink: (String) -> Unit, from: Int? = null, drive: Boolean = false) {
    val open by rememberUpdatedState(onLink)
    var web by remember { mutableStateOf<WebView?>(null) }
    var full by remember { mutableStateOf<Pair<View, WebChromeClient.CustomViewCallback>?>(null) }
    var fallen by remember { mutableIntStateOf(0) }
    LifecycleStartEffect(web) {
        web?.onResume()
        onStopOrDispose { web?.onPause() }
    }
    Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(Soft).background(Color.Black)) {
        key(id, fallen) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    WebView(context).apply {
                        setBackgroundColor(android.graphics.Color.BLACK)
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.allowFileAccess = false
                        settings.mediaPlaybackRequiresUserGesture = from == null
                        settings.allowContentAccess = false
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                if (!request.isForMainFrame) return false
                                open(request.url.toString())
                                return true
                            }

                            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                                web = null
                                fallen++
                                return true
                            }
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                                full = view to callback
                            }

                            override fun onHideCustomView() {
                                full = null
                            }
                        }
                        // YouTube plays only for a page that says who it is.
                        loadDataWithBaseURL("$site/", filmPage(id, from, drive), "text/html", "utf-8", null)
                        web = this
                    }
                },
                update = { it.contentDescription = title },
                onRelease = {
                    if (web === it) web = null
                    it.stopLoading()
                    it.destroy()
                },
            )
        }
    }
    full?.let { (view, callback) -> FullScreen(view) { callback.onCustomViewHidden() } }
}

internal fun filmPage(id: String, from: Int? = null, drive: Boolean = false): String {
    val video = id.filter { it.isLetterOrDigit() || it == '-' || it == '_' }
    val src = if (drive) "https://drive.google.com/file/d/$video/preview" else "https://www.youtube-nocookie.com/embed/$video?rel=0&playsinline=1${if (from == null) "" else "&start=$from&autoplay=1"}"
    return """<!doctype html><meta name="viewport" content="width=device-width"><meta name="referrer" content="strict-origin-when-cross-origin"><style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%;display:block}</style><iframe src="$src" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>"""
}

/** A file on its page: a picture or a voice at once, a PDF as a button that opens it. */
@Composable
internal fun Shown(file: Attached, title: String, lms: Academic, pins: List<Pin> = emptyList()) {
    when (file.kind) {
        "picture" -> Photo(file, title, lms, pins)
        "audio" -> Voice(file, lms)
        "pdf" -> Paper(file, title, lms, pins)
        else -> Unit
    }
}

@Composable
private fun Paper(file: Attached, title: String, lms: Academic, pins: List<Pin>) {
    val c = MaterialTheme.colorScheme
    var open by rememberSaveable(file.url) { mutableStateOf(false) }
    // The page it was left at is found again.
    val place = rememberLazyListState()
    Card(onClick = { open = true }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(width = 44.dp, height = 56.dp).clip(RoundedCornerShape(8.dp)).background(c.error.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) { Text("PDF", color = c.error, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp) }
            Column(Modifier.weight(1f)) {
                Text(say("Read it here"), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Text(listOf(file.name, file.size).filter { it.isNotEmpty() }.joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Icon(AppIcons.Next, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
        }
    }
    if (open) Reader(listOf(file), title, lms, pins, place) { open = false }
}

/** How a teacher marks what is read: a press on a page at [at] (0 to 1), or on a mark. [bar] is under the pages. */
internal class Marking(val at: (Attached, Int, Offset) -> Unit, val out: (Pin) -> Unit, val bar: @Composable () -> Unit)

/** A page to read: of an open PDF, or a picture. */
private class Side(val file: Attached, val book: Book? = null, val n: Int = 0)

/** Files over the whole screen: their pages one under the other, larger with two fingers or the buttons. */
@Composable
internal fun Reader(files: List<Attached>, title: String, lms: Academic, pins: List<Pin>, place: LazyListState, marking: Marking? = null, onClose: () -> Unit) {
    var turn by remember { mutableIntStateOf(0) }
    var zoom by rememberSaveable { mutableFloatStateOf(1f) }
    val opened = files.map { file -> key(file.url) { file to if (file.kind == "pdf") opened(file, lms, turn) else null } }
    // A PDF is one side until its pages are known.
    val sides = opened.flatMap { (file, come) -> come?.second?.getOrNull()?.let { book -> List(book.count) { Side(file, book, it) } } ?: listOf(Side(file)) }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(pale)) {
            Row(Modifier.fillMaxWidth().background(Ink).statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RoundIcon(AppIcons.Back, say("Back"), onClose)
                Column(Modifier.weight(1f)) {
                    Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val at by remember(place) { derivedStateOf { place.firstVisibleItemIndex } }
                    Text(say("Page {0} of {1}", minOf(at + 1, sides.size), sides.size), color = Color.White.copy(alpha = 0.8f), fontSize = 12.5.sp)
                }
                RoundIcon(AppIcons.Minus, say("Smaller")) { zoom = (zoom / 1.4f).coerceAtLeast(1f) }
                RoundIcon(AppIcons.Plus, say("Larger")) { zoom = (zoom * 1.4f).coerceAtMost(MOST) }
            }
            val fingers = rememberTransformableState { by, _, _ -> zoom = (zoom * by).coerceIn(1f, MOST) }
            BoxWithConstraints(Modifier.fillMaxWidth().weight(1f).clipToBounds().transformable(fingers, canPan = { false })) {
                val wide = maxWidth
                Box(Modifier.fillMaxSize().horizontalScroll(rememberScrollState())) {
                    LazyColumn(Modifier.width(wide * zoom).fillMaxHeight(), state = place, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(sides) { side ->
                            val book = side.book
                            when {
                                book != null -> Leaflet(book, side.n, wide, pins.filter { it.f == side.file.id && it.p == side.n + 1 }, marking, side.file)
                                side.file.kind == "pdf" -> {
                                    val (come, failed) = opened.first { it.first === side.file }.second!!
                                    Box(Modifier.fillMaxWidth().heightIn(min = 360.dp), contentAlignment = Alignment.Center) {
                                        when {
                                            come.error != null -> Missed(come.error) { turn++ }
                                            failed != null -> Missed(say("This PDF cannot be shown here. Please download it."), null)
                                            else -> CircularProgressIndicator({ come.part }, Modifier.size(44.dp))
                                        }
                                    }
                                }
                                else -> Snapshot(side.file, title, lms, pins.filter { it.f == side.file.id }, marking)
                            }
                        }
                        item { Spacer(Modifier.navigationBarsPadding().height(20.dp)) }
                    }
                }
            }
            marking?.bar?.invoke()
        }
    }
}

/** An open PDF on its way: it is closed when it is not looked at any more. */
@Composable
private fun opened(file: Attached, lms: Academic, turn: Int): Pair<Coming, Result<Book>?> {
    val come = coming(file, lms, turn)
    val book by produceState<Result<Book>?>(null, come.file) {
        val from = come.file ?: return@produceState
        val one = withContext(Dispatchers.IO) { runCatching { Book(from) } }
        value = one
        try {
            awaitCancellation()
        } finally {
            one.getOrNull()?.close()
        }
    }
    return come to book
}

/** A picture among the pages. */
@Composable
private fun Snapshot(file: Attached, title: String, lms: Academic, pins: List<Pin>, marking: Marking?) {
    var turn by remember { mutableIntStateOf(0) }
    val come = coming(file, lms, turn)
    val picture by produceState<Bitmap?>(null, come.file) { value = come.file?.let { from -> withContext(Dispatchers.IO) { readPicture(from) } } }
    val shown = picture
    Box(Modifier.fillMaxWidth().then(if (shown == null) Modifier.heightIn(min = 360.dp) else Modifier.aspectRatio(shown.width.toFloat() / shown.height).pressed(file, 0, marking)), contentAlignment = Alignment.Center) {
        when {
            shown != null -> {
                Image(shown.asImageBitmap(), contentDescription = title, Modifier.fillMaxSize())
                Pins(pins, marking?.out)
            }
            come.error != null -> Missed(come.error) { turn++ }
            else -> CircularProgressIndicator({ come.part }, Modifier.size(44.dp))
        }
    }
}

/** Where the page is pressed, a mark is put. */
@Composable
private fun Modifier.pressed(file: Attached, p: Int, marking: Marking?): Modifier {
    if (marking == null) return this
    val now by rememberUpdatedState(marking)
    return pointerInput(file.id, p) { detectTapGestures { now.at(file, p, Offset((it.x / size.width).coerceIn(0f, 1f), (it.y / size.height).coerceIn(0f, 1f))) } }
}

private const val MOST = 4f

@Composable
private fun Missed(why: String, onAgain: (() -> Unit)?) = Centered {
    Text(why, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, textAlign = TextAlign.Center)
    if (onAgain != null) LinkButton(say("Try again"), onAgain)
}

/** One page of a PDF, drawn when it comes into sight. */
@Composable
private fun Leaflet(book: Book, n: Int, wide: Dp, pins: List<Pin>, marking: Marking?, file: Attached) {
    val shape by produceState(0.7f, book, n) { value = book.shape(n) }
    // Sharp enough to be made larger, and not more than the phone can hold.
    val across = with(LocalDensity.current) { (wide.toPx() * 1.6f).toInt().coerceIn(400, 1800) }
    val picture by produceState<Bitmap?>(null, book, n, across) { value = book.draw(n, across) }
    Box(Modifier.fillMaxWidth().aspectRatio(shape).background(Color.White).pressed(file, n + 1, marking)) {
        picture?.let { Image(it.asImageBitmap(), contentDescription = say("Page {0}", n + 1), Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) }
        Pins(pins, marking?.out)
    }
}

/** An open PDF. Android draws one page at a time. */
private class Book(file: File) {
    private val pdf = PdfRenderer(ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY))
    private val one = Mutex()
    private var closed = false
    val count = pdf.pageCount

    /** How wide a page is for its height. */
    suspend fun shape(n: Int): Float = page(n) { it.width.toFloat() / maxOf(1, it.height) } ?: 0.7f

    suspend fun draw(n: Int, across: Int): Bitmap? = page(n) {
        val tall = (across.toFloat() * it.height / maxOf(1, it.width)).toInt().coerceIn(1, across * 4)
        Bitmap.createBitmap(across, tall, Bitmap.Config.ARGB_8888).apply {
            eraseColor(android.graphics.Color.WHITE)
            it.render(this, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        }
    }

    private suspend fun <T> page(n: Int, use: (PdfRenderer.Page) -> T): T? = withContext(Dispatchers.IO) {
        one.withLock { if (closed) null else runCatching { pdf.openPage(n).use(use) }.getOrNull() }
    }

    suspend fun close() = withContext(NonCancellable + Dispatchers.IO) {
        one.withLock {
            if (!closed) runCatching { pdf.close() }
            closed = true
        }
    }
}

/** A picture as wide as the page. Pressed, it fills the screen and two fingers make it larger. */
@Composable
internal fun Photo(file: Attached, title: String, lms: Academic, pins: List<Pin> = emptyList()) {
    var turn by remember { mutableIntStateOf(0) }
    var open by rememberSaveable(file.url) { mutableStateOf(false) }
    val come = coming(file, lms, turn)
    val picture by produceState<Bitmap?>(null, come.file) { value = come.file?.let { from -> withContext(Dispatchers.IO) { readPicture(from) } } }
    val shown = picture
    when {
        shown != null -> Box(Modifier.fillMaxWidth().aspectRatio(shown.width.toFloat() / shown.height).clip(Soft).clickable(role = Role.Button, onClickLabel = say("Larger")) { open = true }) {
            Image(shown.asImageBitmap(), contentDescription = title, Modifier.fillMaxSize())
            Pins(pins)
        }
        come.error != null -> Box(Modifier.fillMaxWidth()) { Missed(come.error) { turn++ } }
        else -> Box(Modifier.fillMaxWidth().height(180.dp).clip(Soft).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) { CircularProgressIndicator({ come.part }, Modifier.size(36.dp)) }
    }
    if (open && shown != null) {
        Dialog({ open = false }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
            var zoom by remember { mutableFloatStateOf(1f) }
            var at by remember { mutableStateOf(Offset.Zero) }
            val fingers = rememberTransformableState { by, pan, _ ->
                zoom = (zoom * by).coerceIn(1f, 6f)
                at = if (zoom == 1f) Offset.Zero else at + pan
            }
            Box(Modifier.fillMaxSize().background(Color.Black).transformable(fingers)) {
                Box(Modifier.fillMaxSize().graphicsLayer { scaleX = zoom; scaleY = zoom; translationX = at.x; translationY = at.y }, contentAlignment = Alignment.Center) {
                    Box(Modifier.aspectRatio(shown.width.toFloat() / shown.height)) {
                        Image(shown.asImageBitmap(), contentDescription = title, Modifier.fillMaxSize())
                        Pins(pins)
                    }
                }
                Box(Modifier.statusBarsPadding().padding(12.dp)) { RoundIcon(AppIcons.Cross, say("Close")) { open = false } }
            }
        }
    }
}

/** The teacher's marks on a page. A comment near the right edge grows to the left. [onOut]: pressed, one is taken away. */
@Composable
private fun Pins(pins: List<Pin>, onOut: ((Pin) -> Unit)? = null) {
    if (pins.isEmpty()) return
    val right = say("Right")
    val wrong = say("Wrong")
    Layout(
        {
            pins.forEach { pin ->
                Box(if (onOut == null) Modifier else Modifier.clickable(role = Role.Button, onClickLabel = say("Take this mark away")) { onOut(pin) }) { when (pin.k) {
                    "ok" -> Icon(AppIcons.Check, contentDescription = right, Modifier.size(30.dp).clip(CircleShape).background(Good).padding(5.dp), tint = Color.White)
                    "no" -> Icon(AppIcons.Cross, contentDescription = wrong, Modifier.size(30.dp).clip(CircleShape).background(MaterialTheme.colorScheme.error).padding(7.dp), tint = Color.White)
                    else -> Text(pin.t, color = Ink, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp, lineHeight = 16.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(Yellow).padding(horizontal = 8.dp, vertical = 4.dp))
                } }
            }
        },
        Modifier.fillMaxSize(),
    ) { marks, room ->
        val drawn = marks.map { it.measure(Constraints(maxWidth = room.maxWidth * 3 / 5)) }
        layout(room.maxWidth, room.maxHeight) {
            drawn.forEachIndexed { i, mark ->
                val pin = pins[i]
                val x = (pin.x * room.maxWidth).toInt()
                val left = if (pin.k == "c") (if (pin.x > 0.6f) x - mark.width else x) else x - mark.width / 2
                mark.place(left.coerceIn(0, maxOf(0, room.maxWidth - mark.width)), ((pin.y * room.maxHeight).toInt() - mark.height / 2).coerceIn(0, maxOf(0, room.maxHeight - mark.height)))
            }
        }
    }
}

/** A picture not much larger than the phone needs, standing the right way up. */
internal fun readPicture(file: File, most: Int = 2000): Bitmap? = runCatching {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, size)
    var less = 1
    while (maxOf(size.outWidth, size.outHeight) / (less * 2) >= most) less *= 2
    val picture = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = less }) ?: return null
    // A phone's camera writes how it was held.
    val turn = when (ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
        3 -> 180f
        6 -> 90f
        8 -> 270f
        else -> 0f
    }
    val scale = minOf(1f, most.toFloat() / maxOf(picture.width, picture.height))
    if (turn == 0f && scale == 1f) picture else Bitmap.createBitmap(picture, 0, 0, picture.width, picture.height, Matrix().apply { postScale(scale, scale); postRotate(turn) }, true)
}.getOrNull()

/** A voice or another sound. It is brought when it is first played. */
@Composable
internal fun Voice(file: Attached, lms: Academic) {
    val files = phoneFiles()
    Voice(file.url, file.name, file.size) { files.ofRepo(file) ?: files.toRead(file).also { if (!it.isNew()) lms.bring(file.url, it) } }
}

/** Lets a page play a part of the sound [Voice] has, and know where it is ([at], ms; null when it is still). */
internal class Cue {
    var at by mutableStateOf<Int?>(null)
    internal var part by mutableStateOf<IntRange?>(null)

    fun play(from: Int, to: Int) {
        part = from.coerceAtLeast(0)..to
    }
}

/** The sound [id]. [bring] gives its file on the phone. */
@Composable
internal fun Voice(id: String, name: String, size: String, cue: Cue? = null, bring: suspend () -> File) {
    val c = MaterialTheme.colorScheme
    val scope = rememberCoroutineScope()
    val player = remember(id) { MediaPlayer() }
    var ready by remember(id) { mutableStateOf(false) }
    var busy by remember(id) { mutableStateOf(false) }
    var playing by remember(id) { mutableStateOf(false) }
    var at by remember(id) { mutableIntStateOf(0) }
    var problem by remember(id) { mutableStateOf<String?>(null) }
    DisposableEffect(player) { onDispose { player.release() } }
    var seen by remember { mutableStateOf(false) }
    LifecycleStartEffect(player) {
        seen = true
        onStopOrDispose {
            seen = false
            if (playing) runCatching { player.pause() }
            playing = false
        }
    }
    LaunchedEffect(playing) {
        while (playing) {
            at = runCatching { player.currentPosition }.getOrDefault(at)
            cue?.at = at
            cue?.part?.let {
                if (at >= it.last) {
                    runCatching { player.pause() }
                    cue.part = null
                    playing = false
                }
            }
            delay(if (cue == null) 250 else 100)
        }
        cue?.at = null
    }

    fun begin() {
        cue?.part?.let {
            player.seekTo(it.first)
            at = it.first
        }
        player.start()
    }

    fun press() {
        problem = null
        if (ready) {
            cue?.part = null
            if (playing) player.pause() else player.start()
            playing = !playing
            return
        }
        if (busy) return
        busy = true
        scope.launch {
            try {
                val place = bring()
                withContext(Dispatchers.IO) {
                    player.setDataSource(place.path)
                    player.prepare()
                }
                player.setOnCompletionListener {
                    playing = false
                    at = 0
                    runCatching { player.seekTo(0) }
                }
                ready = true
                // It may have taken a while, and the app may be out of sight by now.
                if (seen) begin()
                playing = seen
            } catch (e: ApiException) {
                problem = e.message
            } catch (_: SignedOut) {
                problem = errorText("unauthorized")
            } catch (_: IOException) {
                problem = say("This sound cannot be played here.")
                runCatching { player.reset() }
            } catch (e: IllegalStateException) {
                if (e is CancellationException) throw e
                runCatching { player.reset() }
            } finally {
                busy = false
            }
        }
    }
    LaunchedEffect(cue?.part) {
        if (cue?.part == null) return@LaunchedEffect
        if (ready) {
            begin()
            playing = true
        } else {
            press()
        }
    }
    val long = if (ready) player.duration.coerceAtLeast(1) else 1
    Column {
        Row(Modifier.fillMaxWidth().clip(Soft).background(c.surfaceVariant).padding(10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val label = if (playing) say("Pause") else say("Play")
            Box(Modifier.size(48.dp).clip(CircleShape).background(Blue).clickable(role = Role.Button) { press() }.semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
                if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp) else Icon(if (playing) AppIcons.Pause else AppIcons.Play, contentDescription = null, Modifier.size(22.dp), tint = Color.White)
            }
            Slider(
                value = at.toFloat().coerceIn(0f, long.toFloat()),
                onValueChange = {
                    at = it.toInt()
                    if (ready) player.seekTo(it.toInt())
                },
                valueRange = 0f..long.toFloat(),
                enabled = ready,
                modifier = Modifier.weight(1f).semantics { contentDescription = name },
            )
            Text(if (ready) clock(at) + " / " + clock(long) else size, color = c.onSurfaceVariant, fontSize = 12.5.sp)
        }
        problem?.let { Text(it, color = c.error, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp)) }
    }
}

/** 61000 as "1:01". */
internal fun clock(ms: Int): String = digits("${ms / 60_000}:${(ms / 1000 % 60).toString().padStart(2, '0')}")
