package com.devbench.budget.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.devbench.budget.AppState
import com.devbench.budget.core.ApiException
import com.devbench.budget.core.Money
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

// ---------------------------------------------------------------------------------- reports
@Composable
fun ReportsScreen(state: AppState) {
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var months by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    Title("Reports — cashflow")
    Field("report-from", "From (YYYY-MM)", from, { from = it })
    Field("report-to", "To (YYYY-MM)", to, { to = it })
    Btn("report-show", "Show") {
        val f = from.trim()
        val t = to.trim()
        state.request({ api -> api.getObj("${state.h}/reports/cashflow?from=${com.devbench.budget.core.Api.enc(f)}&to=${com.devbench.budget.core.Api.enc(t)}") }) { r ->
            months = (r.optJSONArray("months") ?: JSONArray()).objects()
        }
    }
    for (m in months) {
        TagRow("cashflow-row") {
            Text(m.optString("month"), style = MaterialTheme.typography.bodyLarge)
            HRow {
                Text("income")
                TagText("cashflow-income", Money.format(m.optLong("income")))
                Text("expense")
                TagText("cashflow-expense", Money.format(m.optLong("expense")))
                Text("net")
                TagText("cashflow-net", Money.format(m.optLong("net")))
            }
        }
    }
}

// ---------------------------------------------------------------------------------- import
@Composable
fun ImportScreen(state: AppState) {
    val v = state.view
    var account by remember { mutableStateOf<String?>(null) }
    var incomeCat by remember { mutableStateOf<String?>(null) }
    var expenseCat by remember { mutableStateOf<String?>(null) }
    var csv by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    val accOptions = v.accounts.map { it.getString("id") to it.optString("name") }
    val incOptions = v.categories.filter { it.optString("kind") == "income" }.map { it.getString("id") to it.optString("name") }
    val expOptions = v.categories.filter { it.optString("kind") == "expense" }.map { it.getString("id") to it.optString("name") }
    val effAcc = account?.takeIf { id -> accOptions.any { it.first == id } } ?: accOptions.firstOrNull()?.first
    val effInc = incomeCat?.takeIf { id -> incOptions.any { it.first == id } } ?: incOptions.firstOrNull()?.first
    val effExp = expenseCat?.takeIf { id -> expOptions.any { it.first == id } } ?: expOptions.firstOrNull()?.first

    Title("Import CSV")
    Dropdown("import-account", "Account", accOptions, effAcc, { account = it })
    Dropdown("import-income-category", "Income category", incOptions, effInc, { incomeCat = it })
    Dropdown("import-expense-category", "Expense category", expOptions, effExp, { expenseCat = it })
    Field("import-csv", "CSV (date,amount,payee,note)", csv, { csv = it }, singleLine = false)
    if (!state.isViewer) {
        Btn("import-run", "Import") {
            if (effAcc == null || effInc == null || effExp == null) {
                state.showError("VALIDATION: account and both categories are required")
                return@Btn
            }
            val body = JSONObject().put("csv", csv).put("incomeCategoryId", effInc).put("expenseCategoryId", effExp)
            state.request({ api -> api.postObj("${state.h}/accounts/$effAcc/import", body) }) { r ->
                val errors = r.optJSONArray("errors")?.length() ?: 0
                result = "imported ${r.optInt("imported")}, duplicates ${r.optInt("duplicates")}, errors $errors"
                state.refreshData()
            }
        }
    }
    result?.let { TagText("import-result", it) }
}

// ---------------------------------------------------------------------------------- assistant
@Composable
fun AssistantScreen(state: AppState) {
    var conversations by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var current by remember { mutableStateOf<String?>(null) }
    var messages by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var input by remember { mutableStateOf("") }
    var pending by remember { mutableStateOf(false) }
    var streamText by remember { mutableStateOf("") }
    var streamTools by remember { mutableStateOf<List<String>>(emptyList()) }
    val h = state.h

    fun loadList(clear: Boolean) {
        state.request({ api -> api.getArr("$h/assistant/conversations") }, clearError = clear) { conversations = it.objects() }
    }

    fun openConversation(id: String) {
        state.request({ api -> api.getObj("$h/assistant/conversations/$id") }) { c ->
            current = id
            messages = (c.optJSONArray("messages") ?: JSONArray()).objects()
        }
    }

    LaunchedEffect(state.hid) { loadList(false) }

    fun send() {
        val text = input.trim()
        if (text.isEmpty()) {
            state.showError("VALIDATION: message is empty")
            return
        }
        if (pending) return
        val before = messages
        messages = messages + JSONObject().put("role", "user").put("text", text).put("toolCalls", JSONArray()).put("pendingAction", JSONObject.NULL)
        input = ""
        pending = true
        streamText = ""
        streamTools = emptyList()
        val conv = current
        state.request(
            { api ->
                val id = conv ?: api.postObj("$h/assistant/conversations").getString("id")
                var error: JSONObject? = null
                api.postSse("$h/assistant/conversations/$id/messages", JSONObject().put("text", text)) { ev, data ->
                    when (ev) {
                        "tool" -> state.scope.launch { streamTools = streamTools + data.optString("name") }
                        "delta" -> state.scope.launch { streamText += data.optString("text") }
                        "error" -> error = data
                    }
                }
                error?.let { e ->
                    val code = e.optString("code", "ASSISTANT_ERROR")
                    throw ApiException(code, 0, JSONObject().put("error", e), e.optString("message").ifEmpty { "assistant error" })
                }
                id to api.getObj("$h/assistant/conversations/$id")
            },
            onError = {
                pending = false
                messages = before
                input = text
            },
        ) { (id, c) ->
            current = id
            messages = (c.optJSONArray("messages") ?: JSONArray()).objects()
            pending = false
            streamText = ""
            streamTools = emptyList()
            loadList(false)
        }
    }

    fun decide(actionId: String, confirm: Boolean) {
        val id = current ?: return
        state.request(
            { api -> api.postObj("$h/assistant/conversations/$id/actions/$actionId/${if (confirm) "confirm" else "reject"}") },
            onError = { openConversationSilently(state, id) { messages = it } },
        ) {
            openConversationSilently(state, id) { messages = it }
            state.refreshData()
        }
    }

    Title("Assistant")
    HRow {
        Btn("assistant-new", "New conversation") {
            state.request({ api -> api.postObj("$h/assistant/conversations") }) { c ->
                current = c.optString("id")
                messages = emptyList()
                loadList(false)
            }
        }
    }
    for (c in conversations) {
        val id = c.optString("id")
        Column(
            Modifier
                .fillMaxWidth()
                .testTag("assistant-conversation")
                .clickable { openConversation(id) }
                .padding(vertical = 6.dp),
        ) {
            Text((if (id == current) "▶ " else "") + "Conversation " + c.optString("createdAt", id))
        }
        HorizontalDivider()
    }
    if (current != null || pending || messages.isNotEmpty()) Section("Messages")
    for (m in messages) {
        TagRow("assistant-message") {
            Text((if (m.optString("role") == "user") "You: " else "Assistant: ") + m.optString("text"))
            val tools = m.optJSONArray("toolCalls")?.objects() ?: emptyList()
            for (t in tools) TagText("assistant-tool", t.optString("name"), Modifier.padding(start = 8.dp))
            val action = m.optJSONObject("pendingAction")
            if (action != null) {
                val status = action.optString("status")
                if (status == "pending") {
                    Column(Modifier.testTag("assistant-action").padding(start = 8.dp)) {
                        Text("Pending action: " + (action.optJSONObject("input")?.toString() ?: ""))
                        HRow {
                            SmallBtn("assistant-confirm", "Confirm") { decide(action.optString("id"), true) }
                            SmallBtn("assistant-reject", "Reject") { decide(action.optString("id"), false) }
                        }
                    }
                } else {
                    TagText("assistant-action", status, Modifier.padding(start = 8.dp))
                }
            }
        }
    }
    if (pending) {
        TagRow("assistant-message") {
            Text("Assistant: $streamText")
            for (t in streamTools) TagText("assistant-tool", t, Modifier.padding(start = 8.dp))
        }
        TagText("assistant-pending", "…")
    }
    Field("assistant-input", "Message", input, { input = it })
    Btn("assistant-send", "Send", enabled = !pending) { send() }
}

private fun openConversationSilently(state: AppState, id: String, onOk: (List<JSONObject>) -> Unit) {
    state.request({ api -> api.getObj("${state.h}/assistant/conversations/$id") }, clearError = false, silent = true) { c ->
        onOk((c.optJSONArray("messages") ?: JSONArray()).objects())
    }
}

// ---------------------------------------------------------------------------------- billing
private fun usageText(b: JSONObject): String {
    val usage = b.optJSONObject("usage") ?: JSONObject()
    val limits = b.optJSONObject("limits") ?: JSONObject()
    fun part(key: String, label: String): String {
        val used = usage.optLong(key, 0)
        val max = if (!limits.has(key) || limits.isNull(key)) "∞" else limits.optLong(key).toString()
        return "$label $used/$max"
    }
    return listOf(part("members", "members"), part("accounts", "accounts"), part("recurring", "recurring"), part("assistantMessages", "assistant"))
        .joinToString(", ")
}

@Composable
fun BillingScreen(state: AppState) {
    var billing by remember { mutableStateOf<JSONObject?>(null) }
    val h = state.h
    LaunchedEffect(state.hid, state.billingSignal) {
        state.request(
            { api ->
                try {
                    api.getObj("$h/billing?refresh=true")
                } catch (e: ApiException) {
                    // provider refresh failed (e.g. PayBill unreachable): show the last known state
                    if (e.isNetwork || e.status == 404 || e.status == 403) throw e
                    api.getObj("$h/billing")
                }
            },
            clearError = false,
        ) { billing = it }
    }
    Title("Billing")
    val b = billing
    if (b != null) {
        HRow {
            Text("Plan:")
            TagText("billing-plan", b.optString("plan"), bold = true)
        }
        HRow {
            Text("Status:")
            TagText("billing-status", b.optString("status").ifEmpty { "none" })
        }
        if (!b.isNull("currentPeriodEnd") && b.optString("currentPeriodEnd").isNotEmpty()) {
            Text("Period end: " + b.optString("currentPeriodEnd") + if (b.optBoolean("cancelAtPeriodEnd")) " (cancels)" else "")
        }
        TagText("billing-usage", usageText(b))
    }
    if (state.isOwner) {
        val server = state.prefs.serverUrl
        fun checkout(plan: String) {
            val body = JSONObject().put("plan", plan).put("successUrl", "$server/?billing=success").put("cancelUrl", "$server/?billing=cancel")
            state.request({ api -> api.postObj("$h/billing/checkout", body) }) { r ->
                val url = r.optString("url")
                if (url.isNotEmpty()) state.openUrl(url)
            }
        }
        HRow {
            Btn("billing-upgrade-plus", "Upgrade to Plus") { checkout("plus") }
            Btn("billing-upgrade-family", "Upgrade to Family") { checkout("family") }
        }
        Btn("billing-cancel", "Cancel at period end") {
            state.request({ api -> api.postObj("$h/billing/cancel", JSONObject().put("atPeriodEnd", true)) }) { billing = it }
        }
    }
}
