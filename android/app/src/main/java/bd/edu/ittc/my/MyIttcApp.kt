package bd.edu.ittc.my

import android.app.Application
import android.os.SystemClock
import androidx.core.content.edit
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.session.Auth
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

/** One API client and one session for the whole app. */
class MyIttcApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val look = getSharedPreferences("look", MODE_PRIVATE)
        Tongue.begin(look.getBoolean("bangla", false))
        Tongue.keep = { look.edit { putBoolean("bangla", it) } }
    }

    /** For what goes on when the screen is left. */
    val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    val api by lazy { ApiClient(BuildConfig.API_URL) }
    val auth by lazy { Auth(api, KeystoreSessionStore(this)) }
    val entry by lazy { KeystoreEntryStore(this) }
    val offline by lazy { KeystoreSnapshotStore(this) }
    val learn by lazy { LearnClient(BuildConfig.SITE_URL, "MyIttcApp/${BuildConfig.VERSION_NAME}") }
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
    val brand by lazy { BrandStore(java.io.File(filesDir, "brand")) }
}
