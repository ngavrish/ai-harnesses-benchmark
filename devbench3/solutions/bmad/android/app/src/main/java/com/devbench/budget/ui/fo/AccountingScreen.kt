package com.devbench.budget.ui.fo

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.devbench.budget.AppState
import com.devbench.budget.core.Api
import com.devbench.budget.core.Money
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

private class JeLine {
    var account by mutableStateOf("")
    var debit by mutableStateOf("")
    var credit by mutableStateOf("")
}

private val TB_COLS = listOf("openingDebit", "openingCredit", "debit", "credit", "closingDebit", "closingCredit")

@Composable
fun AccountingScreen(state: AppState) {
    var entities by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var entity by remember { mutableStateOf<String?>(null) }
    var framework by remember { mutableStateOf("ru") }
    var currency by remember { mutableStateOf("") }
    var entries by remember { mutableStateOf<List<JSONObject>>(emptyList()) }

    var jeDate by remember { mutableStateOf("") }
    var jeJournal by remember { mutableStateOf("OD") }
    var jeLabel by remember { mutableStateOf("") }
    var jePiece by remember { mutableStateOf("") }
    val lines = remember { mutableStateListOf(JeLine(), JeLine()) }

    var tbFrom by remember { mutableStateOf("") }
    var tbTo by remember { mutableStateOf("") }
    var tb by remember { mutableStateOf<JSONObject?>(null) }
    var isYear by remember { mutableStateOf("") }
    var isResult by remember { mutableStateOf<String?>(null) }
    var closeYear by remember { mutableStateOf("") }
    var vatNet by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }

    var consParent by remember { mutableStateOf<String?>(null) }
    var consYear by remember { mutableStateOf("") }
    var cons by remember { mutableStateOf<JSONObject?>(null) }

    fun loadEntries(id: String, clear: Boolean) {
        state.request({ a -> a.getArr("${state.h}/entities/$id/entries").objs() }, clearError = clear) {
            if (entity == id) entries = it
        }
    }

    fun selectEntity(id: String) {
        entity = id
        entries = emptyList()
        tb = null
        isResult = null
        vatNet = null
        info = null
        state.request({ a -> quiet { a.getObj("${state.h}/entities/$id/books") } }, clearError = false) { b ->
            if (b != null && entity == id) {
                b.s("framework")?.let { framework = it }
                b.s("currency")?.let { currency = it }
            }
        }
        state.request({ a -> quiet { a.getArr("${state.h}/entities/$id/entries").objs() } ?: emptyList() }, clearError = false) {
            if (entity == id) entries = it
        }
    }

    LaunchedEffect(Unit) {
        state.request({ a -> a.getArr("${state.h}/entities").objs() }, clearError = false) { list ->
            entities = list.sortedBy { if (it.optString("type") == "individual") 1 else 0 }
        }
    }

    fun requireEntity(): String? {
        val e = entity
        if (e == null) state.showError("VALIDATION: select an entity")
        return e
    }

    val entOptions = entities.map { it.id() to it.optString("name") }

    Title("Accounting")
    Dropdown("acc-entity", "Entity", entOptions, entity, { selectEntity(it) })

    Section("Books")
    EnumDropdown("acc-framework", "Framework", listOf("ru", "fr"), framework, { framework = it }, enabled = !state.isViewer)
    Field("acc-currency", "Currency", currency, { currency = it }, enabled = !state.isViewer)
    if (!state.isViewer) {
        Btn("acc-books-save", "Save books") {
            val e = requireEntity() ?: return@Btn
            val body = JSONObject().put("framework", framework).put("currency", currency.trim().uppercase())
            state.request({ a -> a.put("${state.h}/entities/$e/books", body) as? JSONObject }) { b ->
                b?.s("framework")?.let { framework = it }
                b?.s("currency")?.let { currency = it }
            }
        }
    }

    if (!state.isViewer) {
        Section("Journal entry")
        Field("je-date", "Date (YYYY-MM-DD)", jeDate, { jeDate = it })
        EnumDropdown("je-journal", "Journal", listOf("AC", "VE", "BQ", "OD"), jeJournal, { jeJournal = it })
        Field("je-label", "Label", jeLabel, { jeLabel = it })
        Field("je-piece", "Piece ref", jePiece, { jePiece = it })
        for (l in lines) {
            Field("je-line-account", "Account", l.account, { l.account = it })
            Field("je-line-debit", "Debit", l.debit, { l.debit = it })
            Field("je-line-credit", "Credit", l.credit, { l.credit = it })
        }
        HRow {
            SmallBtn("je-line-add", "Add line") { lines.add(JeLine()) }
            Btn("je-post", "Post entry") {
                val e = requireEntity() ?: return@Btn
                val arr = JSONArray()
                for (l in lines) {
                    if (l.account.isBlank() && l.debit.isBlank() && l.credit.isBlank()) continue
                    val d = if (l.debit.isBlank()) 0L else Money.parse(l.debit)
                    val c = if (l.credit.isBlank()) 0L else Money.parse(l.credit)
                    if (d == null || c == null) {
                        state.showError("VALIDATION: invalid amount")
                        return@Btn
                    }
                    arr.put(JSONObject().put("account", l.account.trim()).put("debit", d).put("credit", c))
                }
                val body = JSONObject()
                    .put("date", jeDate.trim())
                    .put("journal", jeJournal)
                    .put("label", jeLabel.trim())
                    .put("pieceRef", jePiece.trim())
                    .put("lines", arr)
                state.request({ a -> a.postObj("${state.h}/entities/$e/entries", body) }) {
                    jeDate = ""
                    jeLabel = ""
                    jePiece = ""
                    lines.clear()
                    lines.add(JeLine())
                    lines.add(JeLine())
                    loadEntries(e, true)
                }
            }
        }
    }

    Section("Entries")
    for (en in entries) {
        TagRow("je-row") {
            Text(en.optString("number") + "  " + en.optString("date") + "  " + en.optString("journal") + "  " + en.optString("label"))
            if (!state.isViewer) {
                SmallBtn("je-reverse", "Reverse") {
                    val e = entity ?: return@SmallBtn
                    state.request({ a -> a.postObj("${state.h}/entities/$e/entries/${en.id()}/reverse", JSONObject().put("date", today(state))) }) {
                        loadEntries(e, true)
                    }
                }
            }
        }
    }

    Section("Trial balance")
    Field("tb-from", "From (YYYY-MM-DD)", tbFrom, { tbFrom = it })
    Field("tb-to", "To (YYYY-MM-DD)", tbTo, { tbTo = it })
    HRow {
        Btn("tb-show", "Show trial balance") {
            val e = requireEntity() ?: return@Btn
            val q = "from=${Api.enc(tbFrom.trim())}&to=${Api.enc(tbTo.trim())}"
            state.request({ a -> a.getObj("${state.h}/entities/$e/trial-balance?$q") }) { tb = it }
        }
        Btn("vat-show", "VAT") {
            val e = requireEntity() ?: return@Btn
            val q = "from=${Api.enc(tbFrom.trim())}&to=${Api.enc(tbTo.trim())}"
            state.request({ a -> a.getObj("${state.h}/entities/$e/vat?$q") }) { vatNet = it.money("net") }
        }
    }
    tb?.let { t ->
        for (r in t.optJSONArray("rows").objs()) {
            TagText("tb-row", r.optString("code") + " " + r.optString("name") + " " + TB_COLS.joinToString(" ") { r.money(it) })
        }
        val tot = t.optJSONObject("totals") ?: JSONObject()
        TagText("tb-totals", TB_COLS.joinToString(" ") { tot.money(it) })
    }
    vatNet?.let {
        HRow {
            Text("VAT net")
            TagText("vat-net", it)
        }
    }

    Section("Income statement")
    Field("is-year", "Year", isYear, { isYear = it })
    Btn("is-show", "Show result") {
        val e = requireEntity() ?: return@Btn
        val y = isYear.trim().toIntOrNull()
        if (y == null) {
            state.showError("VALIDATION: invalid year")
            return@Btn
        }
        state.request({ a -> a.getObj("${state.h}/entities/$e/income-statement?year=$y") }) { r ->
            isResult = "revenue ${r.money("revenue")} expenses ${r.money("expenses")} result ${r.money("result")}"
        }
    }
    isResult?.let { TagText("is-result", it) }

    if (!state.isViewer) {
        Section("Close year")
        Field("close-year", "Year", closeYear, { closeYear = it })
        Btn("close-year-run", "Close year") {
            val e = requireEntity() ?: return@Btn
            val y = closeYear.trim().toIntOrNull()
            if (y == null) {
                state.showError("VALIDATION: invalid year")
                return@Btn
            }
            state.request({ a -> a.postObj("${state.h}/entities/$e/close-year", JSONObject().put("year", y)) }) {
                info = "Year $y closed"
                loadEntries(e, true)
            }
        }
    }

    if (framework == "fr") {
        Btn("fec-download", "Download FEC") {
            val e = requireEntity() ?: return@Btn
            val y = isYear.trim().toIntOrNull() ?: LocalDate.now().year
            val dir = state.appContext.filesDir
            state.request({ a ->
                val bytes = a.getBytes("${state.h}/entities/$e/fec?year=$y")
                val f = File(dir, "FEC-$e-$y.txt")
                f.writeBytes(bytes)
                f.absolutePath
            }) { path -> info = "FEC saved: $path" }
        }
    }
    info?.let { Text(it) }

    Section("Consolidation")
    Dropdown("cons-parent", "Parent", entOptions, consParent, { consParent = it })
    Field("cons-year", "Year", consYear, { consYear = it })
    Btn("cons-show", "Consolidate") {
        val p = consParent
        val y = consYear.trim().toIntOrNull()
        if (p == null || y == null) {
            state.showError("VALIDATION: parent and year are required")
            return@Btn
        }
        state.request({ a -> a.getObj("${state.h}/consolidation?parentId=${Api.enc(p)}&year=$y") }) { cons = it }
    }
    cons?.let { c ->
        for (r in c.optJSONArray("accounts").objs()) {
            TagText("cons-account-row", r.optString("code") + " " + r.money("balance"))
        }
        HRow {
            Text("Minority")
            TagText("cons-minority", c.money("totalMinority"))
        }
    }
}
