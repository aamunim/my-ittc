package bd.edu.ittc.my.learn

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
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
    /** Work whose day is past. */
    val late: Boolean = false,
    /** A person. */
    val id: Long = 0,
    /** The page it opens, where [go] does not say it. */
    val to: String? = null,
) {
    val path: String? get() = to ?: pathOf(go)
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
        "recording" -> "learn/recordings"
        "repo" -> "teachers"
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
    /** For its teacher: the page of who is in it now, on Google Meet. */
    val live: String? = null,
    /** For its teacher: the page of its roll. */
    val call: String? = null,
    /** For its teacher: the form of its online link, and whether it has one. */
    val link: String? = null,
    val linked: Boolean = false,
    val tag: String? = null,
    val tone: String = "",
    /** Its hour in the routine, when it has another one on this day. */
    val was: String? = null,
    /** For its teacher: where it is moved, for this one day. */
    val move: Move? = null,
) {
    /** [title] names the button that opens [to]; [back]: what puts it back where it was. */
    @Serializable
    data class Move(val to: String = "", val title: String = "", val back: String? = null)
}

@Serializable
data class Few(val count: Int = 0, val rows: List<Line> = emptyList())

@Serializable
data class Today(
    val name: String = "",
    /** Something to do first, over the page: to connect Google. */
    val ask: Block? = null,
    val week: List<Day> = emptyList(),
    val next: Next? = null,
    val lessonsShut: Boolean = false,
    val tasks: Few = Few(),
    val quizzes: Few = Few(),
    val classes: List<Lecture> = emptyList(),
    val subjects: List<Course> = emptyList(),
    val materials: List<Line> = emptyList(),
    /** Null from a website that does not tell these yet. */
    val attendance: Came? = null,
    val finished: Finished? = null,
    /** The newest notice not read yet. */
    val news: Line? = null,
) {
    /** [part]: the percent of classes the student was in, null before the first roll call. [need]: what the college asks for. */
    @Serializable
    data class Came(val part: Int? = null, val need: Int = 0)

    /** The lessons that are open, and how many of them are finished. */
    @Serializable
    data class Finished(val done: Int = 0, val all: Int = 0)

    @Serializable
    data class Day(val day: String = "", val did: Boolean = false)

    @Serializable
    data class Next(val go: List<JsonPrimitive> = emptyList(), val title: String = "", val sub: String = "", val subject: Course = Course())
}

/** A file of the LMS. [kind]: picture, audio, pdf or other. [keep]: it may be downloaded. */
@Serializable
data class Attached(val id: Long = 0, val url: String = "", val name: String = "", val kind: String = "other", val size: String = "", val keep: Boolean = false)

@Serializable
data class Week(val title: String = "", val before: String = "", val after: String = "", val days: List<Day> = emptyList()) {
    @Serializable
    data class Day(val title: String = "", val sub: String = "", val today: Boolean = false, val classes: List<Lecture> = emptyList())
}

@Serializable
data class Courses(val batch: String? = null, val subjects: List<Course> = emptyList())

/** A lesson in a chapter. [opens]: the day it opens, when it is not open yet. */
@Serializable
data class Step(val id: Long = 0, val title: String = "", val sub: String = "", val kind: String = "", val done: Boolean = false, val here: Boolean = false, val opens: String? = null, val hidden: Boolean = false)

/** A page to go to, and the words for it. */
@Serializable
data class Way(val to: String = "", val title: String = "")

/** [tab]: lessons, recordings, materials, work or questions, and only that one's list is here. [add]: a teacher may add to it. [missing]: for its teacher, the classes whose recording is not there yet. */
@Serializable
data class Subject(val subject: Course = Course(), val tab: String = "lessons", val chapters: List<Chapter> = emptyList(), val rows: List<Line> = emptyList(), val questions: List<Asked> = emptyList(), val add: Way? = null, val missing: List<Line> = emptyList()) {
    @Serializable
    data class Chapter(val title: String = "", val here: Boolean = false, val done: Int = 0, val lessons: List<Step> = emptyList())
}

/** A question of a trainee. [same]: this one has it too, as [others] have. */
@Serializable
data class Asked(
    val id: Long = 0,
    val body: String = "",
    val sub: String = "",
    val colour: Int = 0,
    val pinned: Boolean = false,
    val mine: Boolean = false,
    val same: Boolean = false,
    val others: Int = 0,
    val count: Int = 0,
    val answers: List<Reply> = emptyList(),
) {
    @Serializable
    data class Reply(val id: Long = 0, val body: String? = null, val sub: String = "", val best: Boolean = false, val voice: String? = null)
}

@Serializable
data class Lesson(
    val id: Long = 0,
    val title: String = "",
    val sub: String = "",
    val subject: Course = Course(),
    /** YouTube's id of it. */
    val video: String? = null,
    val file: Attached? = null,
    val body: String? = null,
    val done: Boolean = false,
    val note: String? = null,
    val next: Go? = null,
    val chapter: List<Step> = emptyList(),
    val materials: List<Line> = emptyList(),
    val questions: List<Asked> = emptyList(),
    /** For its teacher: the form that changes it, and the one that adds a material to it. */
    val edit: String? = null,
    val add: String? = null,
) {
    @Serializable
    data class Go(val go: List<JsonPrimitive> = emptyList(), val title: String = "")
}

/** The recording of a class. [video]: YouTube's id of it, or [drive]: Google Drive's. [edit]: for its teacher, the form that changes it. */
@Serializable
data class Recorded(
    val title: String = "",
    val sub: String = "",
    val subject: Course = Course(),
    val video: String? = null,
    val drive: String? = null,
    val parts: List<Part> = emptyList(),
    val others: List<Line> = emptyList(),
    val edit: String? = null,
) {
    /** It begins at second [at], which is [clock] as it is read. */
    @Serializable
    data class Part(val at: Int = 0, val clock: String = "", val name: String = "")
}

/** [kinds]: [["pdf", "PDF"], ...]. */
@Serializable
data class Materials(val rows: List<Line> = emptyList(), val kinds: List<List<String>> = emptyList())

@Serializable
data class Material(
    val id: Long = 0,
    val kind: String = "",
    val badge: String = "",
    val title: String = "",
    val sub: String = "",
    val colour: Int? = null,
    val starred: Boolean = false,
    val body: String? = null,
    val link: String? = null,
    /** To read here. */
    val file: Attached? = null,
    val download: Attached? = null,
    /** Why it cannot be read here. */
    val wait: String? = null,
    /** For its teacher: the form that changes it. */
    val edit: String? = null,
)

/** The assignments: those to do, and the others. */
@Serializable
data class Works(val waiting: List<Line> = emptyList(), val rows: List<Line> = emptyList())

/** [state]: none, sent, back (do it again), done, or hidden: marked, but not to be seen until the fee is paid. */
@Serializable
data class Work(
    val id: Long = 0,
    val title: String = "",
    val sub: String = "",
    val colour: Int? = null,
    val body: String? = null,
    val file: Attached? = null,
    val rubric: List<Point> = emptyList(),
    val points: String = "",
    val state: String = "none",
    val sent: Sent? = null,
    val submit: Submit = Submit(),
    val result: Result? = null,
) {
    @Serializable
    data class Point(val name: String = "", val most: String = "", val got: String? = null, val part: Int = 0)

    @Serializable
    data class Sent(val at: String = "", val number: String = "", val pages: List<Attached> = emptyList())

    /** [shut]: it would be taken, were it not for an overdue fee. [mb] in all, [most] files. */
    @Serializable
    data class Submit(val open: Boolean = false, val shut: Boolean = false, val mb: Int = 10, val most: Int = 20, val late: String? = null)

    @Serializable
    data class Result(val score: String? = null, val cut: String? = null, val comment: String? = null, val voice: String? = null, val pins: List<Pin> = emptyList())
}

/** A teacher's mark on a page: [f] is the file, [p] the page of a PDF, [x] and [y] 0 to 1, [k] ok, no or c with words ([t]). */
@Serializable
data class Pin(val f: Long = 0, val p: Int = 0, val x: Float = 0f, val y: Float = 0f, val k: String = "", val t: String = "")

@Serializable
data class Quizzes(val open: List<Line> = emptyList(), val practice: List<Practice> = emptyList(), val rows: List<Line> = emptyList()) {
    @Serializable
    data class Practice(val id: Long = 0, val name: String = "", val colour: Int? = null, val sub: String = "")
}

/** Before a quiz. */
@Serializable
data class Quiz(val id: Long = 0, val title: String = "", val sub: String = "", val open: Boolean = false, val rules: List<String> = emptyList())

/** During it. [left]: seconds, null without a limit. */
@Serializable
data class Exam(val attempt: Long = 0, val title: String = "", val left: Int? = null, val questions: List<Question> = emptyList()) {
    @Serializable
    data class Question(val body: String = "", val options: List<String> = emptyList(), val mine: Int? = null)
}

/** After it. [practice]: the subject, when it was only that. [later]: when the right answers show. */
@Serializable
data class Score(
    val title: String = "",
    val score: String = "",
    val of: String = "",
    val part: Int = 0,
    val words: String = "",
    val practice: Long? = null,
    val later: String? = null,
    val answers: List<Answer> = emptyList(),
) {
    @Serializable
    data class Answer(val body: String = "", val mine: String? = null, val right: String = "", val ok: Boolean = false, val why: String? = null, val lesson: Lesson? = null)

    @Serializable
    data class Lesson(val id: Long = 0, val name: String = "")
}

/** A subject or a lesson, only by its name. */
@Serializable
data class Named(val id: Long = 0, val name: String = "")

@Serializable
data class Forum(val rows: List<Asked> = emptyList(), val subjects: List<Named> = emptyList(), val common: Int = 0)

/** The questions many ask, with the college's answers: about everything first, then by subject. */
@Serializable
data class Common(val groups: List<Group> = emptyList()) {
    @Serializable
    data class Group(val title: String = "", val rows: List<Row> = emptyList())

    @Serializable
    data class Row(val id: Long = 0, val title: String = "", val text: String = "")

    /** Those with [words] in the question or its answer. */
    fun with(words: String): List<Group> = groups.map { g -> g.copy(rows = g.rows.filter { words in it.title.lowercase() || words in it.text.lowercase() }) }.filter { it.rows.isNotEmpty() }
}

@Serializable
data class Talk(val question: Asked = Asked(), val canDelete: Boolean = false)

/** The form of a new question. [lesson]: it is about this one. [anonymous]: the name may be hidden. */
@Serializable
data class Asking(val subjects: List<Named> = emptyList(), val subject: Long? = null, val lesson: Named? = null, val anonymous: Boolean = false)

@Serializable
data class Marks(val sheet: Boolean = false, val grades: List<Grade> = emptyList(), val tasks: List<Line> = emptyList(), val quizzes: List<Line> = emptyList()) {
    /** The published in-course marks of a subject. */
    @Serializable
    data class Grade(val subject: String = "", val colour: Int? = null, val total: String = "", val part: Int = 0, val on: String = "", val parts: List<Work.Point> = emptyList())
}

/** The published marks as the office prints them, to keep as a PDF named [file]. The first [parts] of [head] come before the total. */
@Serializable
data class ResultSheet(
    val college: String = "",
    val title: String = "",
    val under: String = "",
    val file: String = "",
    val facts: List<Portfolio.Fact> = emptyList(),
    val parts: Int = 0,
    val head: List<Head> = emptyList(),
    val rows: List<Row> = emptyList(),
    val sums: List<Sum> = emptyList(),
    val notes: List<String> = emptyList(),
    val signs: List<String> = emptyList(),
) {
    @Serializable
    data class Head(val name: String = "", val most: String? = null)

    /** A subject: a cell under each of the head, or why there is none ([wait]). [bad]: under the pass mark. */
    @Serializable
    data class Row(val name: String = "", val cells: List<String> = emptyList(), val bad: Boolean = false, val wait: String? = null)

    @Serializable
    data class Sum(val name: String = "", val text: String = "", val bad: Boolean = false)
}

/**
 * A page that is drawn as the website gives it (website/app/Http/Controllers/Learn/MeetController.php).
 * [again]: it is asked for again after so many seconds.
 */
@Serializable
data class Blocks(val title: String = "", val sub: String? = null, val again: Int? = null, val blocks: List<Block> = emptyList())

/**
 * [kind]: say (words, with a button that sends to [send] or opens [to]), sum (how much of something, with its [parts] in
 * percents of the whole, [[begins, long], ...]), counts, rows, or press (a button: [send] after asking [sure], or [open] in the browser).
 */
@Serializable
data class Block(
    val kind: String = "",
    val tone: String = "",
    val title: String = "",
    val text: String? = null,
    val press: String? = null,
    val to: String? = null,
    val send: String? = null,
    val sure: String? = null,
    val open: String? = null,
    val quiet: Boolean = false,
    val tag: String? = null,
    val parts: List<List<Double>> = emptyList(),
    val from: String = "",
    val till: String = "",
    val items: List<Count> = emptyList(),
    val rows: List<Line> = emptyList(),
    /** Answers to choose from with one press, in place of the button: each is sent to [to]. */
    val choices: List<Pick> = emptyList(),
) {
    @Serializable
    data class Pick(val pick: String = "", val title: String = "", val sub: String = "")

    @Serializable
    data class Count(val n: String = "", val name: String = "")
}

/** The attendance. [low]: under what the college asks for. [online]: the classes on Google Meet. [google]: these are set up. */
@Serializable
data class Presence(val part: Int = 0, val percent: String = "", val low: Boolean = false, val words: String = "", val subjects: List<Of> = emptyList(), val missed: List<Of> = emptyList(), val online: List<Line> = emptyList(), val google: Boolean = false) {
    @Serializable
    data class Of(val name: String = "", val sub: String = "", val colour: Int? = null, val part: Int = 0, val percent: String = "", val low: Boolean = false)
}

/** Practice teaching: the classes taught. */
@Serializable
data class Diary(val rows: List<Line> = emptyList(), val school: String = "", val observer: String? = null, val count: String = "", val goal: String = "", val part: Int = 0)

@Serializable
data class Taught(val id: Long = 0, val title: String = "", val sub: String = "", val plan: List<Plan> = emptyList(), val canDelete: Boolean = false, val seen: Seen? = null, val observe: String? = null) {
    @Serializable
    data class Plan(val field: String = "", val title: String = "", val text: String? = null)

    /** What the teacher who watched it gave. */
    @Serializable
    data class Seen(val score: String = "", val most: String = "", val comment: String? = null, val by: String = "", val lines: List<Work.Point> = emptyList())
}

/** The form of a class taught. [fixed]: it was observed, and only the plan may change. [classes]: those written before. */
@Serializable
data class TaughtForm(
    val id: Long? = null,
    val topic: String? = null,
    @SerialName("class") val grade: String? = null,
    val day: String = "",
    val fixed: Boolean = false,
    val classes: List<String> = emptyList(),
    val plan: List<Taught.Plan> = emptyList(),
)

/** All the classes a trainee taught, to keep as a PDF named [file]. */
@Serializable
data class Portfolio(val college: String = "", val title: String = "", val file: String = "", val facts: List<Fact> = emptyList(), val classes: List<Taught> = emptyList()) {
    @Serializable
    data class Fact(val name: String = "", val text: String = "")
}

@Serializable
data class Notices(val rows: List<Line> = emptyList())

/** One notice, whole. When it is taken back there is only [notice], which says so. */
@Serializable
data class Notified(val title: String = "", val sub: String = "", val body: String? = null, val file: Attached? = null, val notice: String? = null)

/** One page as it came, not taken apart yet: [frame] is read, the rest when it is shown. */
class Sheet(val text: String) {
    private val tree = LearnJson.parseToJsonElement(text) as JsonObject
    val frame: Frame = LearnJson.decodeFromJsonElement(Frame.serializer(), tree)

    /** Shows just what [other] shows: only the key of its forms may be another one. */
    fun same(other: Sheet): Boolean = text == other.text || tree - "csrf" == other.tree - "csrf"

    /** The next part of a long list, or null. */
    val more: Int? get() = (tree["next"] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.content?.toIntOrNull()

    fun <T> read(as_: KSerializer<T>): T = LearnJson.decodeFromJsonElement(as_, tree)

    /** This one with the next part of its list under it. */
    fun with(next: Sheet): Sheet {
        val rows = JsonArray((tree["rows"] as? JsonArray).orEmpty() + (next.tree["rows"] as? JsonArray).orEmpty())
        return Sheet(JsonObject(tree + mapOf("rows" to rows, "next" to (next.tree["next"] ?: JsonNull))).toString())
    }
}

/** What a form is answered with: words to show, and the page it leads to. [open]: one outside the app. */
@Serializable
data class Done(val ok: String? = null, val notice: String? = null, val to: String? = null, val left: Int? = null, val open: String? = null)

/** What the website found wrong in a form (422). */
@Serializable
internal data class Wrong(val message: String? = null, val errors: Map<String, List<String>> = emptyMap())
