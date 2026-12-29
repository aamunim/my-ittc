package bd.edu.ittc.my.ui

import bd.edu.ittc.my.util.say
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import bd.edu.ittc.my.api.Receipt
import bd.edu.ittc.my.api.Student
import bd.edu.ittc.my.receipt.receiptFileName
import bd.edu.ittc.my.receipt.receiptPdf
import bd.edu.ittc.my.receipt.saveToDownloads
import bd.edu.ittc.my.receipt.saveToPictures
import bd.edu.ittc.my.receipt.today
import bd.edu.ittc.my.receipt.writeTo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** An Excel file. */
const val SHEET = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/** What to save: [what] names it in messages ("receipt", "statement", "card"). */
class SaveJob(val key: String, val fileName: String, val mime: String, val what: String, val make: suspend () -> ByteArray)

/** Saving files: [save] makes and saves one; [saving] is the key of the one being saved. */
class FileSaver(val saving: String?, val save: (SaveJob) -> Unit)

/**
 * On Android 10 and later a PDF goes straight to Downloads/MY ITTC and a picture to
 * Pictures/MY ITTC; on older phones the system's "save as" asks where. Either way a message says
 * so, with "Open".
 */
@Composable
fun rememberFileSaver(snack: SnackbarHostState): FileSaver {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf<String?>(null) }
    var waiting by remember { mutableStateOf<Pair<SaveJob, ByteArray>?>(null) }
    val onChosen = { uri: Uri? ->
        val held = waiting
        waiting = null
        saving = null
        if (uri != null && held != null) {
            scope.launch {
                val ok = withContext(Dispatchers.IO) { writeTo(context, uri, held.second) }
                done(scope, snack, context, if (ok) uri else null, held.first, say("Saved."))
            }
        }
    }
    // "Save as" knows the file's type from the start, so one for each type the app saves.
    val saveAsPdf = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf"), onChosen)
    val saveAsPng = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png"), onChosen)
    val saveAsSheet = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(SHEET), onChosen)
    return FileSaver(saving) { job ->
        if (saving != null) return@FileSaver
        saving = job.key
        scope.launch {
            val bytes = runCatching { withContext(Dispatchers.Default) { job.make() } }.getOrNull()
            if (bytes == null) {
                saving = null
                snack.showSnackbar(say("Could not make the {0}. Please try again.", say(job.what)))
                return@launch
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val picture = job.mime.startsWith("image/")
                val uri = withContext(Dispatchers.IO) {
                    if (picture) saveToPictures(context, job.fileName, bytes, job.mime) else saveToDownloads(context, job.fileName, bytes, job.mime)
                }
                saving = null
                done(scope, snack, context, uri, job, if (picture) say("Saved to Pictures › MY ITTC") else say("Saved to Downloads › MY ITTC"))
            } else {
                waiting = job to bytes
                runCatching {
                    when (job.mime) {
                        "image/png" -> saveAsPng
                        SHEET -> saveAsSheet
                        else -> saveAsPdf
                    }.launch(job.fileName)
                }.onFailure {
                    waiting = null
                    saving = null
                    snack.showSnackbar(say("Could not save the {0}.", say(job.what)))
                }
            }
        }
    }
}

/** Saving receipts as PDF: [save] makes and saves one; [saving] is the receipt being saved. */
class ReceiptSaver(val saving: String?, val save: (Receipt, Student) -> Unit)

@Composable
fun rememberReceiptSaver(snack: SnackbarHostState): ReceiptSaver {
    val brand = LocalBrand.current
    val files = rememberFileSaver(snack)
    return ReceiptSaver(files.saving) { r, student ->
        files.save(SaveJob(r.id, receiptFileName(r.receiptNo), "application/pdf", "receipt") { receiptPdf(r, student, brand, today()) })
    }
}

private fun done(scope: CoroutineScope, snack: SnackbarHostState, context: Context, uri: Uri?, job: SaveJob, message: String) {
    scope.launch {
        if (uri == null) {
            snack.showSnackbar(say("Could not save the {0}. Please try again.", say(job.what)))
            return@launch
        }
        val r = snack.showSnackbar(message, actionLabel = say("Open"), withDismissAction = true)
        if (r == SnackbarResult.ActionPerformed) {
            val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, job.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            try {
                context.startActivity(view)
            } catch (_: ActivityNotFoundException) {
                snack.showSnackbar(say("No app on this phone opens this file. Find it in your files."))
            }
        }
    }
}
