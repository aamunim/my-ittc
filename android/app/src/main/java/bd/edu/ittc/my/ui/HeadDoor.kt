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
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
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
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.util.passwordStrength
import bd.edu.ittc.my.util.say

// The way into staff attendance: the sign-in, and the phone's own lock the next times.

/** The website's part beside one's attendance: its own sign-in, once on this phone. */
@Composable
fun OpenWebsite(s: Screen.OpenWebsite, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    BackHandler(enabled = !s.busy, onBack = vm::notWebsite)
    Column(Modifier.fillMaxSize().background(c.background).imePadding()) {
        TopBar(say("Open the website"), if (s.codeOnly) say("One code, and you are in") else say("Once on this phone"), onBack = vm::notWebsite)
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 480.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Edge, vertical = 22.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(if (s.codeOnly) say("The website needs the code of your 2FA app.") else say("The website needs your password and a code."), fontWeight = FontWeight.Bold, fontSize = 18.sp, lineHeight = 24.sp)
            if (!s.codeOnly) {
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
            }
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
            Text(say("After this, one press takes you there, until you have not worked in it for a long time."), color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp)
            Box(Modifier.navigationBarsPadding())
        }
    }
}

internal fun nameOf(part: Part): String = when (part) {
    Part.Website -> say("Website")
    Part.Attendance -> say("Attendance")
    Part.Teacher -> say("Teacher")
}

/** Under the name on each part's first page, for whoever has more than one: which one this is, and the way to the others. Null: they have one. */
@Composable
internal fun partPill(vm: AppViewModel, part: Part): (@Composable () -> Unit)? {
    val parts by vm.parts.collectAsStateWithLifecycle()
    if (parts.size < 2) return null
    return { PartPill(vm, part, parts) }
}

@Composable
private fun PartPill(vm: AppViewModel, part: Part, parts: List<Part>) {
    val c = MaterialTheme.colorScheme
    var open by rememberSaveable { mutableStateOf(false) }
    // Higher to the finger than to the eye.
    Box(Modifier.height(30.dp).clip(CircleShape).clickable(onClickLabel = say("Where to?"), role = Role.Button) { open = true }, contentAlignment = Alignment.CenterStart) {
        Row(Modifier.clip(CircleShape).background(c.primary).padding(start = 11.dp, end = 7.dp, top = 3.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(nameOf(part), color = c.onPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 1)
            Icon(AppIcons.Down, contentDescription = null, Modifier.size(15.dp), tint = c.onPrimary)
        }
    }
    if (open) PartSheet(vm, part, parts) { open = false }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PartSheet(vm: AppViewModel, here: Part, parts: List<Part>, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    var leaving by rememberSaveable { mutableStateOf(false) }
    if (leaving) return Certain(signOutAsk(vm), say("Sign out"), onClose, vm::leaveAll)
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = c.surface) {
        PartList(here, parts, vm.head?.mine == true, { onClose(); if (it != here) vm.go(it) }) { leaving = true }
    }
}

@Composable
internal fun PartList(here: Part, parts: List<Part>, mine: Boolean, onGo: (Part) -> Unit, onLeave: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = Edge).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(say("Where to?"), fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, color = c.onSurface, modifier = Modifier.padding(bottom = 4.dp).semantics { heading() })
        parts.forEach { part ->
            val on = part == here
            Row(
                Modifier.fillMaxWidth().clip(Soft).background(if (on) c.primaryContainer else c.surfaceVariant).selectable(on, role = Role.RadioButton) { onGo(part) }.padding(14.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Icon(when (part) { Part.Website -> AppIcons.Globe; Part.Attendance -> AppIcons.Clock; Part.Teacher -> AppIcons.School }, contentDescription = null, Modifier.size(24.dp), tint = c.primary)
                Column(Modifier.weight(1f)) {
                    Text(nameOf(part), color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.5.sp, lineHeight = 22.sp)
                    Text(
                        when (part) {
                            Part.Website -> say("Notices, news, messages, LMS office")
                            Part.Attendance -> if (mine) say("Your own day, tasks and leave") else say("Staff, tasks, leave, and your own day")
                            Part.Teacher -> say("Your classes, papers, quizzes, routine")
                        },
                        color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 19.sp,
                    )
                }
                if (on) Icon(AppIcons.Check, contentDescription = null, Modifier.size(22.dp), tint = c.primary)
            }
        }
        LinkButton(say("Sign out of all"), onLeave, muted = true)
    }
}

@Composable
internal fun signOutAsk(vm: AppViewModel): String {
    val parts by vm.parts.collectAsStateWithLifecycle()
    return when (parts.size) {
        3 -> say("Sign out of all three parts?")
        2 -> say("Sign out of both parts?")
        else -> if (Part.Attendance in parts) say("Sign out of staff attendance?") else say("Sign out?")
    }
}

/** Shown in place of the pages until the phone's lock is opened. */
@Composable
internal fun HeadLock(onOpen: () -> Unit, pill: (@Composable () -> Unit)? = null, onPassword: () -> Unit) {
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
            pill?.invoke()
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
