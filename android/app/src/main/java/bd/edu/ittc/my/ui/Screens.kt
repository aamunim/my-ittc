package bd.edu.ittc.my.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Installment
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.sms.SmsCodeListener
import bd.edu.ittc.my.util.bnDate
import bd.edu.ittc.my.util.bnDigits
import bd.edu.ittc.my.util.taka

@Composable
fun App(vm: AppViewModel, screen: Screen, onUpdate: () -> Unit) {
    MyIttcTheme {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            when (screen) {
                Screen.Starting -> Centered { CircularProgressIndicator(); Text("সংযোগ দেখা হচ্ছে…") }
                is Screen.Problem -> Centered {
                    Text(screen.message, textAlign = TextAlign.Center)
                    Button(onClick = vm::start) { Text("আবার চেষ্টা করুন") }
                }
                Screen.UpdateNeeded -> Centered {
                    Text("অ্যাপের নতুন সংস্করণ এসেছে।", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    Text("চালিয়ে যেতে Play Store থেকে MY ITTC হালনাগাদ করুন।", textAlign = TextAlign.Center)
                    Button(onClick = onUpdate) { Text("হালনাগাদ করুন") }
                }
                is Screen.Phone -> PhoneScreen(screen, vm)
                is Screen.Password -> PasswordScreen(screen, vm)
                is Screen.NewPassword -> NewPasswordScreen(screen, vm)
                is Screen.Code -> CodeScreen(screen, vm)
                is Screen.Pick -> PickScreen(screen.students, vm)
                is Screen.FeesScreen -> FeesScreen(screen, vm)
            }
        }
    }
}

@Composable
private fun Centered(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { content() }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Bar(title: String, actions: @Composable () -> Unit = {}) {
    TopAppBar(
        title = { Text(title, fontWeight = FontWeight.Bold) },
        actions = { actions() },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.primary,
            titleContentColor = MaterialTheme.colorScheme.onPrimary,
            actionIconContentColor = MaterialTheme.colorScheme.onPrimary,
        ),
    )
}

@Composable
private fun ErrorText(message: String?) {
    if (message != null) Text(message, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { contentDescription = message })
}

@Composable
private fun PhoneScreen(s: Screen.Phone, vm: AppViewModel) {
    Scaffold(topBar = { Bar("লগইন") }) { pad ->
        Column(Modifier.padding(pad).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("MY ITTC", fontWeight = FontWeight.Bold, fontSize = 24.sp, color = MaterialTheme.colorScheme.primary)
            OutlinedTextField(
                value = s.phone,
                onValueChange = vm::onPhoneChange,
                label = { Text("আপনার মোবাইল নম্বর") },
                placeholder = { Text("01XXXXXXXXX") },
                singleLine = true,
                enabled = !s.busy,
                isError = s.error != null,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { vm.requestCode() }),
                modifier = Modifier.fillMaxWidth(),
            )
            ErrorText(s.error)
            Button(onClick = vm::requestCode, enabled = !s.busy, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (s.busy) "পাঠানো হচ্ছে…" else "কোড পাঠান")
            }
            Text(
                "ভর্তির সময় অফিসে আপনার যে মোবাইল নম্বর দিয়েছেন সেটা দিন। এই নম্বরে SMS-এ ৬ সংখ্যার কোড যাবে।",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (s.passwordToo) {
                TextButton(onClick = vm::usePassword, enabled = !s.busy, modifier = Modifier.fillMaxWidth()) {
                    Text("রোল নম্বর আর পাসওয়ার্ড দিয়ে ঢুকুন")
                }
            }
        }
    }
}

@Composable
private fun SecretField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    enabled: Boolean,
    isError: Boolean,
    imeAction: ImeAction,
    onDone: () -> Unit = {},
) {
    var shown by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        enabled = enabled,
        isError = isError,
        visualTransformation = if (shown) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon = { TextButton(onClick = { shown = !shown }) { Text(if (shown) "লুকান" else "দেখান") } },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = imeAction),
        keyboardActions = KeyboardActions(onDone = { onDone() }),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun PasswordScreen(s: Screen.Password, vm: AppViewModel) {
    Scaffold(topBar = { Bar("লগইন") }) { pad ->
        Column(Modifier.padding(pad).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("MY ITTC", fontWeight = FontWeight.Bold, fontSize = 24.sp, color = MaterialTheme.colorScheme.primary)
            OutlinedTextField(
                value = s.roll,
                onValueChange = vm::onRollChange,
                label = { Text("রোল নম্বর") },
                placeholder = { Text("যেমন ITTC-25-0042") },
                singleLine = true,
                enabled = !s.busy,
                isError = s.error != null,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Ascii,
                    capitalization = KeyboardCapitalization.Characters,
                    autoCorrectEnabled = false,
                    imeAction = ImeAction.Next,
                ),
                modifier = Modifier.fillMaxWidth(),
            )
            SecretField(s.password, vm::onPasswordChange, "পাসওয়ার্ড", !s.busy, s.error != null, ImeAction.Done, vm::passwordLogin)
            ErrorText(s.error)
            Button(onClick = vm::passwordLogin, enabled = !s.busy, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (s.busy) "দেখা হচ্ছে…" else "লগইন")
            }
            Text(
                "রোল নম্বর আর প্রথম পাসওয়ার্ড অফিস থেকে পাবেন। ৫ বার ভুল পাসওয়ার্ড দিলে ১৫ মিনিট লগইন বন্ধ থাকবে।",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (s.otpToo) {
                TextButton(onClick = vm::useCode, enabled = !s.busy, modifier = Modifier.fillMaxWidth()) {
                    Text("পাসওয়ার্ড ভুলে গেছেন? SMS কোডে ঢুকুন")
                }
            } else {
                Text(
                    "পাসওয়ার্ড ভুলে গেলে অফিসে যোগাযোগ করুন, নতুন পাসওয়ার্ড দেবে।",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun NewPasswordScreen(s: Screen.NewPassword, vm: AppViewModel) {
    Scaffold(topBar = { Bar("নতুন পাসওয়ার্ড") }) { pad ->
        Column(Modifier.padding(pad).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(
                "অফিসের দেওয়া পাসওয়ার্ড বদলে নিজের একটা পাসওয়ার্ড দিন। কমপক্ষে ৮ অক্ষর। এরপর থেকে এটা দিয়েই লগইন করবেন।",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            SecretField(s.new, vm::onNewPasswordChange, "নতুন পাসওয়ার্ড", !s.busy, s.error != null, ImeAction.Next)
            SecretField(s.again, vm::onAgainChange, "আবার লিখুন", !s.busy, s.error != null, ImeAction.Done, vm::changePassword)
            ErrorText(s.error)
            Button(onClick = vm::changePassword, enabled = !s.busy, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (s.busy) "সংরক্ষণ হচ্ছে…" else "সংরক্ষণ করুন")
            }
            TextButton(onClick = vm::signOut, enabled = !s.busy) { Text("বাতিল করে লগআউট") }
        }
    }
}

@Composable
private fun CodeScreen(s: Screen.Code, vm: AppViewModel) {
    SmsCodeListener(key = s.phone, onCode = vm::onCodeFromSms)
    Scaffold(topBar = { Bar("কোড দিন") }) { pad ->
        Column(Modifier.padding(pad).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("${bnDigits(s.phone)} নম্বরে কোড পাঠানো হয়েছে।", color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(
                value = s.code,
                onValueChange = vm::onCodeChange,
                label = { Text("৬ সংখ্যার কোড") },
                singleLine = true,
                enabled = !s.busy,
                isError = s.error != null,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { vm.verify() }),
                modifier = Modifier.fillMaxWidth(),
            )
            ErrorText(s.error)
            Button(onClick = vm::verify, enabled = !s.busy, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Text(if (s.busy) "দেখা হচ্ছে…" else "লগইন")
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                TextButton(onClick = vm::changeNumber, enabled = !s.busy) { Text("নম্বর বদলান") }
                TextButton(onClick = vm::resendCode, enabled = s.resendIn <= 0 && !s.busy) {
                    Text(if (s.resendIn > 0) "আবার কোড চান (${bnDigits(s.resendIn.toString())} সেকেন্ড)" else "আবার কোড চান")
                }
            }
        }
    }
}

@Composable
private fun PickScreen(students: List<Student>, vm: AppViewModel) {
    Scaffold(topBar = { Bar("কোন ছাত্রের হিসাব দেখবেন?") }) { pad ->
        LazyColumn(Modifier.padding(pad).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text(
                    "এই নম্বরে একাধিক ছাত্র আছে।",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            items(students, key = { it.id }) { st ->
                Card(onClick = { vm.open(st) }, modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text(st.fullName, fontWeight = FontWeight.Bold)
                        Text(listOfNotNull(st.studentCode, st.course, st.batch).joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            item { TextButton(onClick = vm::signOut) { Text("লগআউট") } }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeesScreen(s: Screen.FeesScreen, vm: AppViewModel) {
    var menu by remember { mutableStateOf(false) }
    Scaffold(topBar = {
        Bar("ফি ও পেমেন্ট") {
            Box {
                TextButton(onClick = { menu = true }) { Text("মেনু", color = MaterialTheme.colorScheme.onPrimary) }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    if (s.canSwitch) DropdownMenuItem(text = { Text("ছাত্র বদলান") }, onClick = { menu = false; vm.switchStudent() })
                    DropdownMenuItem(text = { Text("লগআউট") }, onClick = { menu = false; vm.signOut() })
                }
            }
        }
    }) { pad ->
        PullToRefreshBox(isRefreshing = s.loading && s.fees != null, onRefresh = vm::loadFees, modifier = Modifier.padding(pad)) {
            LazyColumn(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item {
                    Spacer(Modifier.height(12.dp))
                    Text(s.student.fullName, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    Text(
                        listOfNotNull(s.student.studentCode, s.student.course, s.student.batch).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                val fees = s.fees
                when {
                    fees == null && s.loading -> item {
                        Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    }
                    fees == null -> item {
                        ErrorText(s.error)
                        Button(onClick = vm::loadFees) { Text("আবার চেষ্টা করুন") }
                    }
                    else -> {
                        if (s.error != null) item { ErrorText(s.error) }
                        item { Summary(fees) }
                        item { Text("কিস্তি", fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp)) }
                        if (fees.installments.isEmpty()) {
                            item { Text("এখনো কোনো কিস্তি নেই।", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                        items(fees.installments, key = { it.id }) { InstallmentRow(it) }
                        item { Spacer(Modifier.height(24.dp)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Summary(fees: Fees) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("এখন দেওয়ার মতো বাকি", style = MaterialTheme.typography.bodySmall)
            Text(taka(fees.totals.payable), fontWeight = FontWeight.Bold, fontSize = 28.sp)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Labeled("মোট ফি", taka(fees.totals.charged - fees.totals.discounted))
                Labeled("জমা", taka(fees.totals.paid))
                Labeled("মোট বাকি", taka(fees.totals.balance))
            }
            if (fees.totals.payable > 0 && !fees.online.enabled) {
                Text("অনলাইনে টাকা দেওয়া এখন বন্ধ আছে। অফিসে টাকা দিন।", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun Labeled(label: String, value: String) {
    Column {
        Text(label, style = MaterialTheme.typography.labelSmall)
        Text(value, fontWeight = FontWeight.SemiBold)
    }
}

private fun statusOf(i: Installment): Pair<String, Color> = when (i.status) {
    "paid" -> "পরিশোধিত" to Good
    "overdue" -> "মেয়াদ পেরিয়েছে" to Bad
    "partly_paid" -> "আংশিক জমা" to Warn
    else -> "বাকি" to Color.Unspecified
}

@Composable
private fun InstallmentRow(i: Installment) {
    val (label, color) = statusOf(i)
    Card(modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(i.label, fontWeight = FontWeight.SemiBold)
                Text("শেষ তারিখ ${bnDate(i.dueOn)}", style = MaterialTheme.typography.bodySmall)
                Text(label, style = MaterialTheme.typography.labelMedium, color = if (color == Color.Unspecified) MaterialTheme.colorScheme.onSurfaceVariant else color)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(taka(i.charged - i.discounted), fontWeight = FontWeight.SemiBold)
                if (i.balance > 0) Text("বাকি ${taka(i.balance)}", style = MaterialTheme.typography.bodySmall)
            }
            Spacer(Modifier.size(0.dp))
        }
    }
}
