package bd.edu.ittc.my

import android.app.Application
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.learn.LearnClient
import bd.edu.ittc.my.learn.LearnFiles
import bd.edu.ittc.my.learn.NewsWatch
import bd.edu.ittc.my.session.KeystoreSessionStore
import bd.edu.ittc.my.session.KeystoreSnapshotStore

/** One API client and one session for the whole app. */
class MyIttcApp : Application() {
    val api by lazy { ApiClient(BuildConfig.API_URL) }
    val auth by lazy { Auth(api, KeystoreSessionStore(this)) }
    val offline by lazy { KeystoreSnapshotStore(this) }
    val learn by lazy { LearnClient(BuildConfig.SITE_URL) }
    val learnFiles by lazy { LearnFiles(this) { news } }
    val news by lazy { NewsWatch(this) }
    val brand by lazy { BrandStore(java.io.File(filesDir, "brand")) }
}
