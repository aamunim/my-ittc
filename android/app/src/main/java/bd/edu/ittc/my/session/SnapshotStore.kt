package bd.edu.ittc.my.session

import android.content.Context
import bd.edu.ittc.my.api.Exam
import bd.edu.ittc.my.api.Fees
import bd.edu.ittc.my.api.Helpline
import bd.edu.ittc.my.api.IdCardInfo
import bd.edu.ittc.my.api.Login
import bd.edu.ittc.my.api.Profile
import bd.edu.ittc.my.api.Student
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.util.concurrent.Executors

/**
 * What the dashboard and the ID card last showed, so the app can show it at once on the next start,
 * even without a network. Only ever a copy: the server's answer replaces it.
 */
@Serializable
data class Snapshot(
    val students: List<Student>,
    val login: Login = Login(),
    /** The student the rest belongs to. */
    val studentId: String? = null,
    val fees: Fees? = null,
    /** When [fees] came from the server (epoch milliseconds). */
    val feesAt: Long = 0,
    val profile: Profile? = null,
    val card: IdCardInfo? = null,
    val helplines: List<Helpline> = emptyList(),
    val exams: List<Exam> = emptyList(),
    /** The LMS was open to this student. */
    val learn: Boolean = false,
    val photoTag: String? = null,
    /** The photo, base64. */
    val photo: String? = null,
)

interface SnapshotStore {
    fun load(): Snapshot?
    /** null removes the copy. */
    fun save(snapshot: Snapshot?)
}

/** For tests. */
class MemorySnapshotStore(private var snapshot: Snapshot? = null) : SnapshotStore {
    override fun load() = snapshot
    override fun save(snapshot: Snapshot?) { this.snapshot = snapshot }
}

/**
 * Kept in the app's own files, encrypted with the Keystore key (see [KeystoreSessionStore]).
 * Writing happens off the main thread, in order.
 */
class KeystoreSnapshotStore(context: Context) : SnapshotStore {
    private val file = File(File(context.filesDir, "offline"), "snapshot.bin")
    private val json = Json { ignoreUnknownKeys = true }
    private val writer = Executors.newSingleThreadExecutor()
    private var read = false
    private var memory: Snapshot? = null

    override fun load(): Snapshot? {
        if (!read) {
            read = true
            // A copy from an older version, or a lost key: start without it.
            memory = runCatching { json.decodeFromString(Snapshot.serializer(), Sealer.open(file.readBytes()).decodeToString()) }.getOrNull()
        }
        return memory
    }

    override fun save(snapshot: Snapshot?) {
        read = true
        memory = snapshot
        writer.execute {
            runCatching {
                if (snapshot == null) {
                    file.delete()
                    return@runCatching
                }
                file.parentFile?.mkdirs()
                val tmp = File(file.path + ".tmp")
                tmp.writeBytes(Sealer.seal(json.encodeToString(Snapshot.serializer(), snapshot).encodeToByteArray()))
                tmp.renameTo(file)
            }
        }
    }
}
