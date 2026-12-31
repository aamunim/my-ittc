package bd.edu.ittc.my.ui

import bd.edu.ittc.my.util.latinDigits
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.session.Role
import bd.edu.ittc.my.util.passwordStrength
import bd.edu.ittc.my.util.say

// The way into staff attendance: the sign-in, and the phone's own lock the next times.

/** The website's part beside one's attendance: its own sign-in, once on this phone. */
@Composable
fun OpenWebsite(s: Screen.OpenWebsite, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    BackHandler(enabled = !s.busy, onBack = vm::toAttendance)
    Column(Modifier.fillMaxSize().background(c.background).imePadding()) {
        TopBar(say("Open the website"), say("Once on this phone"), onBack = vm::toAttendance)
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 480.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Edge, vertical = 22.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(say("The website needs your email and a code."), fontWeight = FontWeight.Bold, fontSize = 18.sp, lineHeight = 24.sp)
            Field(
                value = s.email,
                onChange = { email -> vm.onWebsite { it.copy(email = email.take(200)) } },
                label = say("Email"),
                icon = AppIcons.Mail,
                modifier = NameHere,
                enabled = !s.busy,
                isError = s.error != null,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false),
            )
            SecretField(s.password, { password -> vm.onWebsite { it.copy(password = password.take(200)) } }, say("Password"), !s.busy, s.error != null, ImeAction.Next, modifier = PasswordHere)
            Field(
                value = s.code,
                onChange = { code -> vm.onWebsite { it.copy(code = latinDigits(code).filter(Char::isDigit).take(6)) } },
                label = say("Code from your 2FA app"),
                icon = AppIcons.Lock,
                enabled = !s.busy,
                isError = s.error != null,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                onDone = vm::openWebsite,
            )
            ErrorText(s.error)
            MainButton(if (s.busy) say("Signing in…") else say("Open the website"), vm::openWebsite, busy = s.busy)
            Text(say("Your mobile number opens only your own attendance. After this, one press takes you to either."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            Box(Modifier.navigationBarsPadding())
        }
    }
}

/** "Website | My attendance", on the first page of each part, for whoever has both. */
@Composable
internal fun PartSwitch(vm: AppViewModel, website: Boolean) {
    val web by vm.web.collectAsStateWithLifecycle()
    if (web == null) return
    Box(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(start = Edge, end = Edge, top = 8.dp, bottom = 10.dp)) {
        Segments(listOf("web" to say("Website"), "mine" to if (vm.head?.mine == true) say("My attendance") else say("Staff attendance")), if (website) "web" else "mine") { if (it == "web") vm.toWebsite() else vm.toAttendance() }
    }
}

@Composable
internal fun signOutAsk(vm: AppViewModel): String {
    val web by vm.web.collectAsStateWithLifecycle()
    return if (web == null) say("Sign out of staff attendance?") else say("Sign out of staff attendance and the website?")
}

/** Shown in place of the pages until the phone's lock is opened. */
@Composable
internal fun HeadLock(onOpen: () -> Unit, onPassword: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val ask = askLock(onOpen)
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(Unit) { owner.lifecycle.withResumed { ask() } }
    Box(Modifier.fillMaxSize().background(c.background).statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.Center) {
        Centered {
            Badge("", c.primary, size = 72, icon = AppIcons.Lock)
            Text(say("Staff attendance is locked"), fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, textAlign = TextAlign.Center)
            Text(say("Open it with your fingerprint or this phone's lock."), color = c.onSurfaceVariant, textAlign = TextAlign.Center)
            MainButton(say("Open"), ask)
            LinkButton(say("Sign in with the password"), onPassword, muted = true)
        }
    }
}

/** Asks for the fingerprint, the face or the phone's own PIN. A phone that has none opens at once. */
@Composable
private fun askLock(onOpen: () -> Unit): () -> Unit {
    val context = LocalContext.current
    val open by rememberUpdatedState(onOpen)
    val older = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { if (it.resultCode == Activity.RESULT_OK) open() }
    return {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            askNew(context) { open() }
        } else {
            @Suppress("DEPRECATION")
            val intent = context.getSystemService(KeyguardManager::class.java).createConfirmDeviceCredentialIntent(say("Staff attendance"), null)
            if (intent == null) open() else older.launch(intent)
        }
    }
}

@RequiresApi(Build.VERSION_CODES.R)
private fun askNew(context: Context, onOpen: () -> Unit) {
    if (!context.getSystemService(KeyguardManager::class.java).isDeviceSecure) return onOpen()
    BiometricPrompt.Builder(context)
        .setTitle(say("Staff attendance"))
        .setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK or Authenticators.DEVICE_CREDENTIAL)
        .build()
        .authenticate(CancellationSignal(), context.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onOpen()
        })
}
