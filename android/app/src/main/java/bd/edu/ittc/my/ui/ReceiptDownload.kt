package bd.edu.ittc.my.ui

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
import bd.edu.ittc.my.receipt.today
import bd.edu.ittc.my.receipt.writeTo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Saving receipts as PDF: [save] makes and saves one; [saving] is the receipt being saved. */
class ReceiptSaver(val saving: String?, val save: (Receipt, Student) -> Unit)

/**
 * On Android 10 and later the PDF goes straight to Downloads/MY ITTC; on older phones the
 * system's "save as" asks where. Either way a message says so, with "Open".
 */
@Composable
fun rememberReceiptSaver(snack: SnackbarHostState): ReceiptSaver {
    val context = LocalContext.current
    val brand = LocalBrand.current
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf<String?>(null) }
    var waiting by remember { mutableStateOf<ByteArray?>(null) }
    val saveAs = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
        val bytes = waiting
        waiting = null
        saving = null
        if (uri != null && bytes != null) {
            scope.launch {
                val ok = withContext(Dispatchers.IO) { writeTo(context, uri, bytes) }
                done(scope, snack, context, if (ok) uri else null, "Receipt saved.")
            }
        }
    }
    return ReceiptSaver(saving) { r, student ->
        if (saving != null) return@ReceiptSaver
        saving = r.id
        scope.launch {
            val bytes = runCatching { withContext(Dispatchers.Default) { receiptPdf(r, student, brand, today()) } }.getOrNull()
            if (bytes == null) {
                saving = null
                snack.showSnackbar("Could not make the receipt. Please try again.")
                return@launch
            }
            val name = receiptFileName(r.receiptNo)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val uri = withContext(Dispatchers.IO) { saveToDownloads(context, name, bytes) }
                saving = null
                done(scope, snack, context, uri, "Saved to Downloads › MY ITTC")
            } else {
                waiting = bytes
                runCatching { saveAs.launch(name) }.onFailure {
                    waiting = null
                    saving = null
                    snack.showSnackbar("Could not save the receipt.")
                }
            }
        }
    }
}

private fun done(scope: CoroutineScope, snack: SnackbarHostState, context: Context, uri: Uri?, message: String) {
    scope.launch {
        if (uri == null) {
            snack.showSnackbar("Could not save the receipt. Please try again.")
            return@launch
        }
        val r = snack.showSnackbar(message, actionLabel = "Open", withDismissAction = true)
        if (r == SnackbarResult.ActionPerformed) {
            val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            try {
                context.startActivity(view)
            } catch (_: ActivityNotFoundException) {
                snack.showSnackbar("No app on this phone opens PDF files. Find it in Downloads.")
            }
        }
    }
}
