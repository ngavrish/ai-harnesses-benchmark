package com.devbench.budget

import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.objects
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

/** Tiny in-memory stand-in for the Family Budget server (auth, households, sync, changes, live, billing). */
class FakeServer {
    val web = MockWebServer()
    val hid = "11111111-0000-4000-8000-000000000001"
    var role = "owner"
    var householdCreated = false
    val journal = mutableListOf<JSONObject>() // change records
    val entities = linkedMapOf<String, JSONObject>() // "entity:id" -> data
    val syncBodies = CopyOnWriteArrayList<JSONObject>()
    val sockets = CopyOnWriteArrayList<WebSocket>()
    var accountLimit = 5
    var resyncNext = false
    val requests = CopyOnWriteArrayList<String>()

    val url: String get() = "http://127.0.0.1:${web.port}"

    fun start() {
        web.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = synchronized(this@FakeServer) { handle(request) }
        }
        web.start(java.net.InetAddress.getByName("127.0.0.1"), 0)
    }

    fun stop() {
        sockets.forEach { try { it.close(1001, null) } catch (e: Exception) { /* ignore */ } }
        web.shutdown()
    }

    private fun json(code: Int, body: Any?) = MockResponse().setResponseCode(code)
        .setHeader("Content-Type", "application/json").setBody(body?.toString() ?: "")

    private fun error(code: Int, c: String, extra: JSONObject.() -> Unit = {}) =
        json(code, jsonOf("error" to jsonOf("code" to c, "message" to c.lowercase()).apply(extra)))

    @Synchronized
    fun record(entity: String, id: String, data: JSONObject?) {
        val seq = journal.size + 1L
        if (data == null) entities.remove("$entity:$id") else entities["$entity:$id"] = data
        journal.add(jsonOf("seq" to seq, "entity" to entity, "id" to id, "deleted" to (data == null), "data" to data))
    }

    fun notifyChanges() {
        sockets.forEach { it.send(jsonOf("type" to "changes", "cursor" to journal.size).toString()) }
    }

    private fun household() = jsonOf("id" to hid, "name" to "Home", "baseCurrency" to "USD", "role" to role, "timezone" to "UTC")

    private fun handle(r: RecordedRequest): MockResponse {
        val path = r.path ?: ""
        requests.add("${r.method} $path")
        val body = r.body.readUtf8().let { if (it.isBlank()) JSONObject() else JSONObject(it) }
        val h = "/api/households/$hid"
        return when {
            path.startsWith("/api/auth/") -> {
                if (body.optString("password").length < 8) error(401, "UNAUTHORIZED")
                else json(if (path.endsWith("register")) 201 else 200, jsonOf("user" to jsonOf("id" to "u1", "email" to body.optString("email")), "token" to "tok"))
            }
            path == "/api/me" -> json(200, jsonOf("user" to jsonOf("id" to "u1", "email" to "a@b.cd"),
                "households" to JSONArray(if (householdCreated) listOf(household()) else emptyList<JSONObject>())))
            path == "/api/households" && r.method == "POST" -> { householdCreated = true; json(201, household()) }
            path.startsWith("$h/live") -> MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) { sockets.add(webSocket) }
                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { sockets.remove(webSocket) }
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { sockets.remove(webSocket) }
            })
            path == "$h/sync" -> {
                syncBodies.add(body)
                val results = JSONArray()
                for (op in body.optJSONArray("ops").objects()) {
                    val entity = op.getString("entity"); val id = op.getString("id"); val key = "$entity:$id"
                    val res = jsonOf("opId" to op.getString("opId"))
                    if (role == "viewer") {
                        res.put("status", "rejected").put("code", "FORBIDDEN").put("entity", JSONObject.NULL)
                    } else when (op.getString("action")) {
                        "create" -> {
                            if (entity == "account" && entities.keys.count { it.startsWith("account:") } >= accountLimit) {
                                res.put("status", "rejected").put("code", "PLAN_LIMIT").put("entity", JSONObject.NULL)
                            } else {
                                val d = JSONObject(op.getJSONObject("data").toString()).put("id", id).put("version", 1)
                                record(entity, id, d)
                                res.put("status", "applied").put("entity", d)
                            }
                        }
                        "update" -> {
                            val cur = entities[key]
                            if (cur == null) res.put("status", "rejected").put("code", "NOT_FOUND").put("entity", JSONObject.NULL)
                            else {
                                val d = JSONObject(cur.toString())
                                val patch = op.getJSONObject("data")
                                val conflicts = JSONArray()
                                patch.keys().forEach { k -> if (op.optLong("baseVersion") < cur.optLong("version")) conflicts.put(k) else d.put(k, patch.get(k)) }
                                if (conflicts.length() == 0) { d.put("version", cur.optLong("version") + 1); record(entity, id, d) }
                                res.put("status", if (conflicts.length() > 0) "merged" else "applied").put("entity", d)
                                if (conflicts.length() > 0) res.put("conflicts", conflicts)
                            }
                        }
                        "delete" -> { if (entities.containsKey(key)) record(entity, id, null); res.put("status", "applied").put("entity", JSONObject.NULL) }
                    }
                    results.put(res)
                }
                json(200, jsonOf("results" to results, "cursor" to journal.size))
            }
            path.startsWith("$h/changes") -> {
                val since = path.substringAfter("since=").toLong()
                if (resyncNext && since > 0) { resyncNext = false; return error(410, "RESYNC_REQUIRED") }
                val latest = linkedMapOf<String, JSONObject>()
                journal.filter { it.getLong("seq") > since }.forEach { latest.remove(it.getString("entity") + it.getString("id")); latest[it.getString("entity") + it.getString("id")] = it }
                json(200, jsonOf("cursor" to journal.size, "changes" to JSONArray(latest.values.toList())))
            }
            path == "$h/rates" -> json(200, JSONArray())
            path.startsWith("$h/budgets") -> json(200, JSONArray())
            path == "$h/accounts" -> json(200, JSONArray(entities.filterKeys { it.startsWith("account:") }.values.toList()))
            path == "$h/categories" -> json(200, JSONArray(entities.filterKeys { it.startsWith("category:") }.values.toList()))
            path.startsWith("$h/transactions") -> json(200, JSONArray())
            path.startsWith("$h/billing") -> json(200, JSONObject("""{"plan":"free","status":"none","currentPeriodEnd":null,"cancelAtPeriodEnd":false,"subscriptionId":null,
                "usage":{"members":1,"accounts":${entities.keys.count { it.startsWith("account:") }},"recurring":0,"assistantMessages":0},
                "limits":{"members":2,"accounts":$accountLimit,"recurring":2,"assistantMessages":null,"importRows":500}}"""))
            path.startsWith("$h/reports/cashflow") -> json(200, JSONObject("""{"baseCurrency":"USD","months":[{"month":"2026-03","income":0,"expense":1500,"net":-1500}]}"""))
            path.startsWith("$h/assistant/conversations") && r.method == "GET" && path.endsWith("conversations") -> json(200, JSONArray())
            path.startsWith("$h/assistant/conversations") && r.method == "POST" && path.endsWith("conversations") -> json(201, jsonOf("id" to "conv1", "createdAt" to "2026-12-03T00:00:00Z"))
            path == "$h/assistant/conversations/conv1/messages" -> MockResponse().setResponseCode(200).setHeader("Content-Type", "text/event-stream").setBody(
                "event: tool\ndata: {\"name\":\"list_accounts\",\"input\":{},\"isError\":false}\n\n" +
                    "event: delta\ndata: {\"text\":\"You have \"}\n\n" +
                    "event: delta\ndata: {\"text\":\"one account.\"}\n\n" +
                    "event: done\ndata: {\"message\":{\"id\":\"m2\",\"role\":\"assistant\",\"text\":\"You have one account.\",\"toolCalls\":[{\"name\":\"list_accounts\",\"input\":{},\"isError\":false}],\"pendingAction\":{\"id\":\"act1\",\"status\":\"pending\",\"input\":{}},\"stopReason\":\"end_turn\"}}\n\n",
            )
            path == "$h/assistant/conversations/conv1" -> json(200, JSONObject("""{"id":"conv1","messages":[
                {"id":"m1","role":"user","text":"How many accounts?","toolCalls":[],"pendingAction":null,"stopReason":null},
                {"id":"m2","role":"assistant","text":"You have one account.","toolCalls":[{"name":"list_accounts","input":{},"isError":false}],"pendingAction":{"id":"act1","status":"pending","input":{}},"stopReason":"end_turn"}]}"""))
            path.endsWith("/actions/act1/confirm") -> json(200, JSONObject("""{"status":"done","result":{}}"""))
            path.startsWith("$h/tax/ru/ndfl") -> json(200, JSONObject("""{"year":2026,"main":{"base":100000000,"tax":13000000,"parts":[]},"investment":{"base":0,"tax":0,"parts":[]},"total":13000000,"basis":["НК РФ ст. 224 п. 1","НК РФ ст. 224 п. 1.1","НК РФ ст. 52 п. 6"]}"""))
            else -> error(404, "NOT_FOUND")
        }
    }
}
