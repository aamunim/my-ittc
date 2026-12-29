package bd.edu.ittc.my.session

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import bd.edu.ittc.my.api.Session
import kotlinx.serialization.json.Json
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Where the signed-in session is kept. */
interface SessionStore {
    fun load(): Session?
    fun save(session: Session?)
}

/**
 * The session, encrypted with an AES key that lives in the Android Keystore and never leaves it.
 * Nothing here is backed up (see data_extraction_rules.xml); on a new phone the student signs in again.
 */
class KeystoreSessionStore(context: Context, name: String = "session") : SessionStore {
    private val prefs = context.getSharedPreferences(name, Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    override fun load(): Session? {
        val stored = prefs.getString(KEY, null) ?: return null
        return try {
            val plain = Sealer.open(Base64.decode(stored, Base64.NO_WRAP))
            json.decodeFromString(Session.serializer(), plain.decodeToString())
        } catch (_: Exception) {
            // The key is gone (e.g. the lock screen was reset) or the data is bad: sign in again.
            prefs.edit { remove(KEY) }
            null
        }
    }

    override fun save(session: Session?) {
        if (session == null) {
            prefs.edit { remove(KEY) }
            return
        }
        val sealed = Sealer.seal(json.encodeToString(Session.serializer(), session).encodeToByteArray())
        prefs.edit { putString(KEY, Base64.encodeToString(sealed, Base64.NO_WRAP)) }
    }

    private companion object {
        const val KEY = "sealed"
    }
}

/** AES-GCM with the app's key in the Android Keystore: for everything kept on the phone. */
internal object Sealer {
    private const val ALIAS = "my_ittc_session"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_SIZE = 12

    fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return cipher.iv + cipher.doFinal(plain)
    }

    fun open(sealed: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, IV_SIZE))
        return cipher.doFinal(sealed, IV_SIZE, sealed.size - IV_SIZE)
    }

    @Synchronized
    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
    }
}

/** For tests. */
class MemorySessionStore(private var session: Session? = null) : SessionStore {
    override fun load() = session
    override fun save(session: Session?) { this.session = session }
}
