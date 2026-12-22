package bd.edu.ittc.my.ui

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import bd.edu.ittc.my.R

// The institute's logo sets the look: its blue pillars, its one red pillar and white between them.
// Blue is paid, red is to pay now, pale blue is still to come. Yellow is the sign-in button only.

val Ink = Color(0xFF0A2C47)
val Blue = Color(0xFF0F75BD)
val Red = Color(0xFFEC202A)
val Yellow = Color(0xFFFFC93C)
val Good = Color(0xFF0B7A45)
val Bad = Color(0xFFD5131D)
val Warn = Color(0xFFB45309)

/** The space at the sides of every page. */
val Edge = 22.dp

private val Light = lightColorScheme(
    primary = Blue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFDCEBF7),
    onPrimaryContainer = Ink,
    secondary = Bad,
    background = Color.White,
    onBackground = Ink,
    surface = Color.White,
    onSurface = Ink,
    surfaceVariant = Color(0xFFEEF4F9),
    onSurfaceVariant = Color(0xFF4B6478),
    surfaceContainerLow = Color.White,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color(0xFFEEF4F9),
    outline = Color(0xFFC3D4E2),
    outlineVariant = Color(0xFFDDE7EF),
    inverseSurface = Ink,
    inverseOnSurface = Color.White,
    error = Bad,
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7FC3F0),
    onPrimary = Color(0xFF062B45),
    primaryContainer = Color(0xFF1D3B54),
    onPrimaryContainer = Color(0xFFD6ECFA),
    secondary = Color(0xFFFF9DA2),
    background = Color(0xFF0A1622),
    onBackground = Color(0xFFE6EFF6),
    surface = Color(0xFF0F1F2E),
    onSurface = Color(0xFFE6EFF6),
    surfaceVariant = Color(0xFF16293B),
    onSurfaceVariant = Color(0xFF9DB4C6),
    surfaceContainerLow = Color(0xFF0F1F2E),
    surfaceContainer = Color(0xFF16293B),
    surfaceContainerHigh = Color(0xFF1D3B54),
    outline = Color(0xFF35506A),
    outlineVariant = Color(0xFF23394E),
    inverseSurface = Color(0xFFE6EFF6),
    inverseOnSurface = Ink,
    error = Color(0xFFFF8A8F),
)

// Bricolage Grotesque (SIL Open Font License: assets/bricolage-grotesque-OFL.txt). Latin only:
// Bangla and the taka sign come from the phone's own font.
val Bricolage = FontFamily(
    Font(R.font.bricolage_regular, FontWeight.Normal),
    Font(R.font.bricolage_semibold, FontWeight.SemiBold),
    Font(R.font.bricolage_bold, FontWeight.Bold),
    Font(R.font.bricolage_extrabold, FontWeight.ExtraBold),
)

private val Type = Typography().run {
    copy(
        bodyLarge = bodyLarge.copy(fontFamily = Bricolage, letterSpacing = 0.sp, lineHeight = 1.35.em),
        bodyMedium = bodyMedium.copy(fontFamily = Bricolage),
        bodySmall = bodySmall.copy(fontFamily = Bricolage),
        labelLarge = labelLarge.copy(fontFamily = Bricolage),
        labelMedium = labelMedium.copy(fontFamily = Bricolage),
        labelSmall = labelSmall.copy(fontFamily = Bricolage),
        titleMedium = titleMedium.copy(fontFamily = Bricolage),
    )
}

@Composable
fun MyIttcTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, typography = Type, content = content)
}

/** Dark clock and battery signs over the LMS's white pages, also when the phone is in dark mode. */
@Composable
fun DarkStatusIcons() {
    val view = LocalView.current
    val dark = isSystemInDarkTheme()
    DisposableEffect(view, dark) {
        val bars = (view.context as? Activity)?.window?.let { WindowCompat.getInsetsController(it, view) }
        bars?.isAppearanceLightStatusBars = true
        onDispose { bars?.isAppearanceLightStatusBars = !dark }
    }
}

/** White clock and battery signs while a blue page is on screen. */
@Composable
fun LightStatusIcons() {
    val view = LocalView.current
    val dark = isSystemInDarkTheme()
    DisposableEffect(view, dark) {
        val window = (view.context as? Activity)?.window
        val bars = window?.let { WindowCompat.getInsetsController(it, view) }
        bars?.isAppearanceLightStatusBars = false
        onDispose { bars?.isAppearanceLightStatusBars = !dark }
    }
}
