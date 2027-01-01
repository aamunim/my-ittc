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
    val Sun = icon("sun", "M8 12 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7 7 M17 17 L18.7 18.7 M5.3 18.7 L7 17 M17 7 L18.7 5.3")
    val Tasks = icon("tasks", "M8 5 H5 V21 H19 V5 H16 M8 3 H16 V7 H8 Z M9 14 L11.2 16.2 L15.5 11.5")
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
    val Down = icon("down", "M6 9 L12 15 L18 9")
    val Check = icon("check", "M5 13 L9 17 L19 7")
    val Cross = icon("cross", "M6 6 L18 18 M18 6 L6 18")
    val Globe = icon("globe", "M3 12 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M3 12 H21 M12 3 C15.5 6 15.5 18 12 21 M12 3 C8.5 6 8.5 18 12 21")
    val Clock = icon("clock", "M3 12 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M12 7 V12 L15 14")
    val Download = icon("download", "M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19")
    val Key = icon("key", "M4 16 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M11 13 L20 4 M16 8 L19 11")
    val Language = icon("language", "M4 5 H13 M8.5 3 V5 C8.5 10 6.5 13 3.5 15 M6 9 C7 12 9 14 12 15 M12 21 L16.5 10 L21 21 M13.5 17.5 H19.5")
    val Exit = icon("exit", "M10 4 H5 V20 H10 M9 12 H21 M17 8 L21 12 L17 16")
    val EyeOff = icon("eyeOff", "M2 12 C5 6 8.5 5 12 5 C15.5 5 19 6 22 12 C19 18 15.5 19 12 19 C8.5 19 5 18 2 12 Z M4 4 L20 20")
    val School = icon("school", "M3 9 L12 4 L21 9 L12 14 Z M7 12 V17 C10 19 14 19 17 17 V12")
    val Board = icon("board", "M3 4 H21 V16 H3 Z M8 21 L12 16 L16 21 M7 8 H13 M7 12 H16")
    val Briefcase = icon("briefcase", "M3 8 H21 V20 H3 Z M9 8 V5 H15 V8 M3 13 H21 M12 12 V15")
    val Bell = icon("bell", "M6 16 V11 a6 6 0 0 1 12 0 V16 L20 18 H4 Z M10 21 H14")
    val Stack = icon("stack", "M12 3 L21 8 L12 13 L3 8 Z M3 12 L12 17 L21 12 M3 16 L12 21 L21 16")
    val Folder = icon("folder", "M3 6 H9 L11 8 H21 V19 H3 Z")
    val Pen = icon("pen", "M4 20 L5 15 L16 4 L20 8 L9 19 Z")
    val Quiz = icon("quiz", "M9 9 a3 3 0 1 1 4 3 C12 12.5 12 13 12 14 M12 17.6 V17.7 M4 4 H20 V21 H4 Z")
    val Chat = icon("chat", "M4 5 H20 V16 H9 L4 20 Z")
    val Mark = icon("mark", "M5 4 H19 V21 L12 17 L5 21 Z")
    val Calendar = icon("calendar", "M4 6 H20 V20 H4 Z M4 10 H20 M8 3 V8 M16 3 V8")
    val Play = icon("play", "M8 5 L19 12 L8 19 Z")
    val Video = icon("video", "M3 5 H21 V19 H3 Z M10 9 L15 12 L10 15 Z")
    val Link = icon("link", "M10 14 a4 4 0 0 0 6 0.5 l3 -3 a4 4 0 0 0 -6 -6 l-1 1 M14 10 a4 4 0 0 0 -6 -0.5 l-3 3 a4 4 0 0 0 6 6 l1 -1")
    val Picture = icon("picture", "M3 5 H21 V19 H3 Z M3 16 L8 11 L13 16 L16 13 L21 18 M15 9 H15.1")
    val Star = icon("star", "M12 3 L14.7 8.7 L21 9.5 L16.4 13.8 L17.6 20 L12 17 L6.4 20 L7.6 13.8 L3 9.5 L9.3 8.7 Z")
    val GoIn = icon("go-in", "M4 12 H15 M10 7 L15 12 L10 17 M19 4 V20")
    val GoOut = icon("go-out", "M20 12 H9 M14 7 L9 12 L14 17 M5 4 V20")
    val Next = icon("next", "M9 5 L16 12 L9 19")
    val Camera = icon("camera", "M4 8 H8 L10 5 H14 L16 8 H20 V19 H4 Z M12 10 a3.2 3.2 0 1 0 0.01 0")
    val Before = icon("before", "M15 5 L8 12 L15 19")
    val Search = icon("search", "M4 11 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 M16 16 L21 21")
    val Pause = icon("pause", "M8 5 V19 M16 5 V19")
    val Plus = icon("plus", "M12 5 V19 M5 12 H19")
    val Mic = icon("mic", "M9 6 a3 3 0 0 1 6 0 V11 a3 3 0 0 1 -6 0 Z M5 11 a7 7 0 0 0 14 0 M12 18 V21")
    val Mail = icon("mail", "M3 5 H21 V19 H3 Z M3 6 L12 13 L21 6")
    val Minus = icon("minus", "M5 12 H19")
    val Face = icon("face", "M4 8 V6 a2 2 0 0 1 2 -2 H8 M16 4 H18 a2 2 0 0 1 2 2 V8 M20 16 V18 a2 2 0 0 1 -2 2 H16 M8 20 H6 a2 2 0 0 1 -2 -2 V16 M9 10 V11 M15 10 V11 M9 15 C10.8 16.5 13.2 16.5 15 15")
    val Chart = icon("chart", "M5 20 V11 M12 20 V4 M19 20 V14")
    val Settings = icon("settings", "M4 7 H13 M17 7 H20 M4 17 H7 M11 17 H20 M13 7 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M7 17 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0")
}
