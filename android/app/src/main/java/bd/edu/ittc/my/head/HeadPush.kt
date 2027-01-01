package bd.edu.ittc.my.head

import android.content.Context
import androidx.core.content.edit
import bd.edu.ittc.my.BuildConfig
import bd.edu.ittc.my.MyIttcApp
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.session.SignedOut
import bd.edu.ittc.my.util.say
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Being woken when there is news, through Firebase: of staff attendance ([start]) and of the LMS ([learn]). It runs
 * only while one of them is open on this phone. A message names nobody; the app then asks the server itself. A build
 * without google-services.json goes without, and asks from time to time.
 */
class HeadPush(private val context: Context) {
    private val prefs = context.getSharedPreferences("head-push", Context.MODE_PRIVATE)

    /** Firebase's address of the app on this phone, once the server has it. */
    val token: String? get() = prefs.getString(TOKEN, null)

    /** The same for the LMS: the website is told it with each question for news. */
    val learnToken: String? get() = prefs.getString(LEARN_TOKEN, null)

    /** The process begins: a message may be what began it. */
    fun wake() {
        if (prefs.contains(ON) || prefs.contains(LEARN)) open()
    }

    fun start() = begin(ON)

    /** The LMS is open to who uses this phone, or not any more. */
    fun learn(open: Boolean) = if (open) begin(LEARN) else end(LEARN, LEARN_TOKEN)

    private fun begin(which: String) {
        if (!open()) return
        prefs.edit { putBoolean(which, true) }
        FirebaseMessaging.getInstance().run {
            isAutoInitEnabled = true
            getToken().addOnSuccessListener(::save)
        }
    }

    /** Signed out: the address is given up, so messages to it stop. */
    fun stop() = end(ON, TOKEN)

    private fun end(which: String, token: String) {
        if (!prefs.contains(which)) return
        prefs.edit { remove(which).remove(token) }
        if (!open()) return
        FirebaseMessaging.getInstance().run {
            isAutoInitEnabled = false
            // The other goes on, with an address of its own.
            deleteToken().addOnCompleteListener { listOf(ON, LEARN).filter(prefs::contains).forEach(::begin) }
        }
    }

    fun save(token: String) {
        val app = context.applicationContext as MyIttcApp
        if (prefs.contains(LEARN) && learnToken != token) {
            prefs.edit { putString(LEARN_TOKEN, token) }
            app.background.launch { app.news.ask(app) }
        }
        app.background.launch {
            if (!app.headAuth.signedIn) return@launch
            try {
                app.headAuth.call { app.api.headSend(it, if (app.entry.entry.mine) "my-phone" else "save-phone", body("token" to token)) }
                prefs.edit { putString(TOKEN, token) }
            } catch (_: SignedOut) {
                // Nobody to tell.
            } catch (_: ApiException) {
                // The next opening saves it.
            }
        }
    }

    private fun open(): Boolean {
        if (BuildConfig.FIREBASE_APP.isEmpty()) return false
        if (FirebaseApp.getApps(context).isEmpty()) {
            FirebaseApp.initializeApp(
                context,
                FirebaseOptions.Builder().setApplicationId(BuildConfig.FIREBASE_APP).setApiKey(BuildConfig.FIREBASE_KEY)
                    .setProjectId(BuildConfig.FIREBASE_PROJECT).setGcmSenderId(BuildConfig.FIREBASE_SENDER).build(),
            )
        }
        return true
    }

    private companion object {
        const val ON = "on"
        const val TOKEN = "token"
        const val LEARN = "learn"
        const val LEARN_TOKEN = "learn-token"
    }
}

class HeadPushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = (application as MyIttcApp).headPush.save(token)

    /** The phone gives this about 20 seconds. */
    override fun onMessageReceived(message: RemoteMessage) {
        val app = application as MyIttcApp
        if (message.data["about"] == "learn") return runBlocking { withTimeoutOrNull(15_000) { app.news.ask(app) } ?: Unit }
        if (!app.headAuth.signedIn) return
        when (message.data["about"]) {
            // "mine" is for who went out themselves; whoever is signed in asks for their own.
            "attendance", "mine" -> runBlocking { withTimeoutOrNull(15_000) { app.headWatch.ask(app) } }
            "test" -> app.headWatch.show("test", say("News at once works"), say("Staff attendance"))
        }
    }
}
