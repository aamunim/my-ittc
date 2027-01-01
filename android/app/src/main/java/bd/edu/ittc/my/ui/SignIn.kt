package bd.edu.ittc.my.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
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
import bd.edu.ittc.my.session.Role as Who
import bd.edu.ittc.my.sms.SmsCodeListener
import bd.edu.ittc.my.roleOf
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.latinDigits
import bd.edu.ittc.my.util.maskPhone
import bd.edu.ittc.my.util.passwordChecks
import bd.edu.ittc.my.util.passwordStrength
import bd.edu.ittc.my.util.say
import kotlinx.coroutines.flow.first

/** For the phone's password manager, which fills these in and offers to keep them. */
internal val NameHere = Modifier.semantics { contentType = ContentType.Username }
internal val PasswordHere = Modifier.semantics { contentType = ContentType.Password }
internal val NewPasswordHere = Modifier.semantics { contentType = ContentType.NewPassword }

/** What a tab shows on the ticket: [form] above the tear line, [below] under it. */
private class Slip(val title: String, val subtitle: String?, val below: @Composable ColumnScope.() -> Unit, val form: @Composable ColumnScope.() -> Unit)

/**
 * The sign-in screen: a ticket on the logo's blue, with a tab for each who signs in. The tabs, the tear
 * line and the button stay in their places when the tab changes.
 */
@Composable
fun SignInScreen(s: Screen, vm: AppViewModel) {
    val busy = s is Screen.Password && s.busy || s is Screen.Phone && s.busy || s is Screen.Code && s.busy || s is Screen.TeacherEntry && s.busy || s is Screen.OfficeEntry && s.busy
    val role = roleOf(s) ?: return
    // Back: to the tab the app opens on, then out. A form's second step has its own below.
    BackHandler(enabled = !busy && role != vm.homeRole) { vm.turnTo(vm.homeRole) }
    val slip = when (s) {
        is Screen.Password -> passwordSlip(s, vm)
        is Screen.Phone -> phoneSlip(s, vm)
        is Screen.Code -> codeSlip(s, vm)
        is Screen.TeacherEntry -> teacherSlip(s, vm)
        is Screen.OfficeEntry -> officeSlip(s, vm)
        else -> return
    }
    LightStatusIcons()
    val c = MaterialTheme.colorScheme
    Box(Modifier.fillMaxSize().background(Blue), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier
                .widthIn(max = 480.dp)
                .fillMaxSize()
                // Around the scrolling, so the field being typed in is brought above the keyboard.
                .imePadding()
                .verticalScroll(rememberScrollState())
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                if (Tongue.bangla) "English" else "বাংলা",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                modifier = Modifier.align(Alignment.End).padding(top = 8.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.16f))
                    .clickable(role = Role.Button) { Tongue.turn(!Tongue.bangla) }.padding(horizontal = 16.dp, vertical = 9.dp),
            )
            Logo(80)
            Spacer(Modifier.height(12.dp))
            Text(
                LocalBrand.current.name ?: "MY ITTC",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 21.sp,
                lineHeight = 26.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(20.dp))
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                    .background(c.surface)
                    .padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 6.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (vm.roles.size > 1) RoleTabs(vm.roles, role, enabled = !busy, onTurn = vm::turnTo)
                // As high as the student's form, the highest of the three.
                Column(Modifier.fillMaxWidth().heightIn(min = 296.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
                            Text(slip.title, fontWeight = FontWeight.Bold, fontSize = 23.sp, lineHeight = 28.sp, color = c.onSurface, modifier = Modifier.semantics { heading() })
                            if (vm.remembered(s)) {
                                Text(
                                    say("Not you?"),
                                    color = c.primary,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 14.sp,
                                    modifier = Modifier.clip(CircleShape).clickable(enabled = !busy, role = Role.Button, onClickLabel = say("Forget this name"), onClick = vm::notMe).padding(horizontal = 10.dp, vertical = 5.dp),
                                )
                            }
                        }
                        if (slip.subtitle != null) Text(slip.subtitle, fontSize = 14.sp, color = c.onSurfaceVariant)
                    }
                    // Of its own for each: a password shown in one is not shown in the next.
                    key(s::class) { slip.form(this) }
                }
            }
            TearLine()
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(bottomStart = 26.dp, bottomEnd = 26.dp))
                    .background(c.surface)
                    .padding(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) { slip.below(this) }
            Spacer(Modifier.height(28.dp))
        }
    }
}

/** "Student | Teacher | Staff". */
@Composable
private fun RoleTabs(roles: List<Who>, chosen: Who, enabled: Boolean, onTurn: (Who) -> Unit) {
    val c = MaterialTheme.colorScheme
    // Long words, large letters or a narrow phone: the icon goes over the word.
    val stacked = Tongue.bangla || LocalDensity.current.fontScale > 1.1f || LocalConfiguration.current.screenWidthDp < 360
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.surfaceVariant).padding(4.dp).selectableGroup()) {
        for (one in roles) {
            val on = one == chosen
            val ink = if (on) Color.White else c.onSurfaceVariant
            val face = Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(if (on) Blue else Color.Transparent)
                .selectable(selected = on, enabled = enabled, role = Role.Tab) { onTurn(one) }
                .padding(horizontal = 2.dp, vertical = 5.dp)
            val icon = @Composable {
                Icon(
                    when (one) {
                        Who.Student -> AppIcons.School
                        Who.Teacher -> AppIcons.Board
                        Who.Staff, Who.Principal -> AppIcons.Briefcase
                    },
                    contentDescription = null,
                    Modifier.size(17.dp),
                    tint = ink,
                )
            }
            val label = @Composable {
                BasicText(
                    when (one) {
                        Who.Student -> say("Student")
                        Who.Teacher -> say("Teacher")
                        Who.Staff, Who.Principal -> say("Staff")
                    },
                    style = LocalTextStyle.current.copy(color = ink, fontWeight = FontWeight.Bold, fontSize = 14.sp),
                    maxLines = 1,
                    autoSize = TextAutoSize.StepBased(minFontSize = 9.sp, maxFontSize = 14.sp, stepSize = 0.5.sp),
                )
            }
            if (stacked) {
                Column(face, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    icon()
                    label()
                }
            } else {
                Row(face, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)) {
                    icon()
                    label()
                }
            }
        }
    }
}

/** The ticket's dashed tear line, with a bite out of each side. */
@Composable
private fun TearLine() {
    val c = MaterialTheme.colorScheme
    Canvas(Modifier.fillMaxWidth().height(24.dp)) {
        val r = size.height / 2
        val paper = Path().apply { addRect(Rect(Offset.Zero, size)) }
        val bites = Path().apply {
            addOval(Rect(Offset(0f, r), r))
            addOval(Rect(Offset(size.width, r), r))
        }
        drawPath(Path.combine(PathOperation.Difference, paper, bites), c.surface)
        val dash = 6.dp.toPx()
        drawLine(
            c.outline,
            Offset(22.dp.toPx(), r),
            Offset(size.width - 22.dp.toPx(), r),
            strokeWidth = 2.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash)),
        )
    }
}

/** The ticket's button: the one yellow thing in the app. */
@Composable
private fun TicketButton(text: String, onClick: () -> Unit, busy: Boolean) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clip(CircleShape)
            .background(Yellow)
            .clickable(enabled = !busy, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
    ) {
        Text(text, color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp)
        if (busy) {
            CircularProgressIndicator(Modifier.size(18.dp), color = Ink, strokeWidth = 2.dp)
        } else {
            Icon(AppIcons.Arrow, contentDescription = null, Modifier.size(20.dp), tint = Ink)
        }
    }
}

@Composable
private fun SmallPrint(text: String) {
    Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

private fun passwordSlip(s: Screen.Password, vm: AppViewModel) = Slip(
    say("Student sign-in"),
    say("Fees, receipts and LMS"),
    below = {
        TicketButton(if (s.busy) say("Signing in…") else say("Sign in"), vm::passwordLogin, busy = s.busy)
        SmallPrint(
            if (s.otpToo) {
                say("Your roll number and first password come from the office. 5 wrong tries lock sign-in for 15 minutes.")
            } else {
                say("Your roll number and first password come from the office. Forgot your password? Ask the office for a new one. 5 wrong tries lock sign-in for 15 minutes.")
            },
        )
    },
) {
    Field(
        value = s.roll,
        onChange = vm::onRollChange,
        label = say("Roll number"),
        icon = AppIcons.Person,
        placeholder = say("e.g. ITTC-25-0042"),
        modifier = NameHere,
        enabled = !s.busy,
        isError = s.error != null,
        keyboard = KeyboardOptions(
            keyboardType = KeyboardType.Ascii,
            capitalization = KeyboardCapitalization.Characters,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Next,
        ),
    )
    SecretField(s.password, vm::onPasswordChange, say("Password"), !s.busy, s.error != null, ImeAction.Done, vm::passwordLogin, PasswordHere)
    if (s.otpToo) {
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
            LinkButton(say("Forgot password? Use an SMS code"), vm::useCode, Modifier.offset(x = 12.dp), enabled = !s.busy)
        }
    }
    ErrorText(s.error)
}

/** A teacher's sign-in to the LMS; the first time also a password of their own. */
private fun teacherSlip(s: Screen.TeacherEntry, vm: AppViewModel) = Slip(
    if (s.first) say("Create your password") else say("Teacher sign-in"),
    if (s.first) say("You signed in with the office's password. Choose your own to keep your account safe.") else say("LMS and Teachers' repository"),
    below = {
        TicketButton(if (s.busy) say("Signing in…") else if (s.first) say("Save and continue") else say("Sign in"), vm::teacherLogin, busy = s.busy)
        if (!s.first) SmallPrint(say("The office gives the first password. Forgot yours? Ask the office for a new one."))
    },
) {
    if (s.first) {
        BackHandler(enabled = !s.busy) { vm.onTeacher { it.copy(first = false, new = "", again = "") } }
        SecretField(s.new, { new -> vm.onTeacher { it.copy(new = new.take(72)) } }, say("New password"), !s.busy, s.error != null, ImeAction.Next, modifier = NewPasswordHere)
        StrengthBar(passwordStrength(s.new))
        SecretField(s.again, { again -> vm.onTeacher { it.copy(again = again.take(72)) } }, say("Confirm password"), !s.busy, s.error != null, ImeAction.Done, vm::teacherLogin, NewPasswordHere)
    } else {
        Field(
            value = s.who,
            onChange = { who -> vm.onTeacher { it.copy(who = who.take(200)) } },
            label = say("Mobile number, or staff email"),
            icon = AppIcons.Phone,
            placeholder = "01XXXXXXXXX",
            modifier = NameHere,
            enabled = !s.busy,
            isError = s.error != null,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Next),
        )
        SecretField(s.password, { password -> vm.onTeacher { it.copy(password = password.take(200)) } }, say("Password"), !s.busy, s.error != null, ImeAction.Done, vm::teacherLogin, PasswordHere)
    }
    ErrorText(s.error)
}

/** The staff's sign-in, one for the website's part (then with the code of the 2FA app) and for attendance. */
private fun officeSlip(s: Screen.OfficeEntry, vm: AppViewModel) = Slip(
    if (s.first) say("Create your password") else if (s.codeToo) say("Enter the code") else say("Staff sign-in"),
    if (s.first) say("You signed in with the office's password. Choose your own to keep your account safe.") else if (s.codeToo) say("The 6 digits in your 2FA app now.") else say("For the website, and for your attendance"),
    below = {
        TicketButton(if (s.busy) say("Signing in…") else if (s.first) say("Save and continue") else say("Sign in"), vm::officeLogin, busy = s.busy)
        if (!s.codeToo && !s.first) SmallPrint(say("Forgot your password? Ask the office for a new one."))
    },
) {
    if (s.first) {
        BackHandler(enabled = !s.busy) { vm.onOffice { it.copy(first = false, password = "", new = "", again = "") } }
        SecretField(s.new, { new -> vm.onOffice { it.copy(new = new.take(72)) } }, say("New password"), !s.busy, s.error != null, ImeAction.Next, modifier = NewPasswordHere)
        StrengthBar(passwordStrength(s.new))
        SecretField(s.again, { again -> vm.onOffice { it.copy(again = again.take(72)) } }, say("Confirm password"), !s.busy, s.error != null, ImeAction.Done, vm::officeLogin, NewPasswordHere)
    } else if (s.codeToo) {
        val back = { vm.onOffice { it.copy(codeToo = false, code = "") } }
        BackHandler(enabled = !s.busy, onBack = back)
        CodeBoxes(s.code, !s.busy, s.error != null) { typed ->
            vm.onOffice { it.copy(code = latinDigits(typed).filter(Char::isDigit).take(6)) }
            if (latinDigits(typed).count(Char::isDigit) == 6) vm.officeLogin()
        }
        LinkButton(say("Back"), back, Modifier.offset(x = (-12).dp), enabled = !s.busy)
    } else {
        Field(
            value = s.email,
            onChange = { email -> vm.onOffice { it.copy(email = email.take(200)) } },
            label = say("Email or mobile number"),
            icon = AppIcons.Person,
            modifier = NameHere,
            enabled = !s.busy,
            isError = s.error != null,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false),
        )
        SecretField(s.password, { password -> vm.onOffice { it.copy(password = password.take(200)) } }, say("Password"), !s.busy, s.error != null, ImeAction.Done, vm::officeLogin, PasswordHere)
    }
    ErrorText(s.error)
}

private fun phoneSlip(s: Screen.Phone, vm: AppViewModel) = Slip(
    say("Student sign-in"),
    say("Use the mobile number you gave the office."),
    below = {
        TicketButton(if (s.busy) say("Sending…") else say("Send code"), vm::requestCode, busy = s.busy)
        SmallPrint(say("We will send a 6-digit code to this number by SMS."))
    },
) {
    if (s.passwordToo) BackHandler(enabled = !s.busy, onBack = vm::usePassword)
    Field(
        value = s.phone,
        onChange = vm::onPhoneChange,
        label = say("Mobile number"),
        icon = AppIcons.Phone,
        placeholder = "01XXXXXXXXX",
        enabled = !s.busy,
        isError = s.error != null,
        keyboard = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
        onDone = vm::requestCode,
    )
    if (s.passwordToo) {
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
            LinkButton(say("Use roll number and password"), vm::usePassword, Modifier.offset(x = 12.dp), enabled = !s.busy)
        }
    }
    ErrorText(s.error)
}

private fun codeSlip(s: Screen.Code, vm: AppViewModel) = Slip(
    say("Enter the code"),
    say("We sent a 6-digit code to {0}", maskPhone(s.phone)),
    below = {
        TicketButton(if (s.busy) say("Checking…") else say("Verify"), vm::verify, busy = s.busy)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            LinkButton(say("Change number"), vm::changeNumber, enabled = !s.busy)
            if (s.resendIn > 0) {
                Text(
                    say("Resend in {0}", digits("${s.resendIn / 60}:${(s.resendIn % 60).toString().padStart(2, '0')}")),
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(end = 12.dp),
                )
            } else {
                LinkButton(say("Resend code"), vm::resendCode, enabled = !s.busy)
            }
        }
    },
) {
    SmsCodeListener(key = s.phone, onCode = vm::onCodeFromSms)
    BackHandler(enabled = !s.busy, onBack = vm::changeNumber)
    CodeBoxes(s.code, enabled = !s.busy, isError = s.error != null) { typed ->
        val typedCode = latinDigits(typed).filter { it in '0'..'9' }.take(6)
        vm.onCodeChange(typedCode)
        if (typedCode.length == 6) vm.verify()
    }
    ErrorText(s.error)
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
        modifier = Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = say("6-digit code") },
        decorationBox = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (i in 0 until 6) {
                    val here = i == code.length && enabled
                    val border = when {
                        isError -> c.error
                        here -> c.primary
                        else -> Color.Transparent
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .height(54.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(c.surfaceVariant)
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
            .imePadding()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = Edge, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(if (fromMenu) say("Change your password") else say("Create your password"), fontWeight = FontWeight.ExtraBold, fontSize = 38.sp, lineHeight = 41.sp, letterSpacing = (-1).sp)
        Text(
            if (fromMenu) {
                say("Enter your current password, then choose a new one.")
            } else {
                say("You signed in with the office's password. Choose your own to keep your account safe.")
            },
            color = c.onSurfaceVariant,
            fontSize = 14.sp,
        )
        if (fromMenu) {
            SecretField(s.current, vm::onCurrentPasswordChange, say("Current password"), !s.busy, false, ImeAction.Next)
        }
        SecretField(s.new, vm::onNewPasswordChange, say("New password"), !s.busy, s.error != null, ImeAction.Next)
        StrengthBar(passwordStrength(s.new))
        SecretField(s.again, vm::onAgainChange, say("Confirm password"), !s.busy, s.error != null, ImeAction.Done, vm::changePassword)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (check in passwordChecks(s.new, s.again, s.roll)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier.size(18.dp).clip(CircleShape).background(if (check.ok) Good else c.outline),
                        contentAlignment = Alignment.Center,
                    ) { Icon(AppIcons.Check, contentDescription = null, Modifier.size(12.dp), tint = Color.White) }
                    Text(check.label, fontSize = 13.sp, color = if (check.ok) c.onSurface else c.onSurfaceVariant)
                }
            }
        }
        ErrorText(s.error)
        Spacer(Modifier.height(4.dp))
        MainButton(if (s.busy) say("Saving…") else say("Save and continue"), vm::changePassword, busy = s.busy)
        LinkButton(
            if (fromMenu) say("Cancel") else say("Cancel and sign out"),
            vm::cancelPasswordChange,
            Modifier.fillMaxWidth(),
            enabled = !s.busy,
            muted = true,
        )
    }
}

/** Four segments, amber to green, for how strong the new password is. */
@Composable
internal fun StrengthBar(level: Int) {
    val colors = listOf(Bad, Warn, Color(0xFF65A30D), Good)
    val label = listOf("", say("Weak"), say("Fair"), say("Good"), say("Strong"))[level]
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
        Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 4.dp).widthIn(min = 48.dp))
    }
}
