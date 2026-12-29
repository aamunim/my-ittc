package bd.edu.ittc.my.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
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
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.platform.LocalView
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
import bd.edu.ittc.my.learn.LearnFiles
import bd.edu.ittc.my.util.say
import java.io.File
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The longest spoken comment. */
private const val LONGEST = 180_000

/** Records what is said to a file on the phone, at most [longest] ms. Made by [rememberRecorder]. */
internal class Recorder(private val context: Context, private val files: LearnFiles, private val longest: Int) {
    private var device: MediaRecorder? = null
    private var file: File? = null
    var on by mutableStateOf(false)
        private set
    var long by mutableIntStateOf(0)
    var problem by mutableStateOf<String?>(null)
    internal var done: (File) -> Unit = {}
    internal var ask: () -> Unit = {}

    /** Begins, after asking for the microphone when it was not allowed yet. */
    fun start() {
        if (on) return
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) begin() else ask()
    }

    internal fun begin() {
        problem = null
        val place = files.newVoice()
        @Suppress("DEPRECATION")
        val new = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
        try {
            new.setAudioSource(MediaRecorder.AudioSource.MIC)
            new.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            new.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            new.setAudioSamplingRate(44_100)
            new.setAudioEncodingBitRate(48_000)
            new.setMaxDuration(longest)
            new.setOutputFile(place.path)
            new.setOnInfoListener { _, what, _ -> if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) stop() }
            new.prepare()
            new.start()
            device = new
            file = place
            long = 0
            on = true
        } catch (_: IOException) {
            new.release()
            place.delete()
            problem = say("The microphone does not work now.")
        } catch (_: RuntimeException) {
            // Another app has it.
            new.release()
            place.delete()
            problem = say("The microphone does not work now.")
        }
    }

    /** Ends it and hands over the file, unless nothing was heard yet. */
    fun stop() = end { done(it) }

    /** Ends it and throws it away. */
    fun drop() = end { it.delete() }

    private fun end(then: (File) -> Unit) {
        val old = device ?: return
        val place = file ?: return
        device = null
        on = false
        // It throws when nothing was heard yet.
        val good = runCatching { old.stop() }.isSuccess && place.length() > 0
        old.release()
        if (good) then(place) else place.delete()
    }

    /** How loud it was since the last time this was asked, 0 to 1. */
    fun loud(): Float = runCatching { device?.maxAmplitude ?: 0 }.getOrDefault(0) / 32_767f
}

/** [onDone] gets the file when it is stopped, when it is [longest] ms long, or when the app goes out of sight. */
@Composable
internal fun rememberRecorder(longest: Int, onDone: (File) -> Unit): Recorder {
    val context = LocalContext.current
    val files = phoneFiles()
    val recorder = remember { Recorder(context, files, longest) }
    val done by rememberUpdatedState(onDone)
    recorder.done = { done(it) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { given -> if (given) recorder.begin() else recorder.problem = say("The microphone is not allowed.") }
    recorder.ask = { ask.launch(Manifest.permission.RECORD_AUDIO) }
    // Android gives no sound to an app that is not seen.
    LifecycleStartEffect(Unit) { onStopOrDispose { recorder.stop() } }
    if (recorder.on) {
        // The phone must not go to sleep in the middle of it.
        val view = LocalView.current
        DisposableEffect(view) {
            view.keepScreenOn = true
            onDispose { view.keepScreenOn = false }
        }
        LaunchedEffect(Unit) {
            val from = SystemClock.elapsedRealtime()
            while (true) {
                recorder.long = (SystemClock.elapsedRealtime() - from).toInt()
                delay(250)
            }
        }
    }
    return recorder
}

/**
 * Speaks a comment instead of writing it. [path]: the one spoken now, a file on the phone; [saved]: the one the
 * website has. [onChange] gets the new file's path, or null when it is taken away.
 */
@Composable
internal fun Speak(path: String, saved: Attached?, lms: Academic, onChange: (String?) -> Unit) {
    val c = MaterialTheme.colorScheme
    val recorder = rememberRecorder(LONGEST) { onChange(it.path) }
    val on = recorder.on
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val spoken = File(path).takeIf { path.isNotEmpty() && it.isFile }
        if (!on) {
            if (spoken != null) Voice(spoken.path, say("Your voice"), sizeOf(spoken.length())) { spoken } else if (saved != null) Voice(saved, lms)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                Modifier.clip(CircleShape).background(if (on) c.error else c.primary.copy(alpha = 0.10f)).clickable(role = Role.Button) {
                    if (on) recorder.stop() else recorder.start()
                }.heightIn(min = 48.dp).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val ink = if (on) c.onError else c.primary
                Icon(if (on) AppIcons.Pause else AppIcons.Mic, contentDescription = null, Modifier.size(19.dp), tint = ink)
                Text(if (on) say("Stop") + " " + clock(recorder.long) else if (spoken != null || saved != null) say("Record again") else say("Record your voice"), color = ink, fontWeight = FontWeight.Bold, fontSize = 14.5.sp)
            }
            if (!on && (spoken != null || saved != null)) LinkButton(say("Remove the voice"), { onChange(null) }, muted = true)
        }
        recorder.problem?.let { Text(it, color = c.error, fontSize = 13.5.sp) }
    }
}
