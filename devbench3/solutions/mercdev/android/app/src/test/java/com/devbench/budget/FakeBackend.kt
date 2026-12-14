package com.devbench.budget

import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONArray
import org.json.JSONObject

/** Minimal in-memory server speaking the Family Budget sync protocol for UI tests. */
class FakeBackend {
    private val server = MockWebServer()
    val url get() = server.url("/").toString().trimEnd('/')
    private var seq = 0L
    private val ents = KINDS.associateWith { linkedMapOf<String, JSONObject>() }
    private val log = mutableListOf<Triple<Long, String, String>>()
    val households = JSONArray()
    @Volatile var online = true

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                if (!online) return MockResponse().setSocketPolicy(okhttp3.mockwebserver.SocketPolicy.DISCONNECT_AT_START)
                val u = request.requestUrl!!
                val (status, resp) = synchronized(this@FakeBackend) { handle(request.method!!, u.encodedPath, u.encodedQuery, request.body.readUtf8()) }
                return MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(resp)
            }
        }
        server.start()
    }

    fun stop() = server.shutdown()

    private fun put(kind: String, id: String, data: JSONObject?) {
        seq++
        if (data == null) ents[kind]!!.remove(id) else ents[kind]!![id] = data
        log.removeAll { it.second == kind && it.third == id }
        log.add(Triple(seq, kind, id))
    }

    private fun handle(method: String, path: String, query: String?, body: String): Pair<Int, String> {
        val b = if (body.isBlank()) JSONObject() else JSONObject(body)
        when {
            path.startsWith("/api/auth/") -> return 200 to JSONObject().put("user", JSONObject().put("id", "u1").put("email", b.optString("email"))).put("token", "tok").toString()
            path == "/api/me" -> return 200 to JSONObject().put("user", JSONObject().put("id", "u1").put("email", "a@b.c")).put("households", households).toString()
            path == "/api/households" -> {
                val h = JSONObject().put("id", "h${households.length() + 1}").put("name", b.getString("name")).put("baseCurrency", b.getString("baseCurrency")).put("role", "owner")
                households.put(h)
                return 201 to h.toString()
            }
        }
        val sub = path.substringAfter("/api/households/").substringAfter("/", "")
        return when (sub) {
            "sync" -> {
                val results = JSONArray()
                for (op in b.getJSONArray("ops").objects()) {
                    val kind = op.getString("entity")
                    val id = op.getString("id")
                    if (op.getString("action") == "delete") put(kind, id, null)
                    else {
                        val cur = ents[kind]!![id] ?: JSONObject()
                        val d = op.getJSONObject("data")
                        for (k in d.keys()) cur.put(k, d.get(k))
                        cur.put("id", id).put("version", cur.optInt("version") + 1)
                        if (kind == "account") cur.put("balance", cur.optLong("openingBalance"))
                        put(kind, id, cur)
                    }
                    results.put(JSONObject().put("opId", op.getString("opId")).put("status", "applied").put("entity", ents[kind]!![id] ?: JSONObject.NULL))
                }
                200 to JSONObject().put("results", results).put("cursor", seq).toString()
            }
            "changes" -> {
                val since = query?.substringAfter("since=")?.toLongOrNull() ?: 0
                val ch = JSONArray()
                log.filter { it.first > since }.forEach { (s, k, id) ->
                    val d = ents[k]!![id]
                    ch.put(JSONObject().put("seq", s).put("entity", k).put("id", id).put("deleted", d == null).put("data", d ?: JSONObject.NULL))
                }
                200 to JSONObject().put("cursor", seq).put("changes", ch).toString()
            }
            "accounts" -> 200 to JSONArray(ents["account"]!!.values.toList()).toString()
            "categories" -> 200 to JSONArray(ents["category"]!!.values.toList()).toString()
            "transactions" -> 200 to JSONArray(ents["transaction"]!!.values.toList()).toString()
            "recurring", "rates" -> 200 to "[]"
            "reports/cashflow" -> 200 to """{"baseCurrency":"USD","months":[{"month":"2026-03","income":1000,"expense":250,"net":750}]}"""
            else -> 200 to "{}"
        }
    }
}
