package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.sms.SmsCodeListener
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.maskPhone
import bd.edu.ittc.my.util.passwordChecks
import bd.edu.ittc.my.util.passwordStrength

/**
 * The sign-in pages: the gradient top with the institute's logo and full name and the MY ITTC
 * wordmark, and a white sheet over it with the page's title and form.
 */
@Composable
private fun SignInFrame(title: String, subtitle: String, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val name = LocalBrand.current.name
    Column(Modifier.fillMaxSize().background(c.surface).verticalScroll(rememberScrollState()).imePadding()) {
        GradientBox(Modifier.fillMaxWidth()) {
            // The logo's red, in the corner.
            Box(Modifier.align(Alignment.TopEnd).offset(x = 48.dp, y = (-40).dp).size(150.dp).clip(CircleShape).background(Red.copy(alpha = 0.4f)))
            Column(
                Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 36.dp, bottom = 52.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Logo(92)
                Spacer(Modifier.height(14.dp))
                Text(
                    name ?: "MY ITTC",
                    color = Color.White,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 18.sp,
                    lineHeight = 23.sp,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    "MY ITTC · STUDENT PORTAL",
                    color = Color.White,
                    fontSize = 10.5.sp,
                    letterSpacing = 1.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.15f)).padding(horizontal = 14.dp, vertical = 5.dp),
                )
            }
        }
        Column(
            Modifier
                .offset(y = (-22).dp)
                .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
                .background(c.surface)
                .padding(horizontal = 20.dp, vertical = 22.dp)
                .navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, fontWeight = FontWeight.ExtraBold, fontSize = 21.sp, color = c.onSurface)
                Text(subtitle, fontSize = 13.5.sp, color = c.onSurfaceVariant)
            }
            content()
        }
    }
}

/** "Roll number | Mobile (SMS)": only when the office has both ways open. */
@Composable
private fun WayTabs(passwordOn: Boolean, onPassword: () -> Unit, onCode: () -> Unit, enabled: Boolean) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.surfaceVariant).padding(4.dp)) {
        listOf("Roll number" to passwordOn, "Mobile (SMS)" to !passwordOn).forEachIndexed { i, (label, on) ->
            Box(
                Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (on) c.surface else Color.Transparent)
                    .clickable(enabled = enabled && !on, role = Role.Tab) { if (i == 0) onPassword() else onCode() }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = if (on) c.onSurface else c.onSurfaceVariant)
            }
        }
    }
}

@Composable
fun PasswordScreen(s: Screen.Password, vm: AppViewModel) {
    SignInFrame("Welcome back 👋", "Sign in to see your fees and pay online.") {
        if (s.otpToo) WayTabs(passwordOn = true, onPassword = {}, onCode = vm::useCode, enabled = !s.busy)
        Field(
            value = s.roll,
            onChange = vm::onRollChange,
            label = "Roll number",
            icon = AppIcons.Person,
            placeholder = "e.g. ITTC-25-0042",
            enabled = !s.busy,
            isError = s.error != null,
            keyboard = KeyboardOptions(
                keyboardType = KeyboardType.Ascii,
                capitalization = KeyboardCapitalization.Characters,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Next,
            ),
        )
        SecretField(s.password, vm::onPasswordChange, "Password", !s.busy, s.error != null, ImeAction.Done, vm::passwordLogin)
        if (s.otpToo) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                LinkButton("Forgot password? Use an SMS code", vm::useCode, enabled = !s.busy)
            }
        }
        ErrorText(s.error)
        GradientButton(if (s.busy) "Signing in…" else "Sign in", vm::passwordLogin, busy = s.busy)
        Tip(
            if (s.otpToo) {
                "Your roll number and first password come from the office. 5 wrong tries lock sign-in for 15 minutes."
            } else {
                "Your roll number and first password come from the office. Forgot your password? Ask the office for a new one. 5 wrong tries lock sign-in for 15 minutes."
            },
        )
    }
}

@Composable
fun PhoneScreen(s: Screen.Phone, vm: AppViewModel) {
    SignInFrame("Welcome", "Sign in with the mobile number you gave the office.") {
        if (s.passwordToo) WayTabs(passwordOn = false, onPassword = vm::usePassword, onCode = {}, enabled = !s.busy)
        Field(
            value = s.phone,
            onChange = vm::onPhoneChange,
            label = "Mobile number",
            icon = AppIcons.Phone,
            placeholder = "01XXXXXXXXX",
            enabled = !s.busy,
            isError = s.error != null,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
            onDone = vm::requestCode,
        )
        ErrorText(s.error)
        GradientButton(if (s.busy) "Sending…" else "Send code", vm::requestCode, busy = s.busy)
        Tip("We will send a 6-digit code to this number by SMS.")
    }
}

@Composable
fun CodeScreen(s: Screen.Code, vm: AppViewModel) {
    SmsCodeListener(key = s.phone, onCode = vm::onCodeFromSms)
    BackHandler(enabled = !s.busy, onBack = vm::changeNumber)
    SignInFrame("Enter the code", "We sent a 6-digit code to ${maskPhone(s.phone)}") {
        CodeBoxes(s.code, enabled = !s.busy, isError = s.error != null) { typed ->
            val digits = latinDigits(typed).filter { it in '0'..'9' }.take(6)
            vm.onCodeChange(digits)
            if (digits.length == 6) vm.verify()
        }
        ErrorText(s.error)
        GradientButton(if (s.busy) "Checking…" else "Verify", vm::verify, busy = s.busy)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            LinkButton("Change number", vm::changeNumber, enabled = !s.busy)
            if (s.resendIn > 0) {
                Text(
                    "Resend in ${s.resendIn / 60}:${(s.resendIn % 60).toString().padStart(2, '0')}",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(end = 12.dp),
                )
            } else {
                LinkButton("Resend code", vm::resendCode, enabled = !s.busy)
            }
        }
    }
}

/** Six boxes for the code; one hidden text field under them takes the typing (and pasting). */
@Composable
private fun CodeBoxes(code: String, enabled: Boolean, isError: Boolean, onChange: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    BasicTextField(
        value = code,
        onValueChange = onChange,
        enabled = enabled,
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
        modifier = Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = "6-digit code" },
        decorationBox = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (i in 0 until 6) {
                    val here = i == code.length && enabled
                    val border = when {
                        isError -> c.error
                        here -> c.primary
                        else -> c.outline
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .height(54.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(if (here) c.primaryContainer.copy(alpha = 0.5f) else c.surface)
                            .border(if (here) 2.dp else 1.5.dp, border, RoundedCornerShape(13.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(code.getOrNull(i)?.toString() ?: "", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = c.onSurface)
                    }
                }
            }
        },
    )
}

@Composable
fun NewPasswordScreen(s: Screen.NewPassword, vm: AppViewModel) {
    val c = MaterialTheme.colorScheme
    val fromMenu = s.back != null
    BackHandler(enabled = !s.busy, onBack = vm::cancelPasswordChange)
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Badge("✱", c.primary, size = 56)
        Text(if (fromMenu) "Change your password" else "Create your password", fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
        Text(
            if (fromMenu) {
                "Enter your current password, then choose a new one."
            } else {
                "You signed in with the office's password. Choose your own to keep your account safe."
            },
            color = c.onSurfaceVariant,
            fontSize = 14.sp,
        )
        if (fromMenu) {
            SecretField(s.current, vm::onCurrentPasswordChange, "Current password", !s.busy, false, ImeAction.Next)
        }
        SecretField(s.new, vm::onNewPasswordChange, "New password", !s.busy, s.error != null, ImeAction.Next)
        StrengthBar(passwordStrength(s.new))
        SecretField(s.again, vm::onAgainChange, "Confirm password", !s.busy, s.error != null, ImeAction.Done, vm::changePassword)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (check in passwordChecks(s.new, s.again, s.roll)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier.size(18.dp).clip(CircleShape).background(if (check.ok) Good else c.outline),
                        contentAlignment = Alignment.Center,
                    ) { Text("✓", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                    Text(check.label, fontSize = 13.sp, color = if (check.ok) c.onSurface else c.onSurfaceVariant)
                }
            }
        }
        ErrorText(s.error)
        Spacer(Modifier.height(4.dp))
        GradientButton(if (s.busy) "Saving…" else "Save and continue", vm::changePassword, busy = s.busy)
        LinkButton(
            if (fromMenu) "Cancel" else "Cancel and sign out",
            vm::cancelPasswordChange,
            Modifier.fillMaxWidth(),
            enabled = !s.busy,
            muted = true,
        )
    }
}

/** Four segments, amber to green, for how strong the new password is. */
@Composable
private fun StrengthBar(level: Int) {
    val colors = listOf(Bad, Warn, Color(0xFF65A30D), Good)
    val label = listOf("", "Weak", "Fair", "Good", "Strong")[level]
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (i in 0 until 4) {
            Box(
                Modifier
                    .weight(1f)
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(if (i < level) colors[level - 1] else MaterialTheme.colorScheme.outline),
            )
        }
        Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 4.dp).size(width = 48.dp, height = 16.dp))
    }
}
