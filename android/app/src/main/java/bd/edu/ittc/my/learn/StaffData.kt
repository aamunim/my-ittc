package bd.edu.ittc.my.learn

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

// A teacher's own pages, as the website gives them (website/app/Support/LearnTeacherJson.php). A trainee in a
// list is a Line with the first letter of the name as its badge.

@Serializable
data class Desk(
    val name: String = "",
    /** Something to do first: to connect Google. */
    val ask: Block? = null,
    /** All there is to ask: also which class it was that was held on another day. From an older website only [ask]. */
    val asks: List<Block> = emptyList(),
    /** Classes can be held on Google Meet with links made here. */
    val google: Boolean = false,
    val papers: Few = Few(),
    val asked: Waiting = Waiting(),
    val rolls: Rolls = Rolls(),
    /** Classes whose recording this one can add. */
    val recordings: List<Line> = emptyList(),
    val classes: List<Lecture> = emptyList(),
    /** The next ones after today. */
    val ahead: List<Lecture> = emptyList(),
    val subjects: List<Course> = emptyList(),
) {
    @Serializable
    data class Waiting(val count: Int = 0, val questions: List<Asked> = emptyList())

    /** The rolls of today not called yet, and the first of them. */
    @Serializable
    data class Rolls(val count: Int = 0, val next: Next? = null)

    @Serializable
    data class Next(val to: String = "", val title: String = "", val sub: String = "", val at: String = "")
}

@Serializable
data class Tasks(val rows: List<Line> = emptyList())

/** An assignment. [ready]: marks to publish. [missing]: who has not handed it in. */
@Serializable
data class Given(
    val id: Long = 0,
    val title: String = "",
    val sub: String = "",
    val colour: Int? = null,
    val hidden: Boolean = false,
    val body: String? = null,
    val file: Attached? = null,
    val points: String = "",
    val rubric: List<Work.Point> = emptyList(),
    val ready: String? = null,
    val papers: List<Line> = emptyList(),
    val missing: List<Line> = emptyList(),
)

/** A paper to mark. [state]: sent, draft, done or back. [sent]: when, given back with the marks. [cut]: per cent taken off for being late. */
@Serializable
data class Script(
    val id: Long = 0,
    val title: String = "",
    val task: Named = Named(),
    val colour: Int? = null,
    val state: String = "",
    val tag: String? = null,
    val tone: String = "",
    val sub: String = "",
    val left: String? = null,
    val sent: Long = 0,
    val pages: List<Attached> = emptyList(),
    val pins: List<Pin> = emptyList(),
    val rubric: List<Row> = emptyList(),
    val points: Double = 0.0,
    val cut: Double = 0.0,
    val cutWords: String? = null,
    val comment: String? = null,
    val voice: String? = null,
    /** Comments often made. */
    val says: List<String> = emptyList(),
) {
    @Serializable
    data class Row(val name: String = "", val most: Double = 0.0, val got: Double? = null)
}

@Serializable
data class Exams(val rows: List<Line> = emptyList(), val subjects: List<Named> = emptyList())

/** How a quiz went. [hard]: the questions, those that went worst first. */
@Serializable
data class Went(
    val id: Long = 0,
    val title: String = "",
    val sub: String = "",
    val colour: Int? = null,
    val hidden: Boolean = false,
    val average: String = "",
    val part: Int = 0,
    val attempts: List<Line> = emptyList(),
    val hard: List<Hard> = emptyList(),
    val missing: List<Line> = emptyList(),
) {
    @Serializable
    data class Hard(val name: String = "", val part: Int = 0, val got: String = "")
}

/** The question bank. [of]: the subject seen, when it is one. */
@Serializable
data class Bank(val rows: List<Line> = emptyList(), val subjects: List<Named> = emptyList(), val of: Long? = null)

/**
 * A form of the website, drawn as it comes. [send]: where it goes. [drop]: what deletes the thing. [many]: a
 * second form under it.
 */
@Serializable
data class Form(
    val title: String = "",
    val sub: String? = null,
    val note: String? = null,
    val send: String = "",
    val press: String = "",
    val fields: List<Field> = emptyList(),
    val drop: Way? = null,
    /** Asked before [drop]. */
    val ask: String? = null,
    val many: Form? = null,
    /** Its files go one by one, each with how many there are ("count"). */
    val each: Boolean = false,
) {
    /**
     * [kind]: text, area, number, date, time, choice, check, file, files, points (what and how many), answers
     * ([value] is the right one's place), pick, stars, picture ([value] is the address of the one there is) or note (words
     * only). [had]: the files there are, [[key, name], ...]. [more]: not seen until asked for. [on]: it is there only while the field named first has one
     * of the values after it.
     */
    @Serializable
    data class Field(
        val kind: String = "",
        val name: String = "",
        val label: String = "",
        val value: String = "",
        val help: String? = null,
        val most: Int? = null,
        val required: Boolean = false,
        val options: List<List<String>> = emptyList(),
        val accept: List<String> = emptyList(),
        val on: List<String> = emptyList(),
        val rows: List<List<String>> = emptyList(),
        val groups: List<Group> = emptyList(),
        val picked: List<Long> = emptyList(),
        val had: List<List<String>> = emptyList(),
        val more: Boolean = false,
    )

    @Serializable
    data class Group(val title: String = "", val rows: List<Named> = emptyList())
}

/** The roll of a class. [states]: [["p", "Here"], ...]. [unknown]: who was in it on Google Meet, and nobody knows who that is. */
@Serializable
data class Call(val title: String = "", val colour: Int? = null, val sub: String = "", val note: String = "", val states: List<List<String>> = emptyList(), val unknown: List<Line> = emptyList(), val students: List<One> = emptyList()) {
    @Serializable
    data class One(val id: Long = 0, val state: String = "p", val title: String = "", val sub: String = "", val badge: String = "", val colour: Int? = null)
}

/** The in-course marks of a batch in a subject. A row's [Row.counted] stand where nothing is typed. */
@Serializable
data class Gradebook(val subjects: List<Named> = emptyList(), val batches: List<Named> = emptyList(), val of: Long? = null, val batch: Long? = null, val parts: List<Part> = emptyList(), val rows: List<Row>? = null) {
    @Serializable
    data class Part(val key: String = "", val name: String = "", val most: Double = 0.0)

    @Serializable
    data class Row(val id: Long = 0, val typed: List<String> = emptyList(), val counted: List<String> = emptyList(), val total: String = "", val title: String = "", val sub: String = "", val badge: String = "", val colour: Int? = null, val tag: String? = null, val tone: String = "")
}

@Serializable
data class Trainees(val waiting: List<Line> = emptyList(), val trainees: List<Line> = emptyList())

/** A class to observe. [id] is null when the trainee has not written it: [day], topic and class are asked too. */
@Serializable
data class Watch(
    val id: Long? = null,
    val student: Long = 0,
    val title: String = "",
    val sub: String = "",
    val day: String = "",
    val lines: List<String> = emptyList(),
    val most: Int = 10,
    val points: List<Int> = emptyList(),
    val comment: String? = null,
    val plan: List<Taught.Plan> = emptyList(),
)

/** The teachers' repository (website/app/Support/RepoJson.php). [found]: what was looked for; [more]: that there is more of it. [asked]: slides the office asks for. */
@Serializable
data class Repo(val courses: List<String> = emptyList(), val asked: List<Way> = emptyList(), val found: List<Line>? = null, val more: String? = null, val subjects: List<Of> = emptyList(), val late: List<Line> = emptyList()) {
    /** A subject. [states]: of each class, "slides", "some" (other files only) or "bare". */
    @Serializable
    data class Of(val id: Long = 0, val name: String = "", val courses: String = "", val colour: Int = 0, val states: List<String> = emptyList(), val ready: String = "", val mine: Boolean = false)
}

/** A subject of the repository with all its classes and their files. [mine]: this teacher may change them. */
@Serializable
data class Classes(val id: Long = 0, val name: String = "", val courses: String = "", val by: String? = null, val colour: Int = 0, val ready: String = "", val mine: Boolean = false, val classes: List<One> = emptyList()) {
    @Serializable
    data class One(val id: Long = 0, val n: String = "", val number: String = "", val name: String = "", val sub: String = "", val about: String? = null, val tip: String? = null, val items: List<Item> = emptyList())

    /** A file or a [link]. [versions]: when there is more than one, the newest first. */
    @Serializable
    data class Item(val id: Long = 0, val title: String = "", val sub: String = "", val badge: String = "", val link: String? = null, val file: Attached? = null, val versions: List<Version> = emptyList())

    @Serializable
    data class Version(val title: String = "", val sub: String = "", val used: Boolean = false, val file: Attached = Attached())
}

/** A form that waits on the phone for the internet. */
@Serializable
data class Later(val at: Long, val path: String, val fields: JsonObject)
