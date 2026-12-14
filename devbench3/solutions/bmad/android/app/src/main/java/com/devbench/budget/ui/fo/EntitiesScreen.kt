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
import com.devbench.budget.core.Api
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONObject

private val ENTITY_TYPES = listOf("individual", "trust", "llc", "partnership", "foundation", "other")

@Composable
fun EntitiesScreen(state: AppState) {
    var entities by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var selected by remember { mutableStateOf<String?>(null) }
    var networth by remember { mutableStateOf<String?>(null) }

    var name by remember { mutableStateOf("") }
    var type by remember { mutableStateOf("llc") }
    var taxId by remember { mutableStateOf("") }

    var owner by remember { mutableStateOf<String?>(null) }
    var owned by remember { mutableStateOf<String?>(null) }
    var percent by remember { mutableStateOf("") }
    var from by remember { mutableStateOf("") }

    var structDate by remember { mutableStateOf("") }
    var structure by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }

    fun load(clear: Boolean) {
        state.request({ a -> a.getArr("${state.h}/entities").objs() }, clearError = clear) { entities = it }
    }

    fun loadNetworth(id: String) {
        networth = null
        state.request({ a -> a.getObj("${state.h}/entities/$id/networth") }) { r ->
            if (selected == id) networth = r.money("total")
        }
    }

    LaunchedEffect(Unit) { load(false) }

    Title("Entities")
    if (!state.isViewer) {
        Section("New entity")
        Field("entity-name", "Name", name, { name = it })
        EnumDropdown("entity-type", "Type", ENTITY_TYPES, type, { type = it })
        Field("entity-taxid", "Tax ID", taxId, { taxId = it })
        Btn("entity-add", "Add entity") {
            val n = name.trim()
            if (n.isEmpty()) {
                state.showError("VALIDATION: name is required")
                return@Btn
            }
            val body = JSONObject().put("name", n).put("type", type).put("taxId", jnull(taxId.trim().ifEmpty { null }))
            state.request({ a -> a.postObj("${state.h}/entities", body) }) {
                name = ""
                taxId = ""
                load(true)
            }
        }
    }

    Section("Entities")
    for (e in entities) {
        val id = e.id()
        TagRow("entity-row", Modifier.clickable {
            selected = id
            loadNetworth(id)
        }) {
            Text(e.optString("name") + "  (" + e.optString("type") + ")" + if (selected == id) "  [selected]" else "")
        }
    }
    val sel = entities.firstOrNull { it.id() == selected }
    if (sel != null) {
        Section("Selected: " + sel.optString("name"))
        TagText("entity-networth", networth ?: "—")
    }

    val entOptions = entities.map { it.id() to it.optString("name") }
    if (!state.isViewer) {
        Section("Ownership")
        Dropdown("own-owner", "Owner", entOptions, owner, { owner = it })
        Dropdown("own-owned", "Owned", entOptions, owned, { owned = it })
        Field("own-percent", "Percent", percent, { percent = it })
        Field("own-from", "From (YYYY-MM-DD)", from, { from = it })
        Btn("own-add", "Add ownership") {
            val o = owner
            val d = owned
            if (o == null || d == null) {
                state.showError("VALIDATION: owner and owned entity are required")
                return@Btn
            }
            val p = percent.trim()
            if (!Regex("^\\d{1,3}(\\.\\d{1,4})?$").matches(p)) {
                state.showError("VALIDATION: invalid percent")
                return@Btn
            }
            val f = from.trim().ifEmpty { today(state) }
            if (!isDate(f)) {
                state.showError("VALIDATION: invalid date")
                return@Btn
            }
            val body = JSONObject().put("ownerId", o).put("ownedId", d).put("percent", p).put("from", f).put("to", JSONObject.NULL)
            state.request({ a -> a.postObj("${state.h}/ownerships", body) }) {
                percent = ""
                from = ""
                load(true)
            }
        }
    }

    Section("Structure")
    Field("structure-date", "As of (YYYY-MM-DD)", structDate, { structDate = it })
    Btn("structure-show", "Show structure") {
        val d = structDate.trim().ifEmpty { today(state) }
        if (!isDate(d)) {
            state.showError("VALIDATION: invalid date")
            return@Btn
        }
        val selId = selected
        state.request({ a -> loadStructure(a, state, d, selId) }) { structure = it }
    }
    for ((n, p) in structure) {
        TagRow("structure-row") {
            Text(n)
            TagText("structure-percent", p)
        }
    }
}

private fun loadStructure(a: Api, state: AppState, date: String, selectedId: String?): List<Pair<String, String>> {
    val res = a.getObj("${state.h}/structure?asOf=${Api.enc(date)}")
    val ents = res.optJSONArray("entities").objs()
    if (ents.isEmpty()) return emptyList()
    val ownersOf = ents.associate { e -> e.id() to e.optJSONArray("owners").objs() }
    val rootId = selectedId?.takeIf { s -> ents.any { it.id() == s } }
        ?: ents.firstOrNull { ownersOf[it.id()].isNullOrEmpty() && it.optString("type") == "individual" }?.id()
        ?: ents.firstOrNull { ownersOf[it.id()].isNullOrEmpty() }?.id()
        ?: ents.first().id()
    val effective = HashMap<String, String>()
    val nw = quiet { a.getObj("${state.h}/entities/$rootId/networth?asOf=${Api.enc(date)}") }
    for (h in nw?.optJSONArray("holdings").objs()) {
        effective[h.optString("entityId")] = h.optString("effectivePercent")
    }
    return ents.map { e ->
        val id = e.id()
        val p = when {
            id == rootId -> "100"
            effective.containsKey(id) -> effective[id]!!
            else -> sumPercents(ownersOf[id].orEmpty().map { it.optString("percent") })
        }
        e.optString("name") to p
    }
}
