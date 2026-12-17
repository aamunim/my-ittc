package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import bd.edu.ittc.my.brand.Brand
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.AppViewModel
import bd.edu.ittc.my.Screen
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.util.initials

@Composable
fun App(vm: AppViewModel, screen: Screen, onUpdate: () -> Unit) {
    val brand by vm.brand.collectAsStateWithLifecycle()
    MyIttcTheme {
        CompositionLocalProvider(LocalBrand provides brand) { Screens(vm, screen, onUpdate) }
    }
}

/** The institute's name and logo, for every screen. */
val LocalBrand = staticCompositionLocalOf { Brand() }

@Composable
private fun Screens(vm: AppViewModel, screen: Screen, onUpdate: () -> Unit) {
    run {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            when (screen) {
                Screen.Starting -> Splash()
                is Screen.Problem -> Message(
                    mark = "!",
                    tint = MaterialTheme.colorScheme.error,
                    title = "Could not connect",
                    text = screen.message,
                    button = "Try again",
                    onClick = vm::start,
                )
                Screen.UpdateNeeded -> Message(
                    mark = "↑",
                    tint = MaterialTheme.colorScheme.primary,
                    title = "A new version is out",
                    text = "Update MY ITTC from the Play Store to continue.",
                    button = "Update",
                    onClick = onUpdate,
                )
                is Screen.Phone -> PhoneScreen(screen, vm)
                is Screen.Password -> PasswordScreen(screen, vm)
                is Screen.NewPassword -> NewPasswordScreen(screen, vm)
                is Screen.Code -> CodeScreen(screen, vm)
                is Screen.Pick -> PickScreen(screen.students, vm)
                is Screen.Home -> HomeScreen(screen, vm)
                is Screen.Pay -> PayScreen(screen, vm)
                is Screen.PayResult -> PayResultScreen(screen, vm)
                is Screen.ReceiptList -> ReceiptsScreen(screen, vm)
            }
        }
    }
}

/** The institute's logo on a white tile; without one (or an SVG one), the ITTC mark. */
@Composable
fun Logo(size: Int = 56) {
    val bytes = LocalBrand.current.logoBytes
    val image = remember(bytes) {
        bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }.getOrNull() }
    }
    val shape = RoundedCornerShape((size * 0.29).dp)
    Box(
        Modifier
            .size(size.dp)
            .shadow(14.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(shape)
            .background(Color.White),
        contentAlignment = Alignment.Center,
    ) {
        if (image != null) {
            Image(
                image,
                contentDescription = LocalBrand.current.name ?: "Logo",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize().padding((size * 0.12).dp),
            )
        } else {
            Text("ITTC", color = Indigo, fontWeight = FontWeight.Black, fontSize = (size * 0.27).sp)
        }
    }
}

/** "MY ITTC": MY small in a thin frame, ITTC big and bold with a soft white-to-lavender fill. */
@Composable
fun Wordmark(big: Int = 34) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        Text(
            "MY",
            color = Color.White,
            fontWeight = FontWeight.SemiBold,
            fontSize = (big * 0.4).sp,
            letterSpacing = (big * 0.11).sp,
            modifier = Modifier
                .border(1.5.dp, Color.White.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                .padding(start = 9.dp, end = 5.dp, top = 2.dp, bottom = 2.dp),
        )
        Text(
            "ITTC",
            style = TextStyle(
                brush = Brush.verticalGradient(listOf(Color.White, Color(0xFFC7D2FE))),
                fontWeight = FontWeight.Black,
                fontSize = big.sp,
                letterSpacing = (big * 0.06).sp,
            ),
        )
    }
}

@Composable
private fun Splash() {
    GradientBox(Modifier.fillMaxSize()) {
        Column(
            Modifier.align(Alignment.Center),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Logo(80)
            LocalBrand.current.name?.let {
                Text(it, color = Color.White.copy(alpha = 0.92f), fontWeight = FontWeight.Bold, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 32.dp))
            }
            Wordmark()
            Spacer(Modifier.height(8.dp))
            CircularProgressIndicator(Modifier.size(26.dp), color = Color.White, strokeWidth = 2.5.dp)
        }
    }
}

@Composable
private fun Message(mark: String, tint: Color, title: String, text: String, button: String, onClick: () -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Centered {
            Badge(mark, tint, size = 64)
            Text(title, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, textAlign = TextAlign.Center)
            Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            GradientButton(button, onClick)
        }
    }
}

@Composable
private fun PickScreen(students: List<Student>, vm: AppViewModel) {
    Column(Modifier.fillMaxSize()) {
        PageBar("Choose a student", onBack = null)
        LazyColumn(
            Modifier.fillMaxSize().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Text(
                    "This number belongs to more than one student. Whose fees do you want to see?",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 13.sp,
                )
            }
            items(students, key = { it.id }) { st ->
                Panel(onClick = { vm.open(st) }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Badge(initials(st.fullName), MaterialTheme.colorScheme.primary, size = 42)
                        Column(Modifier.weight(1f)) {
                            Text(st.fullName, fontWeight = FontWeight.Bold)
                            Text(
                                listOfNotNull(st.studentCode, st.course, st.batch).joinToString(" · "),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text("›", fontSize = 22.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            item {
                Box(Modifier.fillMaxWidth().navigationBarsPadding(), contentAlignment = Alignment.Center) {
                    LinkButton("Sign out", vm::signOut, muted = true)
                }
            }
        }
    }
}
