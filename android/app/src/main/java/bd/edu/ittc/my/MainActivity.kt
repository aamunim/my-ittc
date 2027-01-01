package bd.edu.ittc.my

import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.getValue
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import bd.edu.ittc.my.ui.App
import bd.edu.ittc.my.head.HeadWatch
import bd.edu.ittc.my.learn.NewsWatch
import bd.edu.ittc.my.session.Part
import bd.edu.ittc.my.learn.isDrawn
import bd.edu.ittc.my.learn.learnPage
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                val app = application as MyIttcApp
                return AppViewModel(app.api, app.auth, BuildConfig.VERSION_CODE, app.brand, app.offline, learn = app.learn, learnStore = app.learnFiles, staffLearn = app.staffLearn, officeLearn = app.officeLearn, officeStore = app.officeCookies, entries = app.entry,
                    headAuth = app.headAuth, canLock = { getSystemService(KeyguardManager::class.java).isDeviceSecure }, onHeadRules = app.headWatch::learn, headPhone = { app.headPush.token }) as T
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Opened by the pay page's link while the app was not running: check that payment once
        // signed in.
        // From the phone's list of recent apps the same intent comes again: it was answered already.
        if (savedInstanceState == null && (intent?.flags ?: 0) and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) {
            paymentLink(intent)?.let(vm::onPaymentReturn)
            newsPage(intent)?.let(vm::openNews)
            if (intent?.action?.startsWith(HeadWatch.OPENS) == true) vm.go(Part.Attendance)
        }
        setContent {
            val screen by vm.screen.collectAsStateWithLifecycle()
            App(vm, screen, onUpdate = ::openStore)
        }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { vm.links.collect(::openInTab) }
        }
        val app = application as MyIttcApp
        lifecycleScope.launch {
            vm.screen.map { it is Screen.Home }.distinctUntilChanged().collect { home -> if (home) app.due.start() else if (!app.auth.signedIn) app.due.stop() }
        }
        lifecycleScope.launch {
            vm.screen.map { it == Screen.Head || (it == Screen.Office || it == Screen.Teacher) && app.headAuth.signedIn }.distinctUntilChanged().collect { head ->
                if (head) {
                    app.headWatch.start()
                    app.headPush.start()
                } else if (!app.headAuth.signedIn) {
                    app.headWatch.stop()
                    app.headPush.stop()
                }
            }
        }
        val usage = app.usage
        vm.countWith(usage)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.RESUMED) {
                launch { vm.seen.collect { (page, who) -> usage.see(page, who) } }
                while (true) {
                    delay(TELL_EVERY)
                    usage.tell()
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // myittc://payment?tran=... from the pay page. singleTask: the link comes back to this
        // activity (closing the payment tab over it), not to a new copy.
        paymentLink(intent)?.let(vm::onPaymentReturn)
        newsPage(intent)?.let(vm::openNews)
        if (intent?.action?.startsWith(HeadWatch.OPENS) == true) vm.go(Part.Attendance)
    }

    override fun onPause() {
        super.onPause()
        vm.onPaused()
        val app = application as MyIttcApp
        app.usage.see(null)
        // Beyond this screen: it may be closing.
        app.background.launch { app.usage.tell() }
    }

    override fun onResume() {
        super.onResume()
        vm.onResumed()
    }

    /** The LMS page of a pressed notification. Any app can start this one: only a page of the LMS counts. */
    private fun newsPage(intent: Intent?): String? =
        intent?.getStringExtra(NewsWatch.PAGE)?.takeIf { it.startsWith("teachers/") && isDrawn(it) || learnPage("${BuildConfig.SITE_URL}/$it", BuildConfig.SITE_URL) == it }

    /** The tran id of myittc://payment?tran=..., "" when it has none, or null for any other intent. */
    private fun paymentLink(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme != "myittc" || data.host != "payment") return null
        return data.getQueryParameter("tran")?.takeIf { Regex("^[A-Za-z0-9_-]{1,64}$").matches(it) } ?: ""
    }

    /** The payment page and receipts' check pages: a Custom Tab (the browser), never a WebView. */
    private fun openInTab(url: String) {
        val tab = CustomTabsIntent.Builder()
            .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(0xFF0F75BD.toInt()).build())
            .setShowTitle(true)
            .build()
        try {
            tab.launchUrl(this, url.toUri())
        } catch (_: ActivityNotFoundException) {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) }
        }
    }

    private companion object {
        const val TELL_EVERY = 60_000L
    }

    private fun openStore() {
        val market = Intent(Intent.ACTION_VIEW, "market://details?id=$packageName".toUri())
        try {
            startActivity(market)
        } catch (_: ActivityNotFoundException) {
            startActivity(Intent(Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=$packageName".toUri()))
        }
    }
}
