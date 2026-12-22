package bd.edu.ittc.my.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

// The app's line icons (24 x 24, one stroke width), tinted where they are shown.

private fun icon(name: String, path: String): ImageVector =
    ImageVector.Builder(name = name, defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(
            pathData = addPathNodes(path),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()

object AppIcons {
    val Home = icon("home", "M3 11 L12 3 L21 11 M5 10 V20 H19 V10")
    val Card = icon("card", "M3 7 Q3 5 5 5 H19 Q21 5 21 7 V17 Q21 19 19 19 H5 Q3 19 3 17 Z M3 10 H21")
    val IdCard = icon("id", "M3 6 Q3 4 5 4 H19 Q21 4 21 6 V18 Q21 20 19 20 H5 Q3 20 3 18 Z M7 10 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M6 16 C7 13.5 11 13.5 12 16 M14 9 H18 M14 13 H18")
    val Person = icon("person", "M8 8 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M4 21 C5.5 15 18.5 15 20 21")
    val Receipt = icon("receipt", "M5 3 H19 V21 L16 19 L14 21 L12 19 L10 21 L8 19 L5 21 Z M9 8 H15 M9 12 H15")
    val Document = icon("document", "M6 3 H14 L19 8 V21 H6 Z M14 3 V8 H19 M9 13 H16 M9 17 H16")
    val Book = icon("book", "M12 6 C9.5 4 6 3.7 3 4 V19 C6 18.7 9.5 19 12 21 C14.5 19 18 18.7 21 19 V4 C18 3.7 14.5 4 12 6 Z M12 6 V21")
    val Phone = icon("phone", "M5 3 H9 L11 8 L8 10 C9.5 13 11 14.5 14 16 L16 13 L21 15 V19 C21 20 20 21 19 21 C10 21 3 14 3 5 C3 4 4 3 5 3 Z")
    val Lock = icon("lock", "M5 13 Q5 11 7 11 H17 Q19 11 19 13 V19 Q19 21 17 21 H7 Q5 21 5 19 Z M8 11 V8 a4 4 0 0 1 8 0 V11")
    val Eye = icon("eye", "M2 12 C5 6 8.5 5 12 5 C15.5 5 19 6 22 12 C19 18 15.5 19 12 19 C8.5 19 5 18 2 12 Z M9 12 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0")
    val Arrow = icon("arrow", "M5 12 H19 M13 6 L19 12 L13 18")
    val Back = icon("back", "M19 12 H5 M11 6 L5 12 L11 18")
    val Check = icon("check", "M5 13 L9 17 L19 7")
    val Cross = icon("cross", "M6 6 L18 18 M18 6 L6 18")
    val Clock = icon("clock", "M3 12 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M12 7 V12 L15 14")
    val Download = icon("download", "M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19")
    val Key = icon("key", "M4 16 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M11 13 L20 4 M16 8 L19 11")
    val Language = icon("language", "M4 5 H13 M8.5 3 V5 C8.5 10 6.5 13 3.5 15 M6 9 C7 12 9 14 12 15 M12 21 L16.5 10 L21 21 M13.5 17.5 H19.5")
    val Exit = icon("exit", "M10 4 H5 V20 H10 M9 12 H21 M17 8 L21 12 L17 16")
    val EyeOff = icon("eyeOff", "M2 12 C5 6 8.5 5 12 5 C15.5 5 19 6 22 12 C19 18 15.5 19 12 19 C8.5 19 5 18 2 12 Z M4 4 L20 20")
}
