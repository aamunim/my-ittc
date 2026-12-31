package bd.edu.ittc.my.session

import android.content.Context
import bd.edu.ittc.my.api.Login
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

/** Who signs in: a tab each on the sign-in screen. Principal is staff attendance, the principal's and the staff's own, which the staff's tab opens. */
enum class Role { Student, Teacher, Staff, Principal }

/** What a name is remembered of. */
enum class Name { Roll, Phone, Teacher, Staff, Principal }

/**
 * What the sign-in screen starts with, before the server is asked: [role] is who signed in on this phone
 * last (for staff: the part they used last), [names] what they wrote as their name (never a password), [login] the ways in as the server last told them, [mine]
 * that the last one in staff attendance was one of the staff, not the principal, [web] the email that opens the
 * website's part beside it.
 */
@Serializable
data class Entry(val role: Role = Role.Student, val names: Map<Name, String> = emptyMap(), val login: Login? = null, val mine: Boolean = false, val web: String? = null)

interface EntryStore {
    var entry: Entry
}

/** For tests. */
class MemoryEntryStore(override var entry: Entry = Entry()) : EntryStore

/** Sealed with the phone's key. */
class KeystoreEntryStore(context: Context) : EntryStore {
    private val file = File(context.filesDir, "entry.bin")
    private val json = Json { ignoreUnknownKeys = true }
    private var had: Entry? = null

    override var entry: Entry
        get() = had ?: (runCatching { json.decodeFromString(Entry.serializer(), Sealer.open(file.readBytes()).decodeToString()) }.getOrNull() ?: Entry()).also { had = it }
        set(value) {
            if (value == had) return
            had = value
            runCatching { file.writeBytes(Sealer.seal(json.encodeToString(Entry.serializer(), value).encodeToByteArray())) }
        }
}
