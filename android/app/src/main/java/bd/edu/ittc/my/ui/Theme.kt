package bd.edu.ittc.my.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

// The blue and red of the institute's logo. Red is an accent only: it also means overdue.
// The blue gradient sits behind white text in both light and dark.

val Deep = Color(0xFF0A4670)
val Blue = Color(0xFF0F75BD)
val Red = Color(0xFFEC202A)
val Good = Color(0xFF059669)
val Bad = Color(0xFFDC2626)
val Warn = Color(0xFFB45309)

val BrandGradient = Brush.linearGradient(listOf(Deep, Color(0xFF0C5F9A), Blue))

private val Light = lightColorScheme(
    primary = Blue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE6F2FB),
    onPrimaryContainer = Deep,
    secondary = Color(0xFFC4161F),
    background = Color(0xFFF4F8FB),
    onBackground = Color(0xFF0F172A),
    surface = Color.White,
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFF1F5F9),
    onSurfaceVariant = Color(0xFF64748B),
    outline = Color(0xFFE2E8F0),
    outlineVariant = Color(0xFFEEF2F7),
    error = Bad,
)

private val Dark = darkColorScheme(
    primary = Color(0xFF8CCBF2),
    onPrimary = Color(0xFF062B45),
    primaryContainer = Color(0xFF0A4670),
    onPrimaryContainer = Color(0xFFD6ECFA),
    secondary = Color(0xFFFF9DA2),
    background = Color(0xFF0A1420),
    onBackground = Color(0xFFE2E8F0),
    surface = Color(0xFF12202F),
    onSurface = Color(0xFFE2E8F0),
    surfaceVariant = Color(0xFF1A2C3F),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF2F455C),
    outlineVariant = Color(0xFF1D3044),
    error = Color(0xFFF87171),
)

@Composable
fun MyIttcTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
