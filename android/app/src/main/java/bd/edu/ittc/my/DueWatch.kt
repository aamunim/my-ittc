package bd.edu.ittc.my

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
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.learn.isNight
import bd.edu.ittc.my.session.SignedOut
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/** Tells of a fee by a notification: before its day, on it, and once a week while it is overdue; and of an exam and its admit card. The phone asks the server itself, a few times a day. */
class DueWatch(private val context: Context) {
    private val prefs = context.getSharedPreferences("due", Context.MODE_PRIVATE)

    fun start() {
        val work = PeriodicWorkRequestBuilder<DueWorker>(6, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInitialDelay(1, TimeUnit.HOURS)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, work)
    }

    /** Signed out: what was shown goes too. */
    fun stop() {
        prefs.all.keys.forEach { NotificationManagerCompat.from(context).cancel("due.$it", 1) }
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
        prefs.edit { clear() }
    }

    /** Shows it, unless this very one was shown. [studentId] is followed by the exam's id for an exam's news. [name] when the phone has more than one student. */
    fun show(studentId: String, name: String?, news: DueNews) {
        if (prefs.getString(studentId, null) == news.key) return
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "Fees", NotificationManager.IMPORTANCE_DEFAULT))
        val open = Intent(context, MainActivity::class.java).setAction("due.$studentId").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val text = listOfNotNull(name, news.text, news.lateFee).joinToString(" · ")
        val note = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_news)
            .setColor(0xFF0F75BD.toInt())
            .setContentTitle(news.title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .build()
        NotificationManagerCompat.from(context).notify("due.$studentId", 1, note)
        prefs.edit { putString(studentId, news.key) }
    }

    companion object {
        private const val NAME = "fees-due"
        private const val CHANNEL = "fees"
    }
}

class DueWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as MyIttcApp
        if (!app.auth.signedIn) {
            app.due.stop()
            return Result.success()
        }
        if (isNight(LocalTime.now(ZoneId.of("Asia/Dhaka")).hour)) return Result.success()
        val students = app.offline.load()?.students.orEmpty()
        for (one in students) {
            val fees = try {
                app.auth.call { app.api.fees(it, one.id) }
            } catch (_: SignedOut) {
                app.due.stop()
                return Result.success()
            } catch (_: ApiException) {
                // The next time asks again.
                continue
            }
            val name = one.fullName.takeIf { students.size > 1 }
            dueNews(fees)?.let { app.due.show(one.id, name, it) }
            val exams = try {
                app.auth.call { app.api.exams(it, one.id) }
            } catch (_: SignedOut) {
                app.due.stop()
                return Result.success()
            } catch (_: ApiException) {
                continue
            }
            exams.forEach { exam -> examNews(exam, fees.today, fees.hideFees)?.let { app.due.show("${one.id}/${exam.id}", name, it) } }
        }
        return Result.success()
    }
}
