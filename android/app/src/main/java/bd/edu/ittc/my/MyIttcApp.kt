package bd.edu.ittc.my

import android.app.Application
import android.os.Build
import android.os.SystemClock
import androidx.core.content.edit
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.head.HeadPush
import bd.edu.ittc.my.head.HeadWatch
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.LearnFiles
import bd.edu.ittc.my.learn.NewsWatch
import bd.edu.ittc.my.learn.PhoneCookies
import bd.edu.ittc.my.learn.SealedCookies
import bd.edu.ittc.my.session.KeystoreEntryStore
import bd.edu.ittc.my.session.KeystoreSessionStore
import bd.edu.ittc.my.session.KeystoreSnapshotStore
import bd.edu.ittc.my.util.Tongue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** "0.4.0 (1571)": the number in brackets is what the panel asks for as the oldest version that works. */
val versionLabel = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"

/** One API client and one session for the whole app. */
class MyIttcApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Brand.ours = runCatching { resources.openRawResource(R.raw.college_logo).use { it.readBytes() } }.getOrNull()
        val look = getSharedPreferences("look", MODE_PRIVATE)
        Tongue.begin(look.getBoolean("bangla", false))
        Tongue.keep = { look.edit { putBoolean("bangla", it) } }
        crash.watch()
        headPush.wake()
        background.launch { crash.tell(learn::crashed) }
    }

    /** For what goes on when the screen is left. */
    val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    val api by lazy { ApiClient(BuildConfig.API_URL) }
    val auth by lazy { Auth(api, KeystoreSessionStore(this)) }
    /** The principal's sign-in, apart from a student's. */
    val headAuth by lazy { Auth(api, KeystoreSessionStore(this, "head")) }
    val headWatch by lazy { HeadWatch(this) }
    val headPush by lazy { HeadPush(this) }
    val entry by lazy { KeystoreEntryStore(this) }
    val offline by lazy { KeystoreSnapshotStore(this) }
    val learn by lazy { LearnClient(BuildConfig.SITE_URL, "MyIttcApp/${BuildConfig.VERSION_NAME}", phone = { headPush.learnToken }) }
    val staffLearn by lazy {
        val phone = PhoneCookies()
        LearnClient(BuildConfig.SITE_URL, "MyIttcApp/${BuildConfig.VERSION_NAME}", jar = { phone }, clean = phone::clear)
    }
    val officeCookies by lazy { SealedCookies(this) }

    /** The panel's work, with the staff's own sign-in. */
    val officeLearn by lazy { LearnClient(BuildConfig.SITE_URL, "MyIttcApp/${BuildConfig.VERSION_NAME}", jar = { officeCookies }, clean = { officeCookies.clear() }) }
    val usage by lazy {
        Usage(java.io.File(filesDir, "usage.json"), resources.configuration.smallestScreenWidthDp >= 600, System::currentTimeMillis, SystemClock::elapsedRealtime, learn::count)
    }
    val learnFiles by lazy { LearnFiles(this) { news } }
    val news by lazy { NewsWatch(this) }
    val due by lazy { DueWatch(this) }
    val crash by lazy { CrashNote(java.io.File(filesDir, "crash.json"), versionLabel, Build.VERSION.RELEASE, "${Build.MANUFACTURER} ${Build.MODEL}") }
    val brand by lazy { BrandStore(java.io.File(filesDir, "brand")) }
}
