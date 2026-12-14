package com.devbench.budget.ui.fo

import androidx.compose.foundation.clickable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.devbench.budget.AppState
import com.devbench.budget.core.Money
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONObject

private val ASSET_KINDS = listOf("real_estate", "private_fund", "art", "vehicle", "other")
private val FLOW_TYPES = listOf("call", "distribution", "fee")

@Composable
fun AssetsScreen(state: AppState) {
    // asset JSON + value text
    var assets by remember { mutableStateOf<List<Pair<JSONObject, String>>>(emptyList()) }
    var selected by remember { mutableStateOf<String?>(null) }
    var metrics by remember { mutableStateOf<String?>(null) }

    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("real_estate") }
    var currency by remember { mutableStateOf(state.baseCurrency) }
    var acquired by remember { mutableStateOf("") }
    var cost by remember { mutableStateOf("") }
    var commitment by remember { mutableStateOf("") }

    var valDate by remember { mutableStateOf("") }
    var valValue by remember { mutableStateOf("") }
    var ffDate by remember { mutableStateOf("") }
    var ffType by remember { mutableStateOf("call") }
    var ffAmount by remember { mutableStateOf("") }

    fun load(clear: Boolean) {
        state.request({ a ->
            a.getArr("${state.h}/assets").objs().map { asset ->
                val v = quiet { a.getObj("${state.h}/assets/${asset.id()}/value") }
                asset to (v?.money("value") ?: "—")
            }
        }, clearError = clear) { assets = it }
    }

    fun loadMetrics(id: String, clear: Boolean) {
        state.request({ a -> a.getObj("${state.h}/assets/$id/fund") }, clearError = clear) { f ->
            if (selected == id) metrics = "DPI ${f.raw("dpi")} TVPI ${f.raw("tvpi")} IRR ${f.raw("irr")}"
        }
    }

    LaunchedEffect(Unit) { load(false) }

    Title("Assets")
    if (!state.isViewer) {
        Section("New asset")
        Field("asset-name", "Name", name, { name = it })
        EnumDropdown("asset-kind", "Kind", ASSET_KINDS, kind, { kind = it })
        Field("asset-currency", "Currency", currency, { currency = it })
        Field("asset-acquired", "Acquired (YYYY-MM-DD)", acquired, { acquired = it })
        Field("asset-cost", "Acquisition cost", cost, { cost = it })
        Field("asset-commitment", "Commitment (private fund)", commitment, { commitment = it })
        Btn("asset-add", "Add asset") {
            val n = name.trim()
            if (n.isEmpty()) {
                state.showError("VALIDATION: name is required")
                return@Btn
            }
            val c = Money.parse(cost)
            if (c == null) {
                state.showError("VALIDATION: invalid acquisition cost")
                return@Btn
            }
            var commit: Long? = null
            if (kind == "private_fund") {
                commit = Money.parse(commitment)
                if (commit == null) {
                    state.showError("VALIDATION: invalid commitment")
                    return@Btn
                }
            }
            val body = JSONObject()
                .put("name", n)
                .put("kind", kind)
                .put("entityId", JSONObject.NULL)
                .put("currency", currency.trim().uppercase())
                .put("acquiredDate", acquired.trim())
                .put("acquisitionCost", c)
                .put("commitment", jnull(commit))
            state.request({ a -> a.postObj("${state.h}/assets", body) }) {
                name = ""
                acquired = ""
                cost = ""
                commitment = ""
                load(true)
            }
        }
    }

    Section("Assets")
    for ((asset, value) in assets) {
        val id = asset.id()
        TagRow("asset-row", Modifier.clickable {
            selected = id
            metrics = null
            if (asset.optString("kind") == "private_fund") loadMetrics(id, true)
        }) {
            Text(asset.optString("name") + "  " + asset.optString("kind") + " " + asset.optString("currency") + if (selected == id) "  [selected]" else "")
            TagText("asset-value", value)
        }
    }

    val sel = assets.firstOrNull { it.first.id() == selected }?.first
    if (sel != null) {
        val id = sel.id()
        Section("Selected: " + sel.optString("name"))
        if (!state.isViewer) {
            Field("valuation-date", "Valuation date", valDate, { valDate = it })
            Field("valuation-value", "Valuation value", valValue, { valValue = it })
            Btn("valuation-add", "Add valuation") {
                val v = Money.parse(valValue)
                if (v == null) {
                    state.showError("VALIDATION: invalid value")
                    return@Btn
                }
                val body = JSONObject().put("assetId", id).put("date", valDate.trim()).put("value", v).put("source", "")
                state.request({ a -> a.postObj("${state.h}/valuations", body) }) {
                    valDate = ""
                    valValue = ""
                    load(true)
                    if (sel.optString("kind") == "private_fund") loadMetrics(id, true)
                }
            }
        }
        if (sel.optString("kind") == "private_fund") {
            if (!state.isViewer) {
                Field("fundflow-date", "Flow date", ffDate, { ffDate = it })
                EnumDropdown("fundflow-type", "Flow type", FLOW_TYPES, ffType, { ffType = it })
                Field("fundflow-amount", "Flow amount", ffAmount, { ffAmount = it })
                Btn("fundflow-add", "Add flow") {
                    val v = Money.parse(ffAmount)
                    if (v == null) {
                        state.showError("VALIDATION: invalid amount")
                        return@Btn
                    }
                    val body = JSONObject().put("assetId", id).put("date", ffDate.trim()).put("type", ffType).put("amount", v)
                    state.request({ a -> a.postObj("${state.h}/fundflows", body) }) {
                        ffDate = ""
                        ffAmount = ""
                        load(true)
                        loadMetrics(id, true)
                    }
                }
            }
            TagText("fund-metrics", metrics ?: "DPI — TVPI — IRR —")
        }
    }
}
