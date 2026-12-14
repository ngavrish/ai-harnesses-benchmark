package com.devbench.budget

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import com.devbench.budget.ui.App

class MainActivity : ComponentActivity() {
    private var state: AppState? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val s = AppState(this, this)
        state = s
        setContent {
            MaterialTheme {
                Surface {
                    App(s)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        state?.onResume()
    }

    override fun onDestroy() {
        state?.dispose()
        state = null
        super.onDestroy()
    }
}
