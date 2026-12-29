package bd.edu.ittc.my.ui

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

@Composable
fun HeadSignIn(s: Screen.HeadEntry, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val others = { vm.turnTo(if (vm.homeRole == Role.Principal) Role.Student else vm.homeRole) }
    BackHandler(enabled = !s.busy && (s.first || vm.homeRole != Role.Principal)) { if (s.first) vm.onHead { it.copy(first = false, password = "", new = "", again = "") } else others() }
    LightStatusIcons()
    Column(Modifier.fillMaxSize().background(c.background).imePadding().verticalScroll(rememberScrollState())) {
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)).background(Blue).statusBarsPadding().padding(start = 28.dp, end = 28.dp, top = 40.dp, bottom = 36.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Logo(68)
            Text(if (s.first) say("Create your password") else say("Staff attendance"), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, lineHeight = 35.sp, modifier = Modifier.semantics { heading() })
            Text(if (s.first) say("You signed in with the office's password. Choose your own to keep your account safe.") else say("For the principal, and for staff who were given a sign-in by the principal."), color = Color.White, fontSize = 16.sp, lineHeight = 21.sp)
        }
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 480.dp).fillMaxWidth().padding(horizontal = Edge, vertical = 26.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (s.first) {
                SecretField(s.new, { new -> vm.onHead { it.copy(new = new.take(72)) } }, say("New password"), !s.busy, s.error != null, ImeAction.Next, modifier = NewPasswordHere)
                StrengthBar(passwordStrength(s.new))
                SecretField(s.again, { again -> vm.onHead { it.copy(again = again.take(72)) } }, say("Confirm password"), !s.busy, s.error != null, ImeAction.Done, vm::headLogin, NewPasswordHere)
            } else {
                Field(
                    value = s.email,
                    onChange = { email -> vm.onHead { it.copy(email = email.take(200)) } },
                    label = say("Email or mobile number"),
                    icon = AppIcons.Person,
                    modifier = NameHere,
                    enabled = !s.busy,
                    isError = s.error != null,
                    keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false),
                )
                SecretField(s.password, { password -> vm.onHead { it.copy(password = password.take(200)) } }, say("Password"), !s.busy, s.error != null, ImeAction.Done, vm::headLogin, PasswordHere)
            }
            ErrorText(s.error)
            MainButton(if (s.busy) say("Signing in…") else if (s.first) say("Save and continue") else say("Sign in"), vm::headLogin, busy = s.busy)
            Text(say("On this phone, a fingerprint opens it next time."), color = c.onSurfaceVariant, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            if (!s.first) LinkButton(say("Back to the other sign-ins"), others, Modifier.align(Alignment.CenterHorizontally), enabled = !s.busy)
        }
        Box(Modifier.navigationBarsPadding())
    }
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
