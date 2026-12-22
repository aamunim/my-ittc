package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// The app's small building blocks: buttons, fields, pills, the top bar.

val Round = RoundedCornerShape(14.dp)

/** The main button: the brand gradient, full width. */
@Composable
fun GradientButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, busy: Boolean = false) {
    Box(
        modifier
            .fillMaxWidth()
            .height(52.dp)
            .shadow(if (enabled) 10.dp else 0.dp, Round, ambientColor = Blue, spotColor = Blue)
            .clip(Round)
            .background(BrandGradient)
            .alpha(if (enabled) 1f else 0.6f)
            .clickable(enabled = enabled && !busy, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
            Text(text, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
    }
}

/** A second button: outlined (or soft, filled lightly). */
@Composable
fun QuietButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, soft: Boolean = false) {
    val c = MaterialTheme.colorScheme
    Box(
        modifier
            .fillMaxWidth()
            .height(50.dp)
            .clip(Round)
            .background(if (soft) c.primaryContainer else Color.Transparent)
            .then(if (soft) Modifier else Modifier.border(1.5.dp, c.primary.copy(alpha = 0.35f), Round))
            .alpha(if (enabled) 1f else 0.5f)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = c.primary, fontWeight = FontWeight.Bold, fontSize = 14.5.sp) }
}

/** A link-like text button. */
@Composable
fun LinkButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, muted: Boolean = false) {
    TextButton(onClick = onClick, enabled = enabled, modifier = modifier) {
        Text(
            text,
            fontWeight = FontWeight.SemiBold,
            color = if (muted) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
        )
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
    focusedBorderColor = MaterialTheme.colorScheme.primary,
    unfocusedContainerColor = MaterialTheme.colorScheme.surface,
    focusedContainerColor = MaterialTheme.colorScheme.surface,
    disabledContainerColor = MaterialTheme.colorScheme.surface,
)

/** A text field with a label, rounded. */
@Composable
fun Field(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    enabled: Boolean = true,
    isError: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    onDone: () -> Unit = {},
    icon: ImageVector? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        placeholder = placeholder?.let { { Text(it) } },
        singleLine = true,
        enabled = enabled,
        isError = isError,
        shape = Round,
        colors = fieldColors(),
        leadingIcon = icon?.let { { Icon(it, contentDescription = null, Modifier.size(20.dp)) } },
        keyboardOptions = keyboard,
        keyboardActions = KeyboardActions(onDone = { onDone() }),
        modifier = modifier.fillMaxWidth(),
    )
}

/** A password field with Show / Hide. */
@Composable
fun SecretField(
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
        shape = Round,
        colors = fieldColors(),
        visualTransformation = if (shown) VisualTransformation.None else PasswordVisualTransformation(),
        leadingIcon = { Icon(AppIcons.Lock, contentDescription = null, Modifier.size(20.dp)) },
        trailingIcon = {
            IconButton(onClick = { shown = !shown }) {
                Icon(if (shown) AppIcons.EyeOff else AppIcons.Eye, contentDescription = if (shown) "Hide password" else "Show password", Modifier.size(20.dp))
            }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = imeAction),
        keyboardActions = KeyboardActions(onDone = { onDone() }),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** An error under a form, read out by TalkBack when it appears. */
@Composable
fun ErrorText(message: String?) {
    if (message == null) return
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.error.copy(alpha = 0.10f))
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .semantics { contentDescription = message; liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("!", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Black)
        Text(message, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    }
}

/** A small grey note with an "i". */
@Composable
fun Tip(text: String, modifier: Modifier = Modifier, mark: String = "i", tint: Color = Color.Unspecified) {
    val c = MaterialTheme.colorScheme
    val color = if (tint == Color.Unspecified) c.onSurfaceVariant else tint
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(if (tint == Color.Unspecified) c.surfaceVariant else tint.copy(alpha = 0.10f))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(mark, color = color, fontWeight = FontWeight.Bold, fontSize = 12.sp)
        Text(text, color = color, fontSize = 12.sp, lineHeight = 17.sp)
    }
}

/** A status pill: Paid, Overdue... The background is the colour, faint. */
@Composable
fun Pill(text: String, color: Color) {
    Text(
        text,
        color = color,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(CircleShape).background(color.copy(alpha = 0.13f)).padding(horizontal = 9.dp, vertical = 3.dp),
    )
}

/** A white rounded card. */
@Composable
fun Panel(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, padding: Int = 14, content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Box(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(c.surface)
            .border(1.dp, c.outlineVariant, RoundedCornerShape(18.dp))
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(padding.dp),
    ) { content() }
}

/** A rounded square with a letter or sign in it, for lists and tiles. */
@Composable
fun Badge(text: String, color: Color, size: Int = 38) {
    Box(
        Modifier.size(size.dp).clip(RoundedCornerShape((size / 3).dp)).background(color.copy(alpha = 0.13f)),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = color, fontWeight = FontWeight.ExtraBold, fontSize = (size * 0.4).sp) }
}

/** The top bar of an inner page: a back button, the title, and an action on the right. */
@Composable
fun PageBar(title: String, onBack: (() -> Unit)?, action: @Composable RowScope.() -> Unit = {}) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().statusBarsPadding().padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            Box(
                Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(c.surface)
                    .border(1.dp, c.outlineVariant, RoundedCornerShape(12.dp))
                    .clickable(role = Role.Button, onClick = onBack)
                    .semantics { contentDescription = "Back" },
                contentAlignment = Alignment.Center,
            ) { Text("←", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = c.onSurface) }
            Spacer(Modifier.width(12.dp))
        }
        Text(title, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = c.onBackground, modifier = Modifier.weight(1f))
        action()
    }
}

/** The brand gradient with two soft circles, behind the sign-in and the dashboard tops. */
@Composable
fun GradientBox(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    Box(modifier.background(BrandGradient)) {
        Box(Modifier.align(Alignment.TopEnd).size(200.dp).offsetCircle(60, -50))
        Box(Modifier.align(Alignment.BottomStart).size(150.dp).offsetCircle(-40, 60))
        content()
    }
}

private fun Modifier.offsetCircle(x: Int, y: Int) =
    offset(x.dp, y.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.07f))

@Composable
fun SectionTitle(text: String) {
    Text(text, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
}

@Composable
fun Centered(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { content() }
}
