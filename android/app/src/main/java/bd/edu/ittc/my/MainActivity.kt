package bd.edu.ittc.my

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.net.toUri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import bd.edu.ittc.my.ui.App

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                val app = application as MyIttcApp
                return AppViewModel(app.api, app.auth, BuildConfig.VERSION_CODE) as T
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Opened by the link itself (the app was not running): start() loads the fees anyway.
        setContent {
            val screen by vm.screen.collectAsStateWithLifecycle()
            App(vm, screen, onUpdate = ::openStore)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // myittc://payment?tran=... from the pay page: the payment's result shows on the fees.
        // singleTask: the link comes back to this activity, under the browser tab, not a new copy.
        if (intent.data?.scheme == "myittc" && intent.data?.host == "payment") vm.onPaymentReturn()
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
