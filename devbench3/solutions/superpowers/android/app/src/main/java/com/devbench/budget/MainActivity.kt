package com.devbench.budget

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.devbench.budget.ui.App

class MainActivity : ComponentActivity() {
    private lateinit var state: AppState

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        state = AppState(applicationContext)
        state.openUrl = { url ->
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (e: ActivityNotFoundException) {
                state.formError = "Cannot open payment page: $url"
            }
        }
        if (isBillingLink(intent)) state.onResumed(true)
        setContent { App(state) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (isBillingLink(intent)) state.onResumed(true)
    }

    override fun onResume() {
        super.onResume()
        state.onResumed(false)
    }

    override fun onDestroy() {
        state.close()
        super.onDestroy()
    }

    private fun isBillingLink(i: Intent?): Boolean = i?.data?.scheme == "familybudget"
}
