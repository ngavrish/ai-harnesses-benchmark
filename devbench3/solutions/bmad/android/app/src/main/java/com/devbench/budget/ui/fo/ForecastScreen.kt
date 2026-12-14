package com.devbench.budget.ui.fo

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.devbench.budget.AppState
import com.devbench.budget.core.Api
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONObject

@Composable
fun ForecastScreen(state: AppState) {
    var account by remember { mutableStateOf<String?>(null) }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<JSONObject?>(null) }

    Title("Forecast")
    Dropdown("fc-account", "Account", state.view.accounts.map { it.id() to it.optString("name") }, account, { account = it })
    Field("fc-from", "From (YYYY-MM-DD)", from, { from = it })
    Field("fc-to", "To (YYYY-MM-DD)", to, { to = it })
    Btn("fc-show", "Show forecast") {
        val acc = account
        if (acc == null) {
            state.showError("VALIDATION: account is required")
            return@Btn
        }
        val f = from.trim()
        val t = to.trim()
        if (!isDate(f) || !isDate(t)) {
            state.showError("VALIDATION: dates must be YYYY-MM-DD")
            return@Btn
        }
        state.request({ a -> a.getObj("${state.h}/accounts/$acc/forecast?from=${Api.enc(f)}&to=${Api.enc(t)}") }) { result = it }
    }
    val r = result
    if (r != null) {
        HRow {
            Text("Opening")
            TagText("fc-opening", r.money("opening"))
        }
        HRow {
            Text("Closing")
            TagText("fc-closing", r.money("closing"))
        }
        HRow {
            Text("Min")
            TagText("fc-min", r.optJSONObject("min")?.money("balance") ?: "—")
            Text(r.optJSONObject("min")?.optString("date") ?: "")
        }
        HRow {
            Text("First negative")
            TagText("fc-first-negative", r.s("firstNegative") ?: "—")
        }
        Section("Points")
        for (p in r.optJSONArray("points").objs()) {
            TagRow("fc-point") {
                HRow {
                    Text(p.optString("date"))
                    TagText("fc-balance", p.money("balance"))
                }
            }
        }
    }
}
