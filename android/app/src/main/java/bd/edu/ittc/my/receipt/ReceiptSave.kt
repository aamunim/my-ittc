package bd.edu.ittc.my.receipt

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.RequiresApi

/**
 * Saves a PDF in Downloads/MY ITTC (Android 10 and later: no permission needed) and returns its
 * address, or null when it could not. Older phones use the system's "save as" instead.
 */
@RequiresApi(Build.VERSION_CODES.Q)
fun saveToDownloads(context: Context, fileName: String, bytes: ByteArray): Uri? {
    val resolver = context.contentResolver
    val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
        put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MY ITTC")
        put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
    return try {
        resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("no stream")
        resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        uri
    } catch (_: Exception) {
        runCatching { resolver.delete(uri, null, null) }
        null
    }
}

/** Writes the PDF where the student chose (the system's "save as", on older phones). */
fun writeTo(context: Context, uri: Uri, bytes: ByteArray): Boolean = runCatching {
    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } != null
}.getOrDefault(false)
