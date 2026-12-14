package com.devbench.budget

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import com.devbench.budget.ui.AppRoot

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = AppModel(application) as T
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleReturn(intent)
        setContent {
            MaterialTheme {
                Surface { AppRoot(model) }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleReturn(intent)
    }

    /** Return from the PayBill checkout page (successUrl / cancelUrl deep link). */
    private fun handleReturn(intent: Intent?) {
        if (intent?.data?.scheme == "familybudget" && model.current != null) {
            model.screen = "billing"
            model.refreshBilling(refresh = true)
        }
    }

    override fun onResume() {
        super.onResume()
        model.onResume()
    }
}
