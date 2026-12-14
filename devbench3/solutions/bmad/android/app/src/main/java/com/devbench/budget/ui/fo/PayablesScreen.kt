package com.devbench.budget.ui.fo

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.devbench.budget.AppState
import com.devbench.budget.core.Money
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.CheckRow
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun PayablesScreen(state: AppState) {
    var vendors by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var bills by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var overdue by remember { mutableStateOf(false) }

    var vName by remember { mutableStateOf("") }
    var vCountry by remember { mutableStateOf("") }
    var vIban by remember { mutableStateOf("") }

    var bVendor by remember { mutableStateOf<String?>(null) }
    var bAccount by remember { mutableStateOf<String?>(null) }
    var bNumber by remember { mutableStateOf("") }
    var bIssue by remember { mutableStateOf("") }
    var bDue by remember { mutableStateOf("") }
    var bAmount by remember { mutableStateOf("") }

    var rules by remember { mutableStateOf<List<Pair<Long, Int>>>(emptyList()) }
    var pMin by remember { mutableStateOf("") }
    var pApprovals by remember { mutableStateOf("") }

    fun loadVendors(clear: Boolean) {
        state.request({ a -> a.getArr("${state.h}/vendors").objs() }, clearError = clear) { vendors = it }
    }

    fun loadBills(clear: Boolean, od: Boolean = overdue) {
        val q = if (od) "?overdue=true" else ""
        state.request({ a -> a.getArr("${state.h}/bills$q").objs() }, clearError = clear) { if (od == overdue) bills = it }
    }

    LaunchedEffect(Unit) {
        loadVendors(false)
        loadBills(false)
        if (state.isOwner) {
            state.request({ a -> a.getObj("${state.h}/approval-policy") }, clearError = false) { p ->
                rules = p.optJSONArray("rules").objs().map { it.optLong("minAmount") to it.optInt("approvals") }
            }
        }
    }

    fun action(id: String, act: String, body: JSONObject = JSONObject()) {
        state.request({ a -> a.post("${state.h}/bills/$id/$act", body) }) {
            loadBills(true)
            if (act == "pay") state.refreshData()
        }
    }

    Title("Payables")
    Section("Vendors")
    if (!state.isViewer) {
        Field("vendor-name", "Vendor name", vName, { vName = it })
        Field("vendor-country", "Country (2 letters)", vCountry, { vCountry = it })
        Field("vendor-iban", "IBAN", vIban, { vIban = it })
        Btn("vendor-add", "Add vendor") {
            val n = vName.trim()
            if (n.isEmpty()) {
                state.showError("VALIDATION: vendor name is required")
                return@Btn
            }
            val iban = vIban.replace(" ", "").uppercase().ifEmpty { null }
            val body = JSONObject().put("name", n).put("country", vCountry.trim().uppercase()).put("iban", jnull(iban))
                .put("defaultCategoryId", JSONObject.NULL)
            state.request({ a -> a.postObj("${state.h}/vendors", body) }) {
                vName = ""
                vCountry = ""
                vIban = ""
                loadVendors(true)
            }
        }
    }
    for (v in vendors) {
        TagRow("vendor-row") {
            Text(v.optString("name") + "  " + v.optString("country") + "  " + (v.s("iban") ?: ""))
        }
    }

    Section("Bills")
    if (!state.isViewer) {
        Dropdown("bill-vendor", "Vendor", vendors.map { it.id() to it.optString("name") }, bVendor, { bVendor = it })
        Dropdown("bill-account", "Account", state.view.accounts.map { it.id() to it.optString("name") }, bAccount, { bAccount = it })
        Field("bill-number", "Number", bNumber, { bNumber = it })
        Field("bill-issue", "Issue date (YYYY-MM-DD)", bIssue, { bIssue = it })
        Field("bill-due", "Due date (YYYY-MM-DD)", bDue, { bDue = it })
        Field("bill-amount", "Amount", bAmount, { bAmount = it })
        Btn("bill-add", "Add bill") {
            val vid = bVendor
            val aid = bAccount
            if (vid == null || aid == null) {
                state.showError("VALIDATION: vendor and account are required")
                return@Btn
            }
            val amt = Money.parse(bAmount)
            if (amt == null) {
                state.showError("VALIDATION: invalid amount")
                return@Btn
            }
            val body = JSONObject()
                .put("vendorId", vid)
                .put("accountId", aid)
                .put("entityId", JSONObject.NULL)
                .put("number", bNumber.trim())
                .put("issueDate", bIssue.trim())
                .put("dueDate", bDue.trim())
                .put("amount", amt)
            // Vendors created here have no default category: fall back to the first expense category.
            val vendor = vendors.firstOrNull { it.id() == vid }
            if (vendor == null || vendor.s("defaultCategoryId") == null) {
                state.view.categories.firstOrNull { it.optString("kind") == "expense" }?.let { body.put("categoryId", it.id()) }
            }
            state.request({ a -> a.postObj("${state.h}/bills", body) }) {
                bNumber = ""
                bIssue = ""
                bDue = ""
                bAmount = ""
                loadBills(true)
            }
        }
    }
    CheckRow("bill-filter-overdue", "Overdue only", overdue, {
        overdue = it
        loadBills(true, it)
    })
    for (b in bills) {
        key(b.id()) { BillRow(state, b, vendors) { id, act, body -> action(id, act, body) } }
    }

    if (state.isOwner) {
        Section("Approval policy")
        for ((m, n) in rules) Text("min ${Money.format(m)} approvals $n")
        Field("policy-min", "Min amount", pMin, { pMin = it })
        Field("policy-approvals", "Approvals", pApprovals, { pApprovals = it })
        Btn("policy-add-rule", "Add rule") {
            val m = Money.parse(pMin)
            val n = pApprovals.trim().toIntOrNull()
            if (m == null || n == null) {
                state.showError("VALIDATION: invalid rule")
                return@Btn
            }
            rules = rules.filter { it.first != m } + (m to n)
            pMin = ""
            pApprovals = ""
        }
        Btn("policy-save", "Save policy") {
            val arr = JSONArray()
            for ((m, n) in rules.sortedBy { it.first }) arr.put(JSONObject().put("minAmount", m).put("approvals", n))
            state.request({ a -> a.put("${state.h}/approval-policy", JSONObject().put("rules", arr)) as? JSONObject }) { p ->
                if (p != null && p.has("rules")) {
                    rules = p.optJSONArray("rules").objs().map { it.optLong("minAmount") to it.optInt("approvals") }
                }
            }
        }
    }
}

@Composable
private fun BillRow(state: AppState, b: JSONObject, vendors: List<JSONObject>, act: (String, String, JSONObject) -> Unit) {
    var reason by remember { mutableStateOf("") }
    var payDate by remember { mutableStateOf("") }
    val id = b.id()
    val status = b.optString("status")
    val vendorName = vendors.firstOrNull { it.id() == b.optString("vendorId") }?.optString("name") ?: ""
    TagRow("bill-row") {
        Text(b.optString("number") + "  " + Money.format(b.optLong("amount")) + "  " + vendorName + "  due " + b.optString("dueDate"))
        TagText("bill-status", status)
        if (!state.isViewer) {
            when (status) {
                "draft" -> HRow {
                    SmallBtn("bill-submit", "Submit") { act(id, "submit", JSONObject()) }
                    SmallBtn("bill-cancel", "Cancel") { act(id, "cancel", JSONObject()) }
                }
                "pending" -> {
                    HRow {
                        SmallBtn("bill-approve", "Approve") { act(id, "approve", JSONObject()) }
                        SmallBtn("bill-reject", "Reject") { act(id, "reject", JSONObject().put("reason", reason.trim())) }
                        SmallBtn("bill-cancel", "Cancel") { act(id, "cancel", JSONObject()) }
                    }
                    Field("bill-reject-reason", "Reject reason", reason, { reason = it })
                }
                "approved" -> {
                    HRow {
                        SmallBtn("bill-pay", "Pay") {
                            val d = payDate.trim().ifEmpty { today(state) }
                            if (!isDate(d)) {
                                state.showError("VALIDATION: invalid date")
                                return@SmallBtn
                            }
                            act(id, "pay", JSONObject().put("date", d))
                        }
                        SmallBtn("bill-cancel", "Cancel") { act(id, "cancel", JSONObject()) }
                    }
                    Field("bill-pay-date", "Pay date (YYYY-MM-DD)", payDate, { payDate = it })
                }
                else -> {}
            }
        }
    }
}
