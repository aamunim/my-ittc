package bd.edu.ittc.my

import android.app.Application
import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.session.Auth
import bd.edu.ittc.my.session.KeystoreSessionStore

/** One API client and one session for the whole app. */
class MyIttcApp : Application() {
    val api by lazy { ApiClient(BuildConfig.API_URL) }
    val auth by lazy { Auth(api, KeystoreSessionStore(this)) }
}
