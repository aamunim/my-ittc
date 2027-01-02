package bd.edu.ittc.my.ui

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.util.say
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// The office's rule that fee amounts are covered (Fees.hideFees): opened by the phone's own lock, and covered
// again when the time is over, the page is left or the app goes to the back.

/** How long the amount on the fees page stays open. */
internal const val SHOWN_SECONDS = 30

/** Whether a page's amounts are open now. [left]: the seconds until they are covered, where there is a limit. */
internal class Cover(open: Boolean, private val seconds: Int?) {
    var shown by mutableStateOf(open)
        private set
    var left by mutableIntStateOf(seconds ?: 0)
        private set

    fun show() {
        left = seconds ?: 0
        shown = true
    }

    fun hide() {
        shown = false
    }

    suspend fun run() {
        if (!shown || seconds == null) return
        while (left > 0) {
            delay(1000)
            left--
        }
        hide()
    }
}

@Composable
internal fun rememberCover(seconds: Int? = null, open: Boolean = false): Cover {
    val cover = remember { Cover(open, seconds) }
    LaunchedEffect(cover.shown) { cover.run() }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { cover.hide() }
    return cover
}

/** Pages on the screen that no screenshot, recording or list of recent apps may show. */
private var privates = 0

@Composable
internal fun PrivateScreen() {
    val activity = LocalActivity.current ?: return
    DisposableEffect(activity) {
        privates++
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose {
            if (--privates == 0) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
}

/** In place of a page's amounts until the phone's lock is opened, which is asked for at once. */
@Composable
internal fun Covered(cover: Cover, vm: AppViewModel, home: Screen.Home) {
    val c = MaterialTheme.colorScheme
    val ask = askToSee(vm, home) { cover.show() }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(Unit) { owner.lifecycle.withResumed { ask() } }
    Column(
        Modifier.fillMaxWidth().padding(vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Badge("", c.primary, size = 72, icon = AppIcons.Lock)
        Text(say("Your fees are covered"), fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, textAlign = TextAlign.Center)
        Text(say("So that nobody else sees them. Open them with your fingerprint or this phone's lock."), color = c.onSurfaceVariant, textAlign = TextAlign.Center)
        MainButton(say("Open"), ask)
    }
}

/** [Covered] as a whole page with its bar. */
@Composable
internal fun CoveredPage(title: String, onBack: () -> Unit, cover: Cover, vm: AppViewModel, home: Screen.Home) {
    Column(Modifier.fillMaxSize()) {
        PageBar(title, onBack = onBack)
        Box(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = Edge).navigationBarsPadding()) { Covered(cover, vm, home) }
    }
}

/** Asks for the phone's lock to show the fees; on a phone that has none, for the app's own password. */
@Composable
internal fun askToSee(vm: AppViewModel, home: Screen.Home, onOpen: () -> Unit): () -> Unit {
    var typing by remember { mutableStateOf(false) }
    if (typing) NoLock(vm, home, { typing = false }) { typing = false; onOpen() }
    return askLock(say("See my fees"), onNone = { typing = true }, onOpen = onOpen)
}

@Composable
private fun NoLock(vm: AppViewModel, home: Screen.Home, onClose: () -> Unit, onOpen: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // Never written to disk: only while this is open.
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val hasPassword = home.canChangePassword
    fun check() {
        if (busy || password.isEmpty()) return
        busy = true
        error = null
        scope.launch {
            error = vm.checkPassword(home.student.studentCode, password)
            busy = false
            if (error == null) onOpen() else password = ""
        }
    }
    val toSettings = {
        onClose()
        runCatching { context.startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS)) }
        Unit
    }
    AlertDialog(
        onDismissRequest = onClose,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(say("See my fees"), fontWeight = FontWeight.ExtraBold, fontSize = 19.sp) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (hasPassword) {
                    Text(say("This phone has no screen lock. Type the password you sign in to this app with."))
                    SecretField(password, { password = it.take(100); error = null }, say("Password"), enabled = !busy, isError = error != null, imeAction = ImeAction.Done, onDone = ::check)
                    ErrorText(error)
                    LinkButton(say("Set a screen lock"), toSettings)
                } else {
                    Text(say("This phone has no screen lock. Set a PIN or fingerprint on it first, then come back."))
                }
            }
        },
        confirmButton = {
            if (hasPassword) LinkButton(say("Open"), ::check, enabled = !busy && password.isNotEmpty()) else LinkButton(say("Set a screen lock"), toSettings)
        },
        dismissButton = { LinkButton(say("Cancel"), onClose, muted = true) },
    )
}

/** Asks for the fingerprint, the face or the phone's own PIN, under [title]. [onNone]: the phone has no lock at all. */
@Composable
internal fun askLock(title: String, onNone: () -> Unit, onOpen: () -> Unit): () -> Unit {
    val context = LocalContext.current
    val open by rememberUpdatedState(onOpen)
    val none by rememberUpdatedState(onNone)
    val older = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { if (it.resultCode == Activity.RESULT_OK) open() }
    return {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            askNew(context, title, { none() }) { open() }
        } else {
            @Suppress("DEPRECATION")
            val intent = context.getSystemService(KeyguardManager::class.java).createConfirmDeviceCredentialIntent(title, null)
            if (intent == null) none() else older.launch(intent)
        }
    }
}

@RequiresApi(Build.VERSION_CODES.R)
private fun askNew(context: Context, title: String, onNone: () -> Unit, onOpen: () -> Unit) {
    if (!context.getSystemService(KeyguardManager::class.java).isDeviceSecure) return onNone()
    BiometricPrompt.Builder(context)
        .setTitle(title)
        .setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK or Authenticators.DEVICE_CREDENTIAL)
        .build()
        .authenticate(CancellationSignal(), context.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onOpen()
        })
}
