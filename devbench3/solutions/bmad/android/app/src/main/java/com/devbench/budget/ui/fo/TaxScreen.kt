package com.devbench.budget.ui.fo

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.devbench.budget.AppState
import com.devbench.budget.core.Money
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.CheckRow
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONArray
import org.json.JSONObject

private val DEFAULT_YEAR = mapOf("ndfl" to "2026", "ir" to "2025", "ifi" to "2026")

@Composable
fun TaxScreen(state: AppState) {
    var tab by remember { mutableStateOf("ndfl") }
    var year by remember { mutableStateOf("2026") }
    var result by remember { mutableStateOf<String?>(null) }
    var basis by remember { mutableStateOf<List<String>>(emptyList()) }

    var ndflMain by remember { mutableStateOf("") }
    var ndflInv by remember { mutableStateOf("") }
    var resident by remember { mutableStateOf(true) }

    var irIncome by remember { mutableStateOf("") }
    var irSituation by remember { mutableStateOf("single") }
    var irParts by remember { mutableStateOf("") }

    var ifiValue by remember { mutableStateOf("") }
    var ifiMain by remember { mutableStateOf(false) }
    var ifiAssets by remember { mutableStateOf<List<Pair<Long, Boolean>>>(emptyList()) }
    var ifiDebts by remember { mutableStateOf("") }

    fun switch(t: String) {
        tab = t
        year = DEFAULT_YEAR[t] ?: "2026"
        result = null
        basis = emptyList()
    }

    Title("Tax")
    HRow {
        SmallBtn("tax-tab-ndfl", (if (tab == "ndfl") "* " else "") + "НДФЛ") { switch("ndfl") }
        SmallBtn("tax-tab-ir", (if (tab == "ir") "* " else "") + "IR") { switch("ir") }
        SmallBtn("tax-tab-ifi", (if (tab == "ifi") "* " else "") + "IFI") { switch("ifi") }
    }
    Field("tax-year", "Year", year, { year = it })

    when (tab) {
        "ndfl" -> {
            Section("НДФЛ (RU)")
            Field("tax-ndfl-main", "Main base, ₽", ndflMain, { ndflMain = it })
            Field("tax-ndfl-investment", "Investment base, ₽", ndflInv, { ndflInv = it })
            CheckRow("tax-ndfl-resident", "Resident", resident, { resident = it })
        }
        "ir" -> {
            Section("Impôt sur le revenu (FR)")
            Field("tax-ir-income", "Income, €", irIncome, { irIncome = it })
            EnumDropdown("tax-ir-situation", "Situation", listOf("single", "couple"), irSituation, { irSituation = it })
            Field("tax-ir-parts", "Parts", irParts, { irParts = it })
        }
        else -> {
            Section("IFI (FR)")
            for ((v, m) in ifiAssets) Text("asset $v" + if (m) " (main residence)" else "")
            Field("tax-ifi-asset-value", "Asset value, €", ifiValue, { ifiValue = it })
            CheckRow("tax-ifi-asset-main", "Main residence", ifiMain, { ifiMain = it })
            SmallBtn("tax-ifi-asset-add", "Add asset") {
                val v = intOf(ifiValue)
                if (v == null || v < 0) {
                    state.showError("VALIDATION: invalid asset value")
                    return@SmallBtn
                }
                ifiAssets = ifiAssets + (v to ifiMain)
                ifiValue = ""
                ifiMain = false
            }
            Field("tax-ifi-debts", "Debts, €", ifiDebts, { ifiDebts = it })
        }
    }

    Btn("tax-calc", "Calculate") {
        val y = year.trim().toIntOrNull()
        if (y == null) {
            state.showError("VALIDATION: invalid year")
            return@Btn
        }
        val path: String
        val body = JSONObject().put("year", y)
        when (tab) {
            "ndfl" -> {
                val m = if (ndflMain.isBlank()) 0L else Money.parse(ndflMain)
                val i = if (ndflInv.isBlank()) 0L else Money.parse(ndflInv)
                if (m == null || i == null) {
                    state.showError("VALIDATION: invalid amount")
                    return@Btn
                }
                body.put("resident", resident).put("main", m).put("investment", i)
                path = "ru/ndfl"
            }
            "ir" -> {
                val inc = intOf(irIncome)
                if (inc == null || inc < 0) {
                    state.showError("VALIDATION: invalid income")
                    return@Btn
                }
                val parts = irParts.trim().ifEmpty { if (irSituation == "couple") "2" else "1" }
                body.put("income", inc).put("situation", irSituation).put("parts", parts)
                path = "fr/ir"
            }
            else -> {
                val debts = intOf(ifiDebts, 0)
                if (debts == null || debts < 0) {
                    state.showError("VALIDATION: invalid debts")
                    return@Btn
                }
                val arr = JSONArray()
                for ((v, m) in ifiAssets) arr.put(JSONObject().put("value", v).put("mainResidence", m))
                body.put("assets", arr).put("debts", debts)
                path = "fr/ifi"
            }
        }
        val t = tab
        result = null
        basis = emptyList()
        state.request({ a -> a.postObj("${state.h}/tax/$path", body) }) { r ->
            if (t != tab) return@request
            result = when (t) {
                "ndfl" -> r.money("total")
                "ir" -> r.raw("net")
                else -> r.raw("tax")
            }
            basis = r.optJSONArray("basis").strs()
        }
    }
    result?.let { TagText("tax-result", it) }
    for (line in basis) TagText("tax-basis", line)
}
