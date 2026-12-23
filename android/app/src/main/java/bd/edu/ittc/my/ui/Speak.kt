package bd.edu.ittc.my.ui

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleStartEffect
import bd.edu.ittc.my.learn.Academic
import bd.edu.ittc.my.learn.Attached
import bd.edu.ittc.my.util.say
import java.io.File
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The longest spoken comment. */
private const val LONGEST = 180_000

/**
 * Speaks a comment instead of writing it. [path]: the one spoken now, a file on the phone; [saved]: the one the
 * website has. [onChange] gets the new file's path, or null when it is taken away.
 */
@Composable
internal fun Speak(path: String, saved: Attached?, lms: Academic, onChange: (String?) -> Unit) {
    val c = MaterialTheme.colorScheme
    val context = LocalContext.current
    val files = phoneFiles()
    val change by rememberUpdatedState(onChange)
    var recorder by remember { mutableStateOf<Pair<MediaRecorder, File>?>(null) }
    var long by remember { mutableIntStateOf(0) }
    var problem by remember { mutableStateOf<String?>(null) }

    fun stop() {
        val (device, file) = recorder ?: return
        recorder = null
        // It throws when nothing was heard yet.
        val good = runCatching { device.stop() }.isSuccess && file.length() > 0
        device.release()
        if (good) change(file.path) else file.delete()
    }

    fun begin() {
        problem = null
        val file = files.newVoice()
        @Suppress("DEPRECATION")
        val device = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
        try {
            device.setAudioSource(MediaRecorder.AudioSource.MIC)
            device.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            device.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            device.setAudioSamplingRate(44_100)
            device.setAudioEncodingBitRate(48_000)
            device.setMaxDuration(LONGEST)
            device.setOutputFile(file.path)
            device.setOnInfoListener { _, what, _ -> if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) stop() }
            device.prepare()
            device.start()
            recorder = device to file
        } catch (_: IOException) {
            device.release()
            problem = say("The microphone does not work now.")
        } catch (_: RuntimeException) {
            // Another app has it.
            device.release()
            problem = say("The microphone does not work now.")
        }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { given -> if (given) begin() else problem = say("The microphone is not allowed.") }
    // Android gives no sound to an app that is not seen.
    LifecycleStartEffect(Unit) { onStopOrDispose { stop() } }
    val on = recorder != null
    LaunchedEffect(on) {
        long = 0
        val from = System.currentTimeMillis()
        while (on) {
            delay(250)
            long = (System.currentTimeMillis() - from).toInt()
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val spoken = File(path).takeIf { path.isNotEmpty() && it.isFile }
        if (!on) {
            if (spoken != null) Voice(spoken.path, say("Your voice"), sizeOf(spoken.length())) { spoken } else if (saved != null) Voice(saved, lms)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                Modifier.clip(CircleShape).background(if (on) c.error else c.primary.copy(alpha = 0.10f)).clickable(role = Role.Button) {
                    if (on) stop() else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) begin() else ask.launch(Manifest.permission.RECORD_AUDIO)
                }.heightIn(min = 48.dp).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val ink = if (on) c.onError else c.primary
                Icon(if (on) AppIcons.Pause else AppIcons.Mic, contentDescription = null, Modifier.size(19.dp), tint = ink)
                Text(if (on) say("Stop") + " " + clock(long) else if (spoken != null || saved != null) say("Record again") else say("Record your voice"), color = ink, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
            }
            if (!on && (spoken != null || saved != null)) LinkButton(say("Remove the voice"), { change(null) }, muted = true)
        }
        problem?.let { Text(it, color = c.error, fontSize = 13.5.sp) }
    }
}
