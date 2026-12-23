package bd.edu.ittc.my.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import bd.edu.ittc.my.api.NO_NETWORK
import bd.edu.ittc.my.api.errorText
import bd.edu.ittc.my.learn.inTongue
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.view.View
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.MyIttcApp
import bd.edu.ittc.my.learn.LinkTo
import bd.edu.ittc.my.learn.learnPage
import bd.edu.ittc.my.learn.linkTo
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.io.IOException

/** The teacher's app: the LMS and nothing else. */
@Composable
fun TeacherScreen(vm: AppViewModel) = LearnPage(vm, shown = true, teacher = true)

/**
 * The LMS: the website's pages, opened with the app's own sign-in ([AppViewModel.learnDoor]). The phone's
 * camera, files and microphone work in them. It stays as it was while another page of the app is
 * [shown] in its place.
 */
@Composable
fun LearnPage(vm: AppViewModel, shown: Boolean, teacher: Boolean = false) {
    val context = LocalContext.current
    val activity = LocalActivity.current
    val files = remember { (context.applicationContext as MyIttcApp).learnFiles }
    val site = vm.learnSite
    val scope = rememberCoroutineScope()
    var web by remember { mutableStateOf<WebView?>(null) }
    // Android closed the browser under the page (little memory): a new one is made, and waits to be asked.
    var fallen by remember { mutableIntStateOf(0) }
    var waiting by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    var problem by remember { mutableStateOf<String?>(null) }
    var tip by remember { mutableStateOf<String?>(null) }
    var fetching by remember { mutableStateOf(false) }
    var showFiles by remember { mutableStateOf(false) }
    var full by remember { mutableStateOf<Pair<View, WebChromeClient.CustomViewCallback>?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var enteredAt by remember { mutableStateOf(0L) }

    // The phone's own parts, for the page's requests.
    var wanted by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var shot by remember { mutableStateOf<File?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val chosen = when {
            result.resultCode != Activity.RESULT_OK -> emptyList()
            data?.clipData != null -> List(data.clipData!!.itemCount) { data.clipData!!.getItemAt(it).uri }
            data?.data != null -> listOf(data.data!!)
            else -> listOfNotNull(shot?.takeIf { it.length() > 0 }?.let(files::address))
        }
        wanted?.onReceiveValue(chosen.toTypedArray())
        wanted = null
        shot = null
    }
    var speaking by remember { mutableStateOf<PermissionRequest?>(null) }
    val microphone = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { given ->
        speaking?.run { if (given) grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else deny() }
        speaking = null
    }

    /** Opens the LMS: a teacher at its sign-in page or where they were, a student with the app's sign-in. */
    fun enter() {
        waiting = false
        problem = null
        val view = web ?: return
        enteredAt = System.currentTimeMillis()
        if (teacher) {
            view.loadUrl("$site/${inTongue(vm.learnAt ?: "learn", Tongue.bangla)}")
            return
        }
        scope.launch {
            val (address, why) = vm.learnDoor()
            if (address != null) view.loadUrl(address) else problem = why
        }
    }

    fun follow(to: LinkTo) {
        when (to) {
            LinkTo.Fees -> vm.showFees()
            LinkTo.Files -> showFiles = true
            LinkTo.Leave -> vm.leaveTeacher()
            LinkTo.Print -> web?.let { page ->
                val name = page.title?.takeIf { it.isNotBlank() } ?: "ITTC Learn"
                runCatching { activity?.getSystemService(PrintManager::class.java)?.print(name, page.createPrintDocumentAdapter(name), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()) }
                    .onFailure { tip = say("This phone cannot make a PDF.") }
            }
            // Once in a while the sign-in has run out. Twice in a row, something else is wrong.
            LinkTo.SignIn -> if (System.currentTimeMillis() - enteredAt > 15_000) enter() else problem = errorText("failed")
            is LinkTo.Outside -> if (to.url.startsWith("https://")) {
                vm.openLink(to.url)
            } else {
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, to.url.toUri())) }
            }
            LinkTo.Here, LinkTo.Nothing -> Unit
        }
    }

    fun fetch(url: String, agent: String, disposition: String?, mime: String?) {
        // Something the page made itself, or a file of another site.
        if (learnPage(url, site) == null) return follow(linkTo(url, site))
        progress = 1f
        if (fetching) return
        fetching = true
        scope.launch {
            tip = try {
                val file = files.fetch(url, agent, disposition, mime)
                if (files.open(file)) say("Saved. It also opens without internet.") else say("Saved, but this phone has no app that opens it.")
            } catch (_: IOException) {
                say("The file did not download. Please check the internet.")
            }
            fetching = false
        }
    }
    val follower by rememberUpdatedState(::follow)
    val fetcher by rememberUpdatedState(::fetch)
    val inView by rememberUpdatedState(shown)
    // The language changed elsewhere in the app: the same page in it.
    LaunchedEffect(Tongue.bangla) {
        if (problem != null) return@LaunchedEffect enter()
        val page = web?.url?.let { learnPage(it, site) } ?: return@LaunchedEffect
        if (page.startsWith("bn/") != Tongue.bangla) web?.loadUrl("$site/${inTongue(page, Tongue.bangla)}")
    }

    // The first time the LMS opens the phone is asked for its notifications (from Android 13).
    val telling = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(shown && ready) {
        if (shown && ready && !told && Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            told = true
            telling.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    if (shown) DarkStatusIcons()
    Box(
        // Kept but out of the way while another page shows: neither touches nor TalkBack meet it there.
        Modifier.layout { page, room ->
            val placed = page.measure(room)
            layout(placed.width, placed.height) { if (shown) placed.place(0, 0) }
        }.fillMaxSize().background(Color.White),
    ) {
        key(fallen) {
            AndroidView(
                modifier = Modifier.fillMaxSize().statusBarsPadding().then(if (teacher) Modifier.navigationBarsPadding() else Modifier).imePadding(),
                factory = { ctx ->
                    @SuppressLint("SetJavaScriptEnabled")
                    WebView(ctx).apply {
                        settings.apply {
                            // The college's own pages only: LearnLinks lets no other site in.
                            javaScriptEnabled = true
                            domStorageEnabled = true
                            allowFileAccess = false
                            allowContentAccess = true
                            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            userAgentString += " MyIttcApp/${BuildConfig.VERSION_NAME}"
                        }
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                // The video player's own frame.
                                if (!request.isForMainFrame) return false
                                val to = linkTo(request.url.toString(), site)
                                if (to == LinkTo.Here || (teacher && to == LinkTo.SignIn)) return false
                                follower(to)
                                return true
                            }

                            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                                problem = null
                            }

                            override fun onPageFinished(view: WebView, url: String) {
                                progress = 1f
                                if (problem == null) ready = true
                                learnPage(url, site)?.let {
                                    vm.learnAt = it
                                    // The LMS has its own language button: the app follows it. The door's address has no language.
                                    if (inView && problem == null && !it.startsWith("learn/app")) Tongue.turn(it.startsWith("bn/"))
                                }
                            }

                            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                                canGoBack = view.canGoBack()
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                if (request.isForMainFrame) problem = say("No internet. Check the connection and try again.")
                            }

                            // Without this, Android closes the whole app along with the page.
                            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                                full = null
                                ready = false
                                waiting = true
                                problem = say("The page was closed to free the phone's memory. Please open it again.")
                                fallen++
                                return true
                            }
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, percent: Int) {
                                progress = percent / 100f
                            }

                            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                                wanted?.onReceiveValue(null)
                                wanted = callback
                                val kinds = params.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }
                                val pictures = kinds.isEmpty() || kinds.any { it.startsWith("image/") || it in PICTURES }
                                val camera = if (!pictures) null else files.newShot().let {
                                    shot = it
                                    Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, files.address(it))
                                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                val types = kinds.mapNotNull { if ('/' in it) it else android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.trimStart('.')) }.distinct()
                                val choose = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.singleOrNull() ?: "*/*")
                                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                                if (types.size > 1) choose.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                                // A field for the camera alone goes straight to it.
                                val ask = if (params.isCaptureEnabled && camera != null) camera else Intent.createChooser(choose, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, listOfNotNull(camera).toTypedArray())
                                return runCatching { picker.launch(ask) }.onFailure {
                                    wanted = null
                                    shot = null
                                }.isSuccess
                            }

                            override fun onPermissionRequest(request: PermissionRequest) {
                                val ours = request.origin.toString().trimEnd('/') == site.toUri().run { "$scheme://$authority" }
                                if (!ours || PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) return request.deny()
                                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                                } else {
                                    speaking?.deny()
                                    speaking = request
                                    microphone.launch(Manifest.permission.RECORD_AUDIO)
                                }
                            }

                            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                                if (speaking == request) speaking = null
                            }

                            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                                full = view to callback
                            }

                            override fun onHideCustomView() {
                                full = null
                            }
                        }
                        setDownloadListener { url, agent, disposition, mime, _ -> fetcher(url, agent, disposition, mime) }
                        web = this
                    }
                },
                update = { it.visibility = if (shown && ready && problem == null) View.VISIBLE else View.INVISIBLE },
                onRelease = {
                    if (web === it) web = null
                    it.stopLoading()
                    it.destroy()
                },
            )
        }
        val turn by vm.learnTurn.collectAsStateWithLifecycle()
        LaunchedEffect(web, turn) { if (web != null && !waiting) enter() }
        if (shown) {
            when {
                problem != null -> NotOpen(problem!!, hasFiles = remember(problem) { files.all().isNotEmpty() }, onFiles = { showFiles = true }, onAgain = ::enter, onLeave = if (teacher) vm::leaveTeacher else null)
                !ready -> Opening()
                progress < 1f || fetching -> Box(Modifier.fillMaxWidth().statusBarsPadding()) {
                    if (fetching) LinearProgressIndicator(Modifier.fillMaxWidth().height(3.dp), color = Blue) else LinearProgressIndicator({ progress }, Modifier.fillMaxWidth().height(3.dp), color = Blue)
                }
            }
            tip?.let {
                LaunchedEffect(it) { delay(4000); tip = null }
                Box(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(Edge)) { Tip(it, Modifier.background(Color.White), tint = Blue) }
            }
            // Back goes through the LMS's pages first.
            BackHandler(enabled = !teacher || (canGoBack && problem == null)) {
                when {
                    problem == null && canGoBack && web?.canGoBack() == true -> web?.goBack()
                    !teacher -> vm.leaveLearn()
                }
            }
        }
    }
    // A spoken answer or a video stops with the page.
    LaunchedEffect(shown) { if (shown) web?.onResume() else web?.onPause() }
    if (showFiles) FilesOnPhone(files.all(), onOpen = { if (!files.open(it)) tip = say("This phone has no app that opens it.") }) { showFiles = false }
    full?.let { (view, callback) -> FullScreen(view) { callback.onCustomViewHidden() } }
}

/** Asked for once while the app runs. The phone itself stops asking after two refusals. */
private var told = false

private val PICTURES = setOf(".jpg", ".jpeg", ".png", ".webp", ".heic")

/** The logo's five pillars under their beam. While [busy] they fill one after another. */
@Composable
private fun Pillars(busy: Boolean) {
    val pale = MaterialTheme.colorScheme.surfaceVariant
    val time = rememberInfiniteTransition(label = "pillars")
    val at by time.animateFloat(0f, 6f, infiniteRepeatable(tween(1900, easing = LinearEasing)), label = "at")
    Canvas(Modifier.size(132.dp, 96.dp)) {
        val beam = 14.dp.toPx()
        val each = size.width / 7f
        val gap = (size.width - each * 5 - beam) / 4f
        drawRoundRect(Ink, size = Size(size.width, beam), cornerRadius = CornerRadius(4.dp.toPx()))
        for (i in 0..4) {
            val x = beam / 2 + i * (each + gap)
            val top = beam + 5.dp.toPx() + if (i == 2) 7.dp.toPx() else 0f
            val high = size.height - top
            val full = if (busy) (at - i).coerceIn(0f, 1f) else 0f
            drawRoundRect(pale, Offset(x, top), Size(each, high), CornerRadius(3.dp.toPx()))
            // From the ground up, as something being built.
            if (full > 0f) drawRoundRect(if (i == 2) Red else Blue, Offset(x, top + high * (1 - full)), Size(each, high * full), CornerRadius(3.dp.toPx()))
        }
    }
}

/** While the LMS comes. */
@Composable
private fun Opening() {
    val c = MaterialTheme.colorScheme
    Box(Modifier.fillMaxSize().background(c.background), contentAlignment = Alignment.Center) {
        Centered {
            Pillars(busy = true)
            Text(say("Opening your classes…"), fontWeight = FontWeight.Bold, fontSize = 18.sp, color = c.onBackground, textAlign = TextAlign.Center)
        }
    }
}

/** No internet, or something went wrong. What is saved on the phone still opens. */
@Composable
private fun NotOpen(why: String, hasFiles: Boolean, onFiles: () -> Unit, onAgain: () -> Unit, onLeave: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    val offline = why == errorText(NO_NETWORK) || why == say("No internet. Check the connection and try again.")
    Box(Modifier.fillMaxSize().background(c.background), contentAlignment = Alignment.Center) {
        Centered {
            Pillars(busy = false)
            Text(say(if (offline) "No internet" else "The LMS did not open"), fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, textAlign = TextAlign.Center, color = c.onBackground)
            Text(if (offline) say("Check the connection and try again.") else why, fontSize = 15.sp, textAlign = TextAlign.Center, color = c.onSurfaceVariant)
            MainButton(say("Try again"), onAgain)
            if (hasFiles) {
                Panel(onClick = onFiles) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Badge("", c.primary, icon = AppIcons.Document)
                        Column(Modifier.weight(1f)) {
                            Text(say("Files on this phone"), fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(say("You can still open the files saved on this phone."), fontSize = 13.sp, color = c.onSurfaceVariant)
                        }
                    }
                }
            }
            if (onLeave != null) LinkButton(say("Student sign-in"), onLeave, muted = true)
        }
    }
}

/** The files brought from the LMS: they open without a network. */
@Composable
private fun FilesOnPhone(files: List<File>, onOpen: (File) -> Unit, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    var list by remember { mutableStateOf(files) }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(c.background)) {
            PageBar(say("Files on this phone"), onBack = onClose)
            if (list.isEmpty()) {
                Text(say("Nothing here yet. Press Download on a material and it stays here, also without internet."), Modifier.padding(Edge), color = c.onSurfaceVariant)
            }
            LazyColumn(Modifier.fillMaxSize().padding(horizontal = Edge), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(list, key = { it.name }) { file ->
                    Panel(onClick = { onOpen(file) }) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Icon(AppIcons.Document, contentDescription = null, Modifier.size(24.dp), tint = c.primary)
                            Column(Modifier.weight(1f)) {
                                Text(file.name, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text(sizeOf(file.length()), fontSize = 13.sp, color = c.onSurfaceVariant)
                            }
                            LinkButton(say("Remove"), {
                                file.delete()
                                list = list - file
                            }, muted = true)
                        }
                    }
                }
                item { Spacer(Modifier.navigationBarsPadding().height(20.dp)) }
            }
        }
    }
}

internal fun sizeOf(bytes: Long): String =
    if (bytes < 1024 * 1024) digits("${maxOf(1, bytes / 1024)} KB") else digits(String.format(java.util.Locale.US, "%.1f MB", bytes / 1048576.0))

/** A lesson's video over the whole screen, turned on its side. */
@Composable
private fun FullScreen(view: View, onClose: () -> Unit) {
    val activity = LocalActivity.current
    DisposableEffect(view) {
        activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        onDispose { activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED }
    }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        AndroidView({ view }, Modifier.fillMaxSize().background(Color.Black))
    }
}
