package bd.edu.ittc.my.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Brand = Color(0xFF0F6E56)
val Bad = Color(0xFFB42318)
val Warn = Color(0xFFB54708)
val Good = Color(0xFF067647)

private val Light = lightColorScheme(
    primary = Brand,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE7F4EF),
    onPrimaryContainer = Color(0xFF07382C),
    error = Bad,
)

private val Dark = darkColorScheme(
    primary = Color(0xFF6FD3B4),
    onPrimary = Color(0xFF00382B),
    primaryContainer = Color(0xFF0B5241),
    onPrimaryContainer = Color(0xFFCFF2E5),
    error = Color(0xFFFFB4AB),
)

@Composable
fun MyIttcTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
