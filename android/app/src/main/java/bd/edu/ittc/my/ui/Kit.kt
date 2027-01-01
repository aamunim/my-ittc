package bd.edu.ittc.my.ui

import bd.edu.ittc.my.util.say
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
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

/** The corners of tiles and buttons: nearly square, as the logo's pillars. */
val Round = RoundedCornerShape(7.dp)

/** The main button: dark, full width, its words on the left and an icon on the right. */
@Composable
fun MainButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    busy: Boolean = false,
    icon: ImageVector = AppIcons.Arrow,
) {
    val c = MaterialTheme.colorScheme
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .alpha(if (enabled || busy) 1f else 0.5f)
            .clip(Round)
            .background(c.inverseSurface)
            .clickable(enabled = enabled && !busy, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(text, color = c.inverseOnSurface, fontWeight = FontWeight.Bold, fontSize = 17.sp, modifier = Modifier.weight(1f))
        if (busy) {
            CircularProgressIndicator(Modifier.size(20.dp), color = c.inverseOnSurface, strokeWidth = 2.dp)
        } else {
            Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = c.inverseOnSurface)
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
            .heightIn(min = 52.dp)
            .alpha(if (enabled) 1f else 0.5f)
            .clip(Round)
            .background(if (soft) c.surfaceVariant else Color.Transparent)
            .then(if (soft) Modifier else Modifier.border(1.5.dp, c.outline, Round))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        contentAlignment = Alignment.CenterStart,
    ) { Text(text, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 16.sp) }
}

/** A link-like text button. */
@Composable
fun LinkButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, muted: Boolean = false) {
    TextButton(onClick = onClick, enabled = enabled, modifier = modifier) {
        Text(
            text,
            fontWeight = FontWeight.SemiBold,
            color = if (muted) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary.copy(alpha = if (enabled) 1f else 0.4f),
        )
    }
}

private val FieldShape = RoundedCornerShape(14.dp)

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    unfocusedBorderColor = Color.Transparent,
    disabledBorderColor = Color.Transparent,
    focusedBorderColor = MaterialTheme.colorScheme.primary,
    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
    focusedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
    disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
    errorContainerColor = MaterialTheme.colorScheme.surfaceVariant,
)

/** A field with its label above it. */
@Composable
private fun Labelled(label: String, field: @Composable (Modifier) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, fontSize = 13.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        field(Modifier.fillMaxWidth())
    }
}

/** A text field on a pale tile, its label above. */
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
    Labelled(label) { m ->
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            placeholder = placeholder?.let { { Text(it) } },
            singleLine = true,
            enabled = enabled,
            isError = isError,
            shape = FieldShape,
            colors = fieldColors(),
            leadingIcon = icon?.let { { Icon(it, contentDescription = null, Modifier.size(20.dp)) } },
            keyboardOptions = keyboard,
            keyboardActions = KeyboardActions(onDone = { onDone() }),
            modifier = m.then(modifier),
        )
    }
}

/** A password field with an eye to show it. */
@Composable
fun SecretField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    enabled: Boolean,
    isError: Boolean,
    imeAction: ImeAction,
    onDone: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    var shown by remember { mutableStateOf(false) }
    Labelled(label) { m ->
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            singleLine = true,
            enabled = enabled,
            isError = isError,
            shape = FieldShape,
            colors = fieldColors(),
            visualTransformation = if (shown) VisualTransformation.None else PasswordVisualTransformation(),
            leadingIcon = { Icon(AppIcons.Lock, contentDescription = null, Modifier.size(20.dp)) },
            trailingIcon = {
                IconButton(onClick = { shown = !shown }) {
                    Icon(if (shown) AppIcons.EyeOff else AppIcons.Eye, contentDescription = if (shown) say("Hide password") else say("Show password"), Modifier.size(20.dp))
                }
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone() }),
            modifier = m.then(modifier),
        )
    }
}

/** An error under a form, read out by TalkBack when it appears. */
@Composable
fun ErrorText(message: String?) {
    if (message == null) return
    Row(
        Modifier
            .fillMaxWidth()
            .clip(Round)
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
            .clip(Round)
            .background(if (tint == Color.Unspecified) c.surfaceVariant else tint.copy(alpha = 0.10f))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(mark, color = color, fontWeight = FontWeight.Bold, fontSize = 12.sp)
        Text(text, color = color, fontSize = 13.sp, lineHeight = 18.sp)
    }
}

/** A status word: Active, Test mode... The background is the colour, faint. */
@Composable
fun Pill(text: String, color: Color) {
    Text(
        text,
        color = color,
        fontSize = 12.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(RoundedCornerShape(5.dp)).background(color.copy(alpha = 0.13f)).padding(horizontal = 9.dp, vertical = 3.dp),
    )
}

/** A flat pale tile. */
@Composable
fun Panel(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, padding: Int = 16, content: @Composable () -> Unit) {
    Box(
        modifier
            .fillMaxWidth()
            .clip(Round)
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(padding.dp),
    ) { content() }
}

/** A square of colour with letters or an icon in it. */
@Composable
fun Badge(text: String, color: Color, size: Int = 40, icon: ImageVector? = null) {
    Box(Modifier.size(size.dp).clip(Round).background(color.copy(alpha = 0.13f)), contentAlignment = Alignment.Center) {
        if (icon != null) {
            Icon(icon, contentDescription = null, Modifier.size((size * 0.5).dp), tint = color)
        } else {
            Text(text, color = color, fontWeight = FontWeight.ExtraBold, fontSize = (size * 0.4).sp)
        }
    }
}

/** The top of a page: its title in large letters, a way back if it is not in the menu, an action. */
@Composable
fun PageBar(title: String, onBack: (() -> Unit)?, action: @Composable RowScope.() -> Unit = {}) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().statusBarsPadding().padding(start = Edge, end = Edge, top = 12.dp, bottom = 10.dp)) {
        if (onBack != null) {
            Box(
                Modifier
                    .offset(x = (-12).dp)
                    .size(48.dp)
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onBack)
                    .semantics { contentDescription = say("Back") },
                contentAlignment = Alignment.Center,
            ) { Icon(AppIcons.Back, contentDescription = null, Modifier.size(24.dp), tint = c.onBackground) }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                title,
                fontWeight = FontWeight.ExtraBold,
                fontSize = 38.sp,
                lineHeight = 42.sp,
                letterSpacing = (-1).sp,
                color = c.onBackground,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            action()
        }
    }
}

@Composable
fun SectionTitle(text: String) {
    Text(text, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.padding(top = 8.dp))
}

@Composable
fun Centered(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { content() }
}
