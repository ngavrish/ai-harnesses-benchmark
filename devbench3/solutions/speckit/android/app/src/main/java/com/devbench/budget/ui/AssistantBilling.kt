package com.devbench.budget.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.border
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppModel
import com.devbench.budget.core.Api
import com.devbench.budget.core.ApiException
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.lng
import com.devbench.budget.core.objects
import com.devbench.budget.core.str
import org.json.JSONObject

class AsstMsg(val id: String?, val role: String, text: String) {
    var text by mutableStateOf(text)
    val tools = mutableStateListOf<String>()
    var actionId by mutableStateOf<String?>(null)
    var actionStatus by mutableStateOf<String?>(null)

    companion object {
        fun from(o: JSONObject): AsstMsg {
            val m = AsstMsg(o.str("id"), o.optString("role"), o.str("text") ?: "")
            o.optJSONArray("toolCalls").objects().forEach { m.tools.add(it.optString("name")) }
            o.optJSONObject("pendingAction")?.let { m.actionId = it.str("id"); m.actionStatus = it.optString("status") }
            return m
        }
    }
}

class AssistantState {
    val conversations = mutableStateListOf<JSONObject>()
    var openId by mutableStateOf<String?>(null)
    val messages = mutableStateListOf<AsstMsg>()
    var pending by mutableStateOf(false)
}

@Composable
fun AssistantScreen(model: AppModel) {
    val st = remember(model.current?.id) { AssistantState() }
    var input by remember { mutableStateOf("") }
    val h = model.hPath

    fun loadList() {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/assistant/conversations").objects() }) {
            st.conversations.clear(); st.conversations.addAll(it)
        }
    }

    fun openConv(id: String) {
        st.openId = id
        model.online(flush = false, block = { a -> a.obj("GET", "$h/assistant/conversations/$id") }) { c ->
            if (st.openId == id) {
                st.messages.clear()
                c.optJSONArray("messages").objects().forEach { st.messages.add(AsstMsg.from(it)) }
            }
        }
    }

    fun send() {
        val convId = st.openId
        val text = input
        if (text.isBlank()) { model.formError = "VALIDATION: message is empty"; return }
        if (st.pending) return
        st.pending = true
        input = ""
        model.online(block = { a ->
            val cid = convId ?: a.obj("POST", "$h/assistant/conversations", JSONObject()).getString("id").also { newId ->
                st.openId = newId
                st.messages.clear()
            }
            st.messages.add(AsstMsg(null, "user", text))
            val reply = AsstMsg(null, "assistant", "")
            var added = false
            try {
                a.raw("POST", "$h/assistant/conversations/$cid/messages", jsonOf("text" to text), mapOf("Accept" to "text/event-stream"), streaming = true).use { r ->
                    val ct = r.header("Content-Type") ?: ""
                    if (!ct.contains("event-stream")) {
                        val body = Api.parseBody(r.body?.string() ?: "") as? JSONObject
                        body?.optJSONObject("message")?.let { st.messages.add(AsstMsg.from(it)) }
                    } else {
                        val src = r.body!!.source()
                        var event = "message"
                        val data = StringBuilder()
                        while (true) {
                            val line = src.readUtf8Line() ?: break
                            if (line.isEmpty()) {
                                if (data.isNotEmpty()) {
                                    val d = try { JSONObject(data.toString()) } catch (e: Exception) { JSONObject() }
                                    when (event) {
                                        "tool" -> { reply.tools.add(d.optString("name")); if (!added) { st.messages.add(reply); added = true } }
                                        "delta" -> { reply.text += d.optString("text"); if (!added) { st.messages.add(reply); added = true } }
                                        "done" -> {
                                            val msg = d.optJSONObject("message")
                                            if (msg != null) {
                                                val m = AsstMsg.from(msg)
                                                if (added) st.messages.remove(reply)
                                                st.messages.add(m)
                                                added = true
                                            }
                                        }
                                        "error" -> {
                                            if (added) st.messages.remove(reply)
                                            val code = d.optString("code", "ERROR")
                                            throw ApiException(0, code, d.optString("message", ""), d)
                                        }
                                    }
                                }
                                event = "message"; data.setLength(0)
                            } else if (line.startsWith("event:")) {
                                event = line.substring(6).trim()
                            } else if (line.startsWith("data:")) {
                                if (data.isNotEmpty()) data.append('\n')
                                data.append(line.substring(5).trimStart())
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                st.pending = false
                openConv(cid)
                throw e
            }
            cid
        }, onError = { st.pending = false }) { cid ->
            st.pending = false
            loadList()
            if (st.openId == cid) openConv(cid)
            model.requestSync()
        }
    }

    fun resolve(m: AsstMsg, confirm: Boolean) {
        val cid = st.openId ?: return
        val aid = m.actionId ?: return
        model.online(block = { a ->
            a.obj("POST", "$h/assistant/conversations/$cid/actions/$aid/${if (confirm) "confirm" else "reject"}")
        }, onError = { e ->
            if (e is ApiException && e.code != "ALREADY_RESOLVED") m.actionStatus = "failed"
            if (e is ApiException) openConv(cid)
        }) { r ->
            m.actionStatus = r.optString("status", if (confirm) "done" else "rejected")
            model.requestSync()
        }
    }

    LaunchedEffect(model.current?.id) { loadList() }

    Column(Modifier.padding(4.dp)) {
        Section("Conversations") {
            Btn("assistant-new", "New conversation") {
                model.online(flush = false, block = { a -> a.obj("POST", "$h/assistant/conversations", JSONObject()) }) { c ->
                    st.messages.clear()
                    st.openId = c.optString("id")
                    loadList()
                }
            }
            for (c in st.conversations) {
                val id = c.optString("id")
                RowBox("assistant-conversation", onClick = { openConv(id) }, selected = id == st.openId) {
                    Text("Conversation ${c.optString("createdAt", id)}", fontSize = 12.sp)
                }
            }
        }
        Section("Chat") {
            for (m in st.messages) {
                Column(
                    Modifier.fillMaxWidth().padding(vertical = 2.dp)
                        .border(1.dp, if (m.role == "user") Color(0xFF90CAF9) else Color(0xFFA5D6A7))
                        .padding(6.dp).testTag("assistant-message"),
                ) {
                    Text(if (m.role == "user") "You" else "Assistant", fontSize = 11.sp, color = Color.Gray)
                    Text(m.text)
                    for (t in m.tools) TagText("assistant-tool", t, color = Color(0xFF00695C))
                    if (m.actionId != null) {
                        Column(Modifier.fillMaxWidth().border(1.dp, Color(0xFFFFB74D)).padding(4.dp).testTag("assistant-action")) {
                            Text("Proposed action")
                            if (m.actionStatus == null || m.actionStatus == "pending") HRow {
                                SmallBtn("assistant-confirm", "Confirm") { resolve(m, true) }
                                SmallBtn("assistant-reject", "Reject") { resolve(m, false) }
                            } else TagText("assistant-action-status", m.actionStatus ?: "")
                        }
                    }
                }
            }
            if (st.pending) TagText("assistant-pending", "Assistant is thinking…", color = Color.Gray)
            Field("assistant-input", input, { input = it }, "Message", singleLine = false)
            Btn("assistant-send", "Send", enabled = !st.pending) { send() }
        }
    }
}

fun usageText(b: JSONObject): String {
    val u = b.optJSONObject("usage") ?: JSONObject()
    val l = b.optJSONObject("limits") ?: JSONObject()
    fun lim(k: String) = l.lng(k)?.toString() ?: "∞"
    return "members ${u.optLong("members")}/${lim("members")}, accounts ${u.optLong("accounts")}/${lim("accounts")}, " +
        "recurring ${u.optLong("recurring")}/${lim("recurring")}, assistant ${u.optLong("assistantMessages")}/${lim("assistantMessages")}"
}

fun openUrl(ctx: Context, url: String) {
    Handler(Looper.getMainLooper()).post {
        try {
            ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            // no browser available
        }
    }
}

const val RETURN_URL = "familybudget://billing"

@Composable
fun BillingScreen(model: AppModel) {
    val ctx = LocalContext.current
    LaunchedEffect(model.current?.id) {
        model.online(flush = false, block = { a -> a.obj("GET", "${model.hPath}/billing") }) { model.billing = it }
    }
    val b = model.billing
    Column(Modifier.padding(4.dp)) {
        HRow { Text("Plan:"); TagText("billing-plan", b?.optString("plan") ?: "free", bold = true) }
        HRow { Text("Status:"); TagText("billing-status", b?.str("status") ?: "none") }
        b?.str("currentPeriodEnd")?.let { Text("Period end: $it" + if (b.optBoolean("cancelAtPeriodEnd")) " (cancels)" else "", fontSize = 12.sp) }
        TagText("billing-usage", b?.let { usageText(it) } ?: "")
        if (model.isOwner) {
            for (plan in listOf("plus", "family")) {
                Btn("billing-upgrade-$plan", "Upgrade to $plan") {
                    model.online(flush = false, block = { a ->
                        a.obj("POST", "${model.hPath}/billing/checkout", jsonOf("plan" to plan, "successUrl" to "$RETURN_URL?result=success", "cancelUrl" to "$RETURN_URL?result=cancel"))
                    }) { r -> r.str("url")?.let { openUrl(ctx, it) } }
                }
            }
            Btn("billing-cancel", "Cancel subscription") {
                model.online(flush = false, block = { a -> a.obj("POST", "${model.hPath}/billing/cancel", jsonOf("atPeriodEnd" to true)) }) { model.billing = it }
            }
        }
    }
}
