package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppState
import com.devbench.budget.data.ApiException
import com.devbench.budget.data.asArr
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.obj
import com.devbench.budget.data.objs
import com.devbench.budget.data.str
import com.devbench.budget.data.text
import kotlinx.serialization.json.JsonObject

// ---------------- Assistant ----------------

class AssistantUi {
    val conversations = mutableStateListOf<JsonObject>()
    var openId by mutableStateOf<String?>(null)
    val messages = mutableStateListOf<JsonObject>()
    var pending by mutableStateOf(false)
    var streamText by mutableStateOf("")
    val streamTools = mutableStateListOf<String>()
    var input by mutableStateOf("")
}

private fun loadConversations(s: AppState, a: AssistantUi) {
    val id = s.hid ?: return
    s.bg({ s.api.call("GET", "/api/households/$id/assistant/conversations").asArr()?.mapNotNull { it as? JsonObject } ?: emptyList() }) {
        a.conversations.clear(); a.conversations.addAll(it)
    }
}

private fun openConversation(s: AppState, a: AssistantUi, convId: String) {
    val id = s.hid ?: return
    a.openId = convId
    s.bg({ s.api.call("GET", "/api/households/$id/assistant/conversations/$convId") as JsonObject }) { r ->
        if (a.openId == convId) { a.messages.clear(); a.messages.addAll(r.objs("messages")) }
    }
}

private fun sendMessage(s: AppState, a: AssistantUi) {
    val id = s.hid ?: return
    val conv = a.openId ?: return
    val text = a.input.trim()
    if (text.isEmpty() || a.pending) return
    a.input = ""
    a.messages.add(jobj("role" to "user", "text" to text, "toolCalls" to emptyList<Any>(), "pendingAction" to null))
    a.pending = true
    a.streamText = ""
    a.streamTools.clear()
    var finished = false
    s.bg({
        s.api.stream("/api/households/$id/assistant/conversations/$conv/messages", jobj("text" to text)) { ev, data ->
            s.ui {
                when (ev) {
                    "tool" -> a.streamTools.add(data.str("name") ?: "")
                    "delta" -> a.streamText += data.str("text") ?: ""
                    "done" -> {
                        finished = true
                        val msg = data.obj("message") ?: data
                        a.messages.add(msg)
                        a.pending = false
                        a.streamText = ""
                        a.streamTools.clear()
                    }
                    "error" -> {
                        finished = true
                        a.pending = false
                        val code = data.str("code") ?: "ERROR"
                        s.showError(ApiException(0, code, data.str("message") ?: "assistant error", jobj("error" to data)))
                    }
                }
            }
        }
    }, onError = { a.pending = false }) {
        if (!finished) { a.pending = false }
        if (finished && a.streamText.isEmpty()) Unit
    }
}

@Composable
fun AssistantScreen(s: AppState) {
    val a = remember(s.hid) { AssistantUi() }
    LaunchedEffect(s.hid) { loadConversations(s, a) }
    Title("Assistant")
    Btn("assistant-new", "New conversation") {
        val id = s.hid ?: return@Btn
        s.bg({ s.api.call("POST", "/api/households/$id/assistant/conversations", jobj()) as JsonObject }) { c ->
            a.conversations.add(0, c)
            a.messages.clear()
            a.openId = c.str("id")
        }
    }
    a.conversations.forEach { c ->
        val cid = c.str("id") ?: ""
        ItemRow("assistant-conversation", onClick = { openConversation(s, a, cid) }) {
            Text((if (a.openId == cid) "▶ " else "") + "Conversation ${c.str("createdAt") ?: cid.take(8)}", fontSize = 13.sp)
        }
    }
    if (a.openId != null) {
        Title("Messages")
        a.messages.forEachIndexed { idx, m -> MessageView(s, a, idx, m) }
        if (a.pending) {
            ItemRow("assistant-message") {
                Text("Assistant", fontSize = 11.sp, color = Color.Gray)
                a.streamTools.forEach { Tagged("assistant-tool", it) }
                if (a.streamText.isNotEmpty()) Text(a.streamText)
            }
            Text("Waiting for answer…", modifier = Modifier.testTag("assistant-pending"), color = Color.Gray)
        }
        Field("assistant-input", "Message", a.input, { a.input = it }, singleLine = false)
        Btn("assistant-send", "Send", enabled = !a.pending) { sendMessage(s, a) }
    }
}

@Composable
private fun MessageView(s: AppState, a: AssistantUi, idx: Int, m: JsonObject) {
    val isUser = m.str("role") == "user"
    ItemRow("assistant-message") {
        Text(if (isUser) "You" else "Assistant", fontSize = 11.sp, color = Color.Gray)
        m.objs("toolCalls").forEach { Tagged("assistant-tool", it.str("name") ?: "") }
        Text(m.str("text") ?: "")
        val action = m.obj("pendingAction")
        if (action != null) {
            val status = action.str("status") ?: "pending"
            Column(
                Modifier.fillMaxWidth().padding(4.dp).testTag("assistant-action").semantics(mergeDescendants = true) {},
            ) {
                Text("Proposed: ${action.obj("input")?.let { describeInput(it) } ?: ""}", fontSize = 12.sp)
                Text(status)
                if (status == "pending") Line {
                    SmallBtn("assistant-confirm", "Confirm") { decide(s, a, idx, m, action, true) }
                    SmallBtn("assistant-reject", "Reject") { decide(s, a, idx, m, action, false) }
                }
            }
        }
    }
}

private fun describeInput(o: JsonObject): String =
    listOfNotNull(o.str("type"), o.long("amount")?.let { com.devbench.budget.data.Money.format(it) }, o.str("payee"), o.str("date")).joinToString(" ")

private fun decide(s: AppState, a: AssistantUi, idx: Int, m: JsonObject, action: JsonObject, confirm: Boolean) {
    val id = s.hid ?: return
    val conv = a.openId ?: return
    val aid = action.str("id") ?: return
    val path = "/api/households/$id/assistant/conversations/$conv/actions/$aid/" + if (confirm) "confirm" else "reject"
    fun setStatus(st: String) {
        if (idx < a.messages.size && a.messages[idx] === m) {
            val na = JsonObject(action + mapOf("status" to kotlinx.serialization.json.JsonPrimitive(st)))
            a.messages[idx] = JsonObject(m + mapOf("pendingAction" to na))
        }
    }
    s.bg({ s.api.call("POST", path, jobj()) as? JsonObject }, onError = { e ->
        if (e is ApiException && e.code != "ALREADY_RESOLVED") setStatus("failed")
        openConversation(s, a, conv)
    }) { r ->
        setStatus(r?.str("status") ?: if (confirm) "done" else "rejected")
        if (confirm) s.requestSync()
    }
}

// ---------------- Billing ----------------

@Composable
fun BillingScreen(s: AppState) {
    LaunchedEffect(s.hid, s.billingReload) { s.loadBilling(false) }
    val b = s.billing
    Title("Billing")
    Line { Text("Plan:"); Tagged("billing-plan", b?.str("plan") ?: "…", bold = true) }
    Line { Text("Status:"); Tagged("billing-status", b?.str("status") ?: "none") }
    if (b != null) {
        val usage = b.obj("usage")
        val limits = b.obj("limits")
        fun lim(k: String): String = limits?.get(k)?.text()?.takeIf { it.isNotEmpty() } ?: "∞"
        val txt = "accounts ${usage?.long("accounts") ?: 0}/${lim("accounts")}, " +
            "assistant ${usage?.long("assistantMessages") ?: 0}/${lim("assistantMessages")}, " +
            "members ${usage?.long("members") ?: 0}/${lim("members")}, recurring ${usage?.long("recurring") ?: 0}/${lim("recurring")}"
        Tagged("billing-usage", txt)
        b.str("currentPeriodEnd")?.let { Text("Period end: $it" + if (b["cancelAtPeriodEnd"]?.text() == "true") " (cancels)" else "", fontSize = 12.sp) }
    }
    if (s.isOwner) {
        Line {
            Btn("billing-upgrade-plus", "Upgrade to Plus") { s.checkout("plus") }
            Btn("billing-upgrade-family", "Upgrade to Family") { s.checkout("family") }
        }
        Btn("billing-cancel", "Cancel subscription") {
            val id = s.hid ?: return@Btn
            s.bg({ s.api.call("POST", "/api/households/$id/billing/cancel", jobj("atPeriodEnd" to true)) as JsonObject }) { s.billing = it }
        }
    } else {
        Text("Only the owner can change the plan", color = Color.Gray, fontSize = 12.sp)
    }
    SmallBtn("billing-refresh", "Refresh") { s.loadBilling(true) }
}
