package com.devbench.budget

import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Minimal in-process Family Budget server for JVM tests (subset of SERVER.md). */
class FakeServer {
    val web = MockWebServer()

    @Volatile var down = false

    @Volatile var accountLimit = 5

    /** When set, the next `GET H/changes` with since > 0 answers 410 RESYNC_REQUIRED. */
    @Volatile var resyncOnce = false

    /** Optional override of the per-op sync result. Return null to use the default behaviour. */
    @Volatile var syncHook: ((JSONObject) -> JSONObject?)? = null

    @Volatile var role = "owner"

    @Volatile var assistantPaid = false
    val sockets = CopyOnWriteArrayList<WebSocket>()
    private val convMessages = JSONArray()
    private val conversations = JSONArray()

    val syncBodies = CopyOnWriteArrayList<JSONObject>()
    val paths = CopyOnWriteArrayList<String>()
    val households = LinkedHashMap<String, JSONObject>()
    val entities = HashMap<String, LinkedHashMap<String, JSONObject>>()
    private val log = ArrayList<JSONObject>()
    private var seq = 0L
    val hid = "h1"

    val url: String get() = web.url("/").toString().trimEnd('/')

    fun start(): FakeServer {
        web.dispatcher = object : Dispatcher() {
            override fun peek(): MockResponse =
                if (down) MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START) else super.peek()

            override fun dispatch(request: RecordedRequest): MockResponse = synchronized(this@FakeServer) {
                if (down) return MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                paths.add(request.method + " " + request.path)
                try {
                    handle(request)
                } catch (e: Exception) {
                    error(500, "INTERNAL", e.toString())
                }
            }
        }
        web.start()
        return this
    }

    /** Server-initiated close of every live socket. */
    fun closeSockets() {
        val all = sockets.toList()
        sockets.clear()
        all.forEach { it.close(1000, "bye") }
    }

    /** Live notification to every connected client. */
    fun notifyChanges() {
        for (ws in sockets) ws.send(JSONObject().put("type", "changes").put("cursor", seq).toString())
    }

    fun shutdown() {
        down = true
        sockets.forEach { runCatching { it.close(1001, "shutdown") } }
        try {
            web.shutdown()
        } catch (_: java.io.IOException) {
            // live sockets may still be draining; the port is released anyway
        }
    }

    private fun json(status: Int, body: Any): MockResponse =
        MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(body.toString())

    fun error(status: Int, code: String, message: String, extra: JSONObject? = null): MockResponse {
        val e = JSONObject().put("code", code).put("message", message)
        extra?.keys()?.forEach { e.put(it, extra.get(it)) }
        return json(status, JSONObject().put("error", e))
    }

    fun map(type: String) = entities.getOrPut(type) { LinkedHashMap() }

    /** Server-side change by "another member". */
    fun put(type: String, data: JSONObject) = synchronized(this) {
        val id = data.getString("id")
        val cur = map(type)[id]
        data.put("version", (cur?.optInt("version") ?: 0) + 1)
        map(type)[id] = data
        log.add(JSONObject().put("seq", ++seq).put("entity", type).put("id", id).put("deleted", false).put("data", data))
    }

    private fun remove(type: String, id: String) {
        map(type).remove(id)
        log.add(JSONObject().put("seq", ++seq).put("entity", type).put("id", id).put("deleted", true).put("data", JSONObject.NULL))
    }

    private fun handle(r: RecordedRequest): MockResponse {
        val path = r.requestUrl!!.encodedPath
        val q = r.requestUrl!!
        val body = r.body.readUtf8().let { if (it.isBlank()) JSONObject() else JSONObject(it) }
        val user = JSONObject().put("id", "u1").put("email", "a@b.c")
        when {
            path == "/api/auth/register" -> return json(201, JSONObject().put("user", user).put("token", "tok"))
            path == "/api/auth/login" ->
                return if (body.optString("password") == "wrongpass") error(401, "UNAUTHORIZED", "bad credentials")
                else json(200, JSONObject().put("user", user).put("token", "tok"))
            path == "/api/me" -> return json(200, JSONObject().put("user", user).put("households", JSONArray(households.values)))
            path == "/api/households" && r.method == "POST" -> {
                val id = if (households.isEmpty()) hid else UUID.randomUUID().toString()
                val hh = JSONObject().put("id", id).put("name", body.optString("name")).put("baseCurrency", body.optString("baseCurrency"))
                    .put("role", role).put("timezone", "UTC")
                households[id] = hh
                return json(201, hh)
            }
        }
        val m = Regex("^/api/households/([^/]+)(/.*)?$").matchEntire(path) ?: return error(404, "NOT_FOUND", "no route")
        val hh = households[m.groupValues[1]] ?: return error(404, "NOT_FOUND", "no household")
        val sub = m.groupValues[2]
        return when {
            sub.isEmpty() -> json(200, hh)
            sub == "/changes" -> {
                val since = q.queryParameter("since")?.toLong() ?: 0
                if (resyncOnce && since > 0) {
                    resyncOnce = false
                    return error(410, "RESYNC_REQUIRED", "resync")
                }
                val latest = LinkedHashMap<String, JSONObject>()
                for (c in log) if (c.getLong("seq") > since) {
                    latest.remove(c.getString("id"))
                    latest[c.getString("id")] = c
                }
                json(200, JSONObject().put("cursor", seq).put("changes", JSONArray(latest.values)))
            }
            sub == "/sync" -> {
                syncBodies.add(body)
                val results = JSONArray()
                val ops = body.getJSONArray("ops")
                for (i in 0 until ops.length()) results.put(applyOp(ops.getJSONObject(i)))
                json(200, JSONObject().put("results", results).put("cursor", seq))
            }
            sub == "/live" -> {
                if (q.queryParameter("token") != "tok") return error(401, "UNAUTHORIZED", "bad token")
                MockResponse().withWebSocketUpgrade(
                    object : WebSocketListener() {
                        override fun onOpen(webSocket: WebSocket, response: Response) {
                            sockets.add(webSocket)
                        }
                    },
                )
            }
            sub == "/assistant/conversations" && r.method == "POST" -> {
                val c = JSONObject().put("id", "c1").put("createdAt", "2026-01-01T00:00:00.000Z")
                if (conversations.length() == 0) conversations.put(c)
                json(201, c)
            }
            sub == "/assistant/conversations" -> json(200, conversations)
            sub == "/assistant/conversations/c1" -> json(200, JSONObject().put("id", "c1").put("messages", convMessages))
            sub == "/assistant/conversations/c1/messages" -> {
                if (!assistantPaid) return error(402, "PLAN_REQUIRED", "assistant requires a paid plan")
                val text = body.optString("text")
                convMessages.put(JSONObject().put("id", "m1").put("role", "user").put("text", text).put("toolCalls", JSONArray()).put("pendingAction", JSONObject.NULL))
                val reply = JSONObject().put("id", "m2").put("role", "assistant").put("text", "Created a draft")
                    .put("toolCalls", JSONArray().put(JSONObject().put("name", "create_transaction").put("input", JSONObject()).put("isError", false)))
                    .put("pendingAction", JSONObject().put("id", "act1").put("status", "pending").put("input", JSONObject()))
                    .put("stopReason", "end_turn")
                convMessages.put(reply)
                val sse = "event: tool\ndata: {\"name\":\"create_transaction\",\"input\":{},\"isError\":false}\n\n" +
                    "event: delta\ndata: {\"text\":\"Created \"}\n\n" +
                    "event: delta\ndata: {\"text\":\"a draft\"}\n\n" +
                    "event: done\ndata: " + JSONObject().put("message", reply) + "\n\n"
                MockResponse().setResponseCode(200).setHeader("Content-Type", "text/event-stream").setBody(sse)
            }
            sub == "/assistant/conversations/c1/actions/act1/confirm" -> {
                convMessages.getJSONObject(1).getJSONObject("pendingAction").put("status", "done")
                json(200, JSONObject().put("status", "done").put("result", JSONObject()))
            }
            sub == "/rates" -> json(200, JSONArray())
            sub == "/budgets" -> json(200, JSONArray())
            sub == "/accounts" -> json(200, JSONArray(map("account").values))
            sub == "/categories" -> json(200, JSONArray(map("category").values))
            sub == "/transactions" -> json(200, JSONArray())
            sub == "/billing" -> json(
                200,
                JSONObject().put("plan", "free").put("status", "none").put("currentPeriodEnd", JSONObject.NULL)
                    .put("cancelAtPeriodEnd", false).put("subscriptionId", JSONObject.NULL)
                    .put("usage", JSONObject().put("members", 1).put("accounts", map("account").size).put("recurring", 0).put("assistantMessages", 0))
                    .put("limits", JSONObject().put("members", 2).put("accounts", accountLimit).put("recurring", 2).put("importRows", 500).put("assistantMessages", 0)),
            )
            sub == "/billing/checkout" -> json(200, JSONObject().put("url", "https://pay.example/checkout/1"))
            sub == "/entities" && r.method == "GET" -> json(200, JSONArray())
            sub == "/entities" && r.method == "POST" -> error(403, "FORBIDDEN", "entities are not allowed in tests")
            sub == "/structure" -> json(200, JSONObject().put("asOf", "2026-01-01").put("entities", JSONArray()))
            else -> error(404, "NOT_FOUND", "no route $sub")
        }
    }

    private fun applyOp(op: JSONObject): JSONObject {
        syncHook?.invoke(op)?.let { return it }
        val type = op.getString("entity")
        val id = op.getString("id")
        val res = JSONObject().put("opId", op.getString("opId"))
        val mp = map(type)
        when (op.getString("action")) {
            "create" -> {
                if (mp.containsKey(id)) return res.put("status", "rejected").put("code", "ID_TAKEN").put("entity", mp[id])
                if (type == "account" && mp.size >= accountLimit) {
                    return res.put("status", "rejected").put("code", "PLAN_LIMIT").put("entity", JSONObject.NULL)
                }
                val d = JSONObject(op.getJSONObject("data").toString()).put("id", id)
                put(type, d)
                return res.put("status", "applied").put("entity", mp[id])
            }
            "update" -> {
                val cur = mp[id] ?: return res.put("status", "rejected").put("code", "NOT_FOUND").put("entity", JSONObject.NULL)
                val d = JSONObject(cur.toString())
                val patch = op.getJSONObject("data")
                for (k in patch.keys()) d.put(k, patch.get(k))
                put(type, d)
                return res.put("status", "applied").put("entity", mp[id])
            }
            else -> {
                if (mp.containsKey(id)) remove(type, id)
                return res.put("status", "applied").put("entity", JSONObject.NULL)
            }
        }
    }
}
