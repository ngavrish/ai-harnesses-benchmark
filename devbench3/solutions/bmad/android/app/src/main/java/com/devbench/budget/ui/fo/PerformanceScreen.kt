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

private val MONTH_RE = Regex("^\\d{4}-\\d{2}$")

@Composable
fun PerformanceScreen(state: AppState) {
    var account by remember { mutableStateOf<String?>(null) }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<JSONObject?>(null) }

    Title("Performance")
    Dropdown("perf-account", "Account", state.view.accounts.map { it.id() to it.optString("name") }, account, { account = it })
    Field("perf-from", "From (YYYY-MM)", from, { from = it })
    Field("perf-to", "To (YYYY-MM)", to, { to = it })
    Btn("perf-show", "Show") {
        val acc = account
        if (acc == null) {
            state.showError("VALIDATION: account is required")
            return@Btn
        }
        val f = from.trim()
        val t = to.trim()
        if (!MONTH_RE.matches(f) || !MONTH_RE.matches(t)) {
            state.showError("VALIDATION: months must be YYYY-MM")
            return@Btn
        }
        state.request({ a -> a.getObj("${state.h}/accounts/$acc/performance?from=${Api.enc(f)}&to=${Api.enc(t)}") }) { result = it }
    }
    val r = result
    if (r != null) {
        Section("Months")
        for (m in r.optJSONArray("months").objs()) {
            TagRow("perf-row") {
                HRow {
                    TagText("perf-month", m.optString("month"))
                    TagText("perf-return", m.raw("return"))
                }
            }
        }
        HRow {
            Text("TWR")
            TagText("perf-twr", r.raw("twr"))
        }
        HRow {
            Text("IRR")
            TagText("perf-irr", r.raw("irr"))
        }
    }
}
