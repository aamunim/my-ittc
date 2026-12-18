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
fun saveToDownloads(context: Context, fileName: String, bytes: ByteArray, mime: String = "application/pdf"): Uri? {
    val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
        put(MediaStore.Downloads.MIME_TYPE, mime)
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MY ITTC")
        put(MediaStore.Downloads.IS_PENDING, 1)
    }
    return insert(context, MediaStore.Downloads.EXTERNAL_CONTENT_URI, values, bytes)
}

/** Saves a picture in Pictures/MY ITTC, where the gallery shows it (Android 10 and later). */
@RequiresApi(Build.VERSION_CODES.Q)
fun saveToPictures(context: Context, fileName: String, bytes: ByteArray, mime: String = "image/png"): Uri? {
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
        put(MediaStore.Images.Media.MIME_TYPE, mime)
        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/MY ITTC")
        put(MediaStore.Images.Media.IS_PENDING, 1)
    }
    return insert(context, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values, bytes)
}

@RequiresApi(Build.VERSION_CODES.Q)
private fun insert(context: Context, collection: Uri, values: ContentValues, bytes: ByteArray): Uri? {
    val resolver = context.contentResolver
    val uri = resolver.insert(collection, values) ?: return null
    return try {
        resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("no stream")
        resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        uri
    } catch (_: Exception) {
        runCatching { resolver.delete(uri, null, null) }
        null
    }
}

/** Writes the file where the student chose (the system's "save as", on older phones). */
fun writeTo(context: Context, uri: Uri, bytes: ByteArray): Boolean = runCatching {
    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } != null
}.getOrDefault(false)
