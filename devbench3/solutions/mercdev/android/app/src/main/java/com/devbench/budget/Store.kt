package com.devbench.budget

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

val KINDS = listOf("account", "category", "transaction", "budget", "recurring")

/** Offline-first store of one household: last known server state plus queued operations. */
class HHStore(private val dir: File, val session: Session, val hh: Household, private val scope: CoroutineScope) {
    var version by mutableIntStateOf(0)
        private set
    var status by mutableStateOf("online")
    var conflict by mutableStateOf<String?>(null)
    var paywall by mutableStateOf<String?>(null)
    var onBilling: (() -> Unit)? = null

    private val server = KINDS.associateWith { mutableMapOf<String, JSONObject>() }.toMutableMap()
    private val order = mutableMapOf<String, Int>()
    private var nextOrd = 1
    var cursor = 0L
        private set
    private val queue = mutableListOf<JSONObject>()
    private var clientId = UUID.randomUUID().toString()
    private var opSeq = 0
    var rates = JSONArray()
        private set
    private val file = File(dir, "hh_${session.userId}_${hh.id}.json")
    private var syncing = false
    private var ws: WebSocket? = null
    private var ticker: Job? = null
    private var closed = false

    val readOnly get() = hh.role == "viewer"

    init {
        if (file.exists()) runCatching { load(JSONObject(file.readText())) }
    }

    private fun load(o: JSONObject) {
        val s = o.getJSONObject("server")
        for (k in KINDS) {
            val m = s.optJSONObject(k) ?: continue
            for (id in m.keys()) server[k]!![id] = m.getJSONObject(id)
        }
        val ord = o.getJSONObject("order")
        for (id in ord.keys()) order[id] = ord.getInt(id)
        nextOrd = o.getInt("nextOrd")
        cursor = o.getLong("cursor")
        o.getJSONArray("queue").objects().forEach { queue.add(it) }
        clientId = o.getString("clientId")
        opSeq = o.getInt("opSeq")
        rates = o.optJSONArray("rates") ?: JSONArray()
    }

    private fun save() {
        val s = JSONObject()
        for (k in KINDS) s.put(k, JSONObject(server[k]!!.mapValues { it.value } as Map<*, *>))
        val o = JSONObject().put("server", s).put("order", JSONObject(order as Map<*, *>)).put("nextOrd", nextOrd).put("cursor", cursor)
            .put("queue", JSONArray(queue)).put("clientId", clientId).put("opSeq", opSeq).put("rates", rates)
        file.writeText(o.toString())
    }

    private fun changed() {
        save()
        version++
    }

    fun pending() = queue.size

    // ---------- local view ----------
    fun view(kind: String): List<JSONObject> {
        val map = LinkedHashMap(server[kind]!!)
        for (op in queue) {
            if (op.getString("entity") != kind) continue
            val id = op.getString("id")
            when (op.getString("action")) {
                "create" -> map[id] = JSONObject(op.getJSONObject("data").toString()).put("id", id).put("version", 0).put("local", true)
                "update" -> map[id]?.let { cur ->
                    val merged = JSONObject(cur.toString())
                    val d = op.getJSONObject("data")
                    for (k in d.keys()) merged.put(k, d.get(k))
                    map[id] = merged
                }
                "delete" -> map.remove(id)
            }
        }
        val list = map.values.toList()
        val ord = { x: JSONObject -> order[x.getString("id")] ?: Int.MAX_VALUE }
        return when (kind) {
            "transaction" -> list.sortedWith(compareByDescending<JSONObject> { it.optString("date") }.thenByDescending { ord(it) })
            "budget" -> list.sortedBy { it.getString("id") }
            else -> list.sortedBy { ord(it) }
        }
    }

    fun get(kind: String, id: String) = view(kind).firstOrNull { it.getString("id") == id }

    // ---------- mutations ----------
    private fun guardWrite() {
        if (readOnly) throw ApiException("FORBIDDEN", "FORBIDDEN: viewer cannot modify data", 403, null)
    }

    private fun op(kind: String, action: String, id: String) =
        JSONObject().put("opId", "${++opSeq}").put("entity", kind).put("action", action).put("id", id)

    fun create(kind: String, data: JSONObject): String {
        guardWrite()
        val id = if (kind == "budget") "${data.getString("month")}:${data.getString("categoryId")}" else UUID.randomUUID().toString()
        if (order[id] == null) order[id] = nextOrd++
        queue.add(op(kind, "create", id).put("data", data))
        changed()
        launchSync()
        return id
    }

    fun update(kind: String, id: String, patch: JSONObject) {
        guardWrite()
        val existing = queue.firstOrNull { it.getString("entity") == kind && it.getString("id") == id && it.getString("action") != "delete" }
        if (existing != null) {
            val d = existing.getJSONObject("data")
            for (k in patch.keys()) d.put(k, patch.get(k))
        } else {
            queue.add(op(kind, "update", id).put("baseVersion", server[kind]!![id]?.optInt("version") ?: 0).put("data", patch))
        }
        changed()
        launchSync()
    }

    fun remove(kind: String, id: String) {
        guardWrite()
        val created = queue.any { it.getString("entity") == kind && it.getString("id") == id && it.getString("action") == "create" }
        queue.removeAll { it.getString("entity") == kind && it.getString("id") == id }
        if (!created) queue.add(op(kind, "delete", id).put("baseVersion", server[kind]!![id]?.optInt("version") ?: 0))
        changed()
        launchSync()
    }

    fun dismissConflict() {
        conflict = null
    }

    // ---------- sync ----------
    fun launchSync() {
        scope.launch { sync() }
    }

    private fun hhPath(p: String) = "/api/households/${hh.id}$p"

    suspend fun sync() {
        if (syncing || closed) return
        syncing = true
        val notes = mutableListOf<String>()
        try {
            while (queue.isNotEmpty()) {
                val batch = queue.take(500)
                val body = JSONObject().put("clientId", clientId).put("ops", JSONArray(batch))
                val res = Http.call(session.serverUrl, session.token, "POST", hhPath("/sync"), body) as? JSONObject ?: throw NetworkException()
                val done = batch.map { it.getString("opId") }.toSet()
                queue.removeAll { it.getString("opId") in done }
                for (r in res.getJSONArray("results").objects()) {
                    when (r.getString("status")) {
                        "merged" -> notes.add("${r.getString("opId")}: merged")
                        "rejected" -> {
                            val code = r.optString("code")
                            notes.add("${r.getString("opId")}: rejected $code")
                            if (code == "PLAN_LIMIT" || code == "PLAN_REQUIRED") paywall = paywallText(code, r.optString("limit").ifEmpty { "accounts" })
                        }
                    }
                }
            }
            pull()
            status = "online"
            runCatching { rates = Http.call(session.serverUrl, session.token, "GET", hhPath("/rates")) as JSONArray }
            connectLive()
        } catch (e: NetworkException) {
            status = "offline"
        } catch (e: ApiException) {
            if (e.status == 403) queue.clear()
            status = "online"
        } catch (e: Exception) {
            status = "offline"
        } finally {
            syncing = false
            if (notes.isNotEmpty()) conflict = "Sync conflict: " + notes.joinToString("; ")
            changed()
        }
    }

    private suspend fun pull() {
        var since = cursor
        val res = try {
            Http.call(session.serverUrl, session.token, "GET", hhPath("/changes?since=$since")) as? JSONObject ?: throw NetworkException()
        } catch (e: ApiException) {
            if (e.status != 410) throw e
            since = 0
            Http.call(session.serverUrl, session.token, "GET", hhPath("/changes?since=0")) as JSONObject
        }
        if (since == 0L) {
            KINDS.forEach { server[it]!!.clear() }
            for (p in listOf("accounts", "categories", "recurring")) {
                (Http.call(session.serverUrl, session.token, "GET", hhPath("/$p")) as JSONArray).objects().forEach { if (order[it.getString("id")] == null) order[it.getString("id")] = nextOrd++ }
            }
            (Http.call(session.serverUrl, session.token, "GET", hhPath("/transactions?limit=1000")) as JSONArray).objects().reversed()
                .forEach { if (order[it.getString("id")] == null) order[it.getString("id")] = nextOrd++ }
        }
        for (c in res.getJSONArray("changes").objects()) {
            val kind = c.getString("entity")
            if (kind !in KINDS) continue
            val id = c.getString("id")
            val data = c.optJSONObject("data")
            if (c.optBoolean("deleted") || data == null) server[kind]!!.remove(id)
            else {
                if (order[id] == null) order[id] = nextOrd++
                server[kind]!![id] = data
            }
        }
        cursor = res.getLong("cursor")
    }

    // ---------- live ----------
    fun start() {
        closed = false
        launchSync()
        ticker = scope.launch {
            while (isActive) {
                delay(5000)
                if (queue.isNotEmpty() || status == "offline") sync()
            }
        }
    }

    fun stop() {
        closed = true
        ticker?.cancel()
        ws?.close(1000, null)
        ws = null
    }

    private fun connectLive() {
        if (ws != null || closed) return
        val url = session.serverUrl.trimEnd('/').replaceFirst("http", "ws") + hhPath("/live?token=${session.token}")
        val req = try {
            Request.Builder().url(url).build()
        } catch (e: IllegalArgumentException) {
            return
        }
        ws = Http.client.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val m = runCatching { JSONObject(text) }.getOrNull() ?: return
                scope.launch {
                    if (m.optString("type") == "changes" && m.optLong("cursor") != cursor) sync()
                    if (m.optString("type") == "billing") onBilling?.invoke()
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = reconnect(webSocket)
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = reconnect(webSocket)
        })
    }

    private fun reconnect(socket: WebSocket) {
        scope.launch {
            if (ws === socket) ws = null
            delay(1500)
            if (!closed) connectLive()
        }
    }

    // ---------- local computations ----------
    private fun rateAt(cur: String, date: String): Double? {
        if (cur == hh.baseCurrency) return 1.0
        return rates.objects().filter { it.getString("currency") == cur && it.getString("date") <= date }.maxByOrNull { it.getString("date") }?.getString("rate")?.toDouble()
    }

    private fun conv(amount: Long, cur: String, date: String): Long? {
        val r = rateAt(cur, date) ?: return null
        val x = amount * r
        return (Math.signum(x) * Math.round(Math.abs(x) + 1e-9)).toLong()
    }

    private fun txSum(txs: Collection<JSONObject>, accountId: String): Long {
        var b = 0L
        for (t in txs) {
            val type = t.optString("type")
            if (t.optString("accountId") == accountId) b += if (type == "income") t.optLong("amount") else -t.optLong("amount")
            if (type == "transfer" && t.optString("toAccountId") == accountId) b += if (t.isNull("toAmount")) t.optLong("amount") else t.optLong("toAmount")
        }
        return b
    }

    fun balance(accountId: String): Long {
        val acc = get("account", accountId) ?: return 0
        val local = acc.optLong("openingBalance") + txSum(view("transaction"), accountId)
        val srv = server["account"]!![accountId]
        val extra = if (srv != null && srv.has("balance")) srv.getLong("balance") - srv.optLong("openingBalance") - txSum(server["transaction"]!!.values, accountId) else 0
        return local + extra
    }

    data class BudgetRow(val id: String, val name: String, val spent: Long, val remaining: Long)

    fun budgets(month: String): List<BudgetRow> {
        val all = view("budget")
        val cats = view("category").associateBy { it.getString("id") }
        val txs = view("transaction")
        val curOf = view("account").associate { it.getString("id") to it.optString("currency") }
        fun spent(m: String, cat: String): Long {
            var s = 0L
            for (t in txs) {
                if (t.optString("type") != "expense" || !t.optString("date").startsWith(m)) continue
                val splits = t.optJSONArray("splits") ?: continue
                for (sp in splits.objects()) if (sp.getString("categoryId") == cat) s += conv(sp.getLong("amount"), curOf[t.optString("accountId")] ?: hh.baseCurrency, t.getString("date")) ?: 0
            }
            return s
        }
        fun prev(m: String): String {
            val y = m.substring(0, 4).toInt()
            val mm = m.substring(5, 7).toInt()
            return if (mm == 1) "${y - 1}-12" else "$y-${(mm - 1).toString().padStart(2, '0')}"
        }
        fun remaining(m: String, cat: String, depth: Int): Long {
            val b = all.firstOrNull { it.getString("id") == "$m:$cat" } ?: return 0
            val p = all.firstOrNull { it.getString("id") == "${prev(m)}:$cat" }
            val carry = if (p != null && p.optBoolean("rollover") && depth < 240) remaining(prev(m), cat, depth + 1) else 0
            return b.getLong("limit") + carry - spent(m, cat)
        }
        return all.filter { it.getString("id").startsWith("$month:") }.map {
            val cat = it.getString("id").substring(8)
            val sp = spent(month, cat)
            BudgetRow(it.getString("id"), cats[cat]?.optString("name") ?: "", sp, remaining(month, cat, 0))
        }.sortedWith(compareBy<BudgetRow> { it.name.lowercase() }.thenBy { it.id })
    }
}
