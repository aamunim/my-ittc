package bd.edu.ittc.my.learn

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

// The LMS's pages as the website gives them (website/app/Support/LearnJson.php). Words, numbers and
// days are ready to show, in the page's language. Everything has a default: an older website may
// leave something out, and a newer one may add.

@OptIn(ExperimentalSerializationApi::class)
internal val LearnJson = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    explicitNulls = false
    namingStrategy = JsonNamingStrategy.SnakeCase
}

/** What every page has: [page] is what it is, [unread] the news not read yet. */
@Serializable
data class Frame(val page: String = "", val csrf: String? = null, val unread: Int = 0, val fee: FeeNote? = null, val shut: Boolean = false, val title: String? = null, val text: String? = null, val phone: Dial? = null)

/** An overdue fee, and what the college does about it ([act]: remind, limit or lock). */
@Serializable
data class FeeNote(val act: String = "", val title: String = "", val text: String = "")

@Serializable
data class Dial(val text: String = "", val dial: String = "")

/** A line of a list. [go]: the page it opens and its number. [tone]: g, y, r, b or nothing. [colour]: its subject's, 0 to 4. */
@Serializable
data class Line(
    val go: List<JsonPrimitive> = emptyList(),
    val title: String = "",
    val sub: String = "",
    val tag: String? = null,
    val tone: String = "",
    val colour: Int? = null,
    /** Materials: "PDF", "PPT"... */
    val badge: String? = null,
    val starred: Boolean = false,
    /** Notices. */
    val icon: String? = null,
    val new: Boolean = false,
) {
    val path: String? get() = pathOf(go)
}

/** ["task", 7] is learn/work/7. */
fun pathOf(go: List<JsonPrimitive>): String? {
    val id = go.getOrNull(1)?.contentOrNull?.toLongOrNull()
    val list = when (go.getOrNull(0)?.contentOrNull) {
        "subject" -> "learn/subjects"
        "lesson" -> "learn/subjects/lesson"
        "material" -> "learn/materials"
        "task" -> "learn/work"
        "quiz" -> "learn/quizzes"
        "question" -> "learn/questions"
        "taught" -> "learn/teaching"
        "marks" -> return "learn/marks"
        "routine" -> return "learn/routine"
        "work" -> return "learn/work"
        else -> return null
    }
    return if (id == null) null else "$list/$id"
}

/** [part]: percent finished; [parts]: of each chapter. */
@Serializable
data class Course(val id: Long = 0, val name: String = "", val by: String? = null, val lessons: String? = null, val colour: Int = 0, val part: Int = 0, val done: String = "", val parts: List<Int> = emptyList())

@Serializable
data class Lecture(
    val title: String = "",
    val colour: Int = 0,
    val from: String = "",
    val to: String = "",
    val sub: String = "",
    val off: Boolean = false,
    val now: Boolean = false,
    val past: Boolean = false,
    /** Its online room, while it can be joined. */
    val join: String? = null,
    val tag: String? = null,
    val tone: String = "",
)

@Serializable
data class Few(val count: Int = 0, val rows: List<Line> = emptyList())

@Serializable
data class Today(
    val name: String = "",
    val week: List<Day> = emptyList(),
    val next: Next? = null,
    val lessonsShut: Boolean = false,
    val tasks: Few = Few(),
    val quizzes: Few = Few(),
    val classes: List<Lecture> = emptyList(),
    val subjects: List<Course> = emptyList(),
    val materials: List<Line> = emptyList(),
) {
    @Serializable
    data class Day(val day: String = "", val did: Boolean = false)

    @Serializable
    data class Next(val go: List<JsonPrimitive> = emptyList(), val title: String = "", val sub: String = "", val subject: Course = Course())
}

/** One page as it came, not taken apart yet: [frame] is read, the rest when it is shown. */
class Sheet(val text: String) {
    private val tree = LearnJson.parseToJsonElement(text) as JsonObject
    val frame: Frame = LearnJson.decodeFromJsonElement(Frame.serializer(), tree)

    /** The next part of a long list, or null. */
    val more: Int? get() = (tree["next"] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.toIntOrNull()

    fun <T> read(as_: KSerializer<T>): T = LearnJson.decodeFromJsonElement(as_, tree)

    /** This one with the next part of its list under it. */
    fun with(next: Sheet): Sheet {
        val rows = JsonArray((tree["rows"] as? JsonArray).orEmpty() + (next.tree["rows"] as? JsonArray).orEmpty())
        return Sheet(JsonObject(tree + mapOf("rows" to rows, "next" to (next.tree["next"] ?: JsonNull))).toString())
    }
}

/** What a form is answered with: words to show, and the page it leads to. */
@Serializable
data class Done(val ok: String? = null, val notice: String? = null, val to: String? = null)

/** What the website found wrong in a form (422). */
@Serializable
internal data class Wrong(val message: String? = null, val errors: Map<String, List<String>> = emptyMap())
