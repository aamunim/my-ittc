package bd.edu.ittc.my.head

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import bd.edu.ittc.my.MainActivity
import bd.edu.ittc.my.MyIttcApp
import bd.edu.ittc.my.R
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.say
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json

/** Tells the principal of what they chose to hear, and one of the staff of what is new for them. The phone asks the server itself, every 15 minutes and when it is woken ([HeadPush]). */
class HeadWatch(private val context: Context) {
    private val prefs = context.getSharedPreferences("head-watch", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    val rules: HeadRules? get() = prefs.getString(RULES, null)?.let { runCatching { json.decodeFromString(HeadRules.serializer(), it) }.getOrNull() }
    val told: String? get() = prefs.getString(TOLD, null)

    fun learn(rules: HeadRules) = prefs.edit { putString(RULES, json.encodeToString(HeadRules.serializer(), rules)) }

    fun start() {
        // Fifteen minutes is the least the phone allows.
        val work = PeriodicWorkRequestBuilder<HeadWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, work)
    }

    /** Signed out: what was shown goes too. */
    fun stop() {
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
        NotificationManagerCompat.from(context).run {
            cancel(ABSENT, 1)
            cancel(CUT, 1)
        }
        // Those of single people too.
        context.getSystemService(NotificationManager::class.java).run { activeNotifications.filter { it.notification.channelId == CHANNEL }.forEach { cancel(it.tag, it.id) } }
        prefs.edit { clear() }
    }

    /** The summary of the day was told already. */
    fun summed(today: String): Boolean = "$today summary" in prefs.getStringSet(NEWS, null).orEmpty()

    /** Asks, and tells what is new. */
    suspend fun ask(app: MyIttcApp) {
        val ask = askDay(null)
        try {
            if (app.entry.entry.mine) return tellMine(app.headAuth.call { app.api.head(it, ASK_MINE.action, ASK_MINE.body, ASK_MINE.kind) })
            val day = app.headAuth.call { app.api.head(it, ask.action, ask.body, ask.kind) }
            tell(day, day.now ?: LocalTime.now(ZoneId.of("Asia/Dhaka")).toString().take(5))
        } catch (_: SignedOut) {
            stop()
            app.headPush.stop()
        } catch (_: ApiException) {
            // The next time asks again.
        }
    }

    /** Once each: what the server still gives is remembered. */
    @Synchronized
    private fun tellMine(mine: HeadMine) {
        val before = prefs.getStringSet(MINE, null).orEmpty()
        val told = mineNews(mine).filter { it.key in before || show(it.tag, it.title, it.text) }.map { it.key }.toSet()
        if (told != before) prefs.edit { putStringSet(MINE, told) }
    }

    /** One at a time: woken while it asks by itself, it would tell twice. */
    @Synchronized
    fun tell(day: HeadDay, at: String) {
        day.tell?.let { learn(HeadRules(day.reach ?: day.hours, it, day.outRules?.tell == true, day.me != null && day.outRules?.ask == true)) }
        if (day.tell?.absentAt != null && told != day.today) {
            // Each once: some have a later time than the others.
            val known = prefs.getStringSet(MISSED, null).orEmpty().filter { it.startsWith(day.today) }.toSet()
            val missed = missingNews(day, at).filter { "${day.today} ${it.id}" !in known }
            val names = missed.map { it.name }
            val shown = names.isEmpty() || show(
                ABSENT,
                if (names.size == 1) say("{0} is not here yet", names[0]) else say("{0} are not here yet", names.size),
                if (names.size == 1) say("Staff attendance") else names.take(12).joinToString(", ") + if (names.size > 12) " +${names.size - 12}" else "",
            )
            if (shown) prefs.edit {
                putStringSet(MISSED, known + missed.map { "${day.today} ${it.id}" })
                if (allMissed(day, at)) putString(TOLD, day.today)
            }
        }
        // Once each; what was told of earlier days is forgotten.
        val before = prefs.getStringSet(NEWS, null).orEmpty().filter { it.startsWith(day.today) }.toSet()
        val now = (askNews(day) + taskNews(day) + timeNews(day) + deniedNews(day) + outingNews(day.today, day.myOutings) + inOutNews(day, at) + listOfNotNull(summaryNews(day, at))).filter { "${day.today} ${it.key}" !in before && show(it.tag, it.title, it.text) }
        if (now.isNotEmpty()) prefs.edit { putStringSet(NEWS, before + now.map { "${day.today} ${it.key}" }) }
        val device = day.device ?: return
        if (device.state != "cut_off") {
            NotificationManagerCompat.from(context).cancel(CUT, 1)
        } else if (day.tell?.cutOff == true && day.offWhy == null && at in day.hours.starts..day.hours.ends && prefs.getString(CUT, null) != device.seen) {
            // Once for each time it goes.
            if (show(CUT, say("The attendance device is cut off"), say("Last heard from at {0}. Look at its power and internet.", clock(device.seen?.substringAfter('T'))))) prefs.edit { putString(CUT, device.seen) }
        }
    }

    fun show(tag: String, title: String, text: String): Boolean {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "Staff attendance", NotificationManager.IMPORTANCE_DEFAULT))
        val open = Intent(context, MainActivity::class.java).setAction("$OPENS$tag").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val note = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_news)
            .setColor(0xFF0F75BD.toInt())
            .setContentTitle(if ((context.applicationContext as MyIttcApp).learnFiles.teacher) say("Attendance") + ": " + title else title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .build()
        NotificationManagerCompat.from(context).notify(tag, 1, note)
        return true
    }

    companion object {
        /** What the action of a pressed notification begins with. */
        const val OPENS = "head."
        private const val NAME = "head-watch"
        private const val CHANNEL = "attendance"
        private const val RULES = "rules"
        private const val TOLD = "told"
        private const val NEWS = "news"
        private const val MINE = "mine"
        private const val MISSED = "missed"
        private const val ABSENT = "absent"
        private const val CUT = "cut"
    }
}

class HeadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as MyIttcApp
        if (!app.headAuth.signedIn) {
            app.headWatch.stop()
            app.headPush.stop()
            return Result.success()
        }
        val now = LocalDateTime.now(ZoneId.of("Asia/Dhaka"))
        if (if (app.entry.entry.mine) now.hour !in 7..21 else !worthAsking(app.headWatch.rules, now, app.headWatch.told, app.headWatch.summed(now.toLocalDate().toString()))) return Result.success()
        app.headWatch.ask(app)
        return Result.success()
    }
}
