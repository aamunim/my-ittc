package bd.edu.ittc.my.learn

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.CookieManager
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
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.MainActivity
import bd.edu.ittc.my.MyIttcApp
import bd.edu.ittc.my.R
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.Tongue
import bd.edu.ittc.my.util.say
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/**
 * News of the LMS as notifications of the phone. While the LMS is open to this student or teacher, the phone asks
 * the website about every half hour, except at night; what cannot wait, as a class that is moved, wakes it ([bd.edu.ittc.my.head.HeadPush]).
 */
class NewsWatch(private val context: Context) {
    private val prefs = context.getSharedPreferences("news", Context.MODE_PRIVATE)

    /** The newest already told, or null before the first time. */
    var last: Long?
        get() = prefs.getLong("last", -1).takeIf { it >= 0 }
        set(value) = prefs.edit { putLong("last", value ?: -1) }

    private val push get() = (context.applicationContext as MyIttcApp).headPush

    fun start() {
        push.learn(true)
        val work = PeriodicWorkRequestBuilder<NewsWorker>(30, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInitialDelay(15, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, work)
        // The name it had while it came every hour.
        WorkManager.getInstance(context).cancelUniqueWork("learn-news")
    }

    /** The LMS closed, or signed out: nothing more is asked, and what was shown goes. */
    fun stop() {
        push.learn(false)
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
        WorkManager.getInstance(context).cancelUniqueWork("learn-news")
        // Those of the fees stay.
        val shown = context.getSystemService(NotificationManager::class.java)
        shown.activeNotifications.filter { it.notification.channelId == CHANNEL }.forEach { shown.cancel(it.tag, it.id) }
        prefs.edit { clear() }
    }

    fun show(news: List<News>) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "LMS", NotificationManager.IMPORTANCE_DEFAULT))
        val app = context.applicationContext as MyIttcApp
        // To whom has other parts too, which one it is of.
        val of = if (app.learnFiles.teacher && (app.headAuth.signedIn || app.officeCookies.on)) say("Teacher") + ": " else ""
        for (one in news) {
            val open = Intent(context, MainActivity::class.java).setAction("learn.${one.id}").putExtra(PAGE, one.page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val note = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_news)
                .setColor(0xFF0F75BD.toInt())
                .setContentTitle(of + one.text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(one.text))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
                .build()
            NotificationManagerCompat.from(context).notify(one.id.toInt(), note)
        }
    }

    /** Asks the website, and tells what is new. */
    suspend fun ask(app: MyIttcApp) {
        val door = try {
            if (app.auth.signedIn) {
                val id = app.offline.load()?.studentId ?: return
                app.auth.call { app.learn.enter(it, id, last, Tongue.bangla) }
            } else if (app.learnFiles.teacher) {
                app.learn.news(CookieManager.getInstance().getCookie("${app.learn.site}/learn").orEmpty(), last, Tongue.bangla, "MyIttcApp/${BuildConfig.VERSION_NAME}")
            } else {
                return stop()
            }
        } catch (_: SignedOut) {
            return stop()
        } catch (_: ApiException) {
            // The next time asks again.
            return
        }
        show(toTell(last, door.news).mapNotNull { one -> (one.page.takeIf(::isDrawn) ?: learnPage(one.url, app.learn.site))?.let { one.copy(page = it) } })
        door.newest?.let { last = maxOf(it, last ?: 0) }
    }

    companion object {
        private const val NAME = "learn-news-30"
        private const val CHANNEL = "learn"
        const val PAGE = "learn_page"
    }
}

/** What to tell of an answer, at most five at once. Nothing the first time: that is old news. */
fun toTell(last: Long?, news: List<News>): List<News> = if (last == null) emptyList() else news.filter { it.id > last }.sortedBy { it.id }.takeLast(5)

/** From ten at night to seven in the morning the phone stays quiet. */
fun isNight(hour: Int): Boolean = hour >= 22 || hour < 7

class NewsWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as MyIttcApp
        // The use of the app that is not told yet.
        app.usage.tell()
        app.crash.tell(app.learn::crashed)
        if (isNight(LocalTime.now(ZoneId.of("Asia/Dhaka")).hour)) return Result.success()
        app.news.ask(app)
        return Result.success()
    }
}
