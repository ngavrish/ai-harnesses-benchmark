package com.devbench.budget

import com.devbench.budget.data.Op
import com.devbench.budget.data.jobj
import com.devbench.budget.data.objs
import com.devbench.budget.data.parseJson
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.Executors

/** Tiny HTTP emulation of the budget server, enough for client UI tests. */
class FakeHttpServer(port: Int = 0) {
    private val socket = ServerSocket().apply { reuseAddress = true; bind(java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), port)) }
    private val pool = Executors.newFixedThreadPool(4)
    @Volatile private var running = true
    val port: Int get() = socket.localPort
    val url: String get() = "http://127.0.0.1:$port"
    val households = LinkedHashMap<String, JsonObject>()
    val sync = HashMap<String, FakeServer>()
    var accountLimit = Int.MAX_VALUE
    var checkoutUrl = "https://paybill.example/checkout/1"
    val requests = java.util.Collections.synchronizedList(ArrayList<String>())

    class HttpExchange(val method: String, val path: String, val query: String, val body: String, val sock: Socket)

    init {
        Thread {
            while (running) {
                val c = try { socket.accept() } catch (_: Exception) { break }
                pool.execute { serve(c) }
            }
        }.apply { isDaemon = true }.start()
    }

    fun stop() {
        running = false
        runCatching { socket.close() }
        pool.shutdownNow()
    }

    private fun readLine(inp: InputStream): String {
        val b = ByteArrayOutputStream()
        while (true) {
            val ch = inp.read()
            if (ch < 0 || ch == '\n'.code) break
            if (ch != '\r'.code) b.write(ch)
        }
        return b.toString("UTF-8")
    }

    private fun serve(c: Socket) {
        c.use { sock ->
            try {
                val inp = sock.getInputStream()
                val reqLine = readLine(inp)
                if (reqLine.isEmpty()) return
                val parts = reqLine.split(" ")
                var len = 0
                while (true) {
                    val h = readLine(inp)
                    if (h.isEmpty()) break
                    if (h.lowercase().startsWith("content-length:")) len = h.substringAfter(":").trim().toInt()
                }
                val buf = ByteArray(len)
                var off = 0
                while (off < len) { val n = inp.read(buf, off, len - off); if (n < 0) break; off += n }
                val target = parts[1]
                val ex = HttpExchange(parts[0], target.substringBefore("?"), target.substringAfter("?", ""), buf.decodeToString(), sock)
                if (!running) return
                runCatching { handle(ex) }.onFailure { send(ex, 500, jobj("error" to mapOf("code" to "INTERNAL", "message" to it.toString()))) }
            } catch (_: Exception) {
            }
        }
    }

    private fun send(ex: HttpExchange, status: Int, body: JsonElement?) {
        val bytes = body?.toString()?.toByteArray() ?: ByteArray(0)
        val head = "HTTP/1.1 $status X\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
        val out = ex.sock.getOutputStream()
        out.write(head.toByteArray())
        out.write(bytes)
        out.flush()
    }

    private fun err(ex: HttpExchange, status: Int, code: String, extra: Map<String, Any?> = emptyMap()) =
        send(ex, status, jobj("error" to (mapOf("code" to code, "message" to code) + extra)))

    @Synchronized
    private fun handle(ex: HttpExchange) {
        val path = ex.path
        val query = ex.query
        val method = ex.method
        requests.add("$method $path")
        val text = ex.body
        val body = if (text.isBlank()) JsonObject(emptyMap()) else parseJson(text) as JsonObject
        when {
            path == "/api/auth/register" || path == "/api/auth/login" ->
                send(ex, if (path.endsWith("register")) 201 else 200, jobj("user" to mapOf("id" to "u1", "email" to body.str("email")), "token" to "tok"))
            path == "/api/me" -> send(ex, 200, jobj("user" to mapOf("id" to "u1", "email" to "a@b.c"), "households" to households.values.toList()))
            path == "/api/households" && method == "POST" -> {
                val id = UUID.randomUUID().toString()
                val h = jobj("id" to id, "name" to body.str("name"), "baseCurrency" to body.str("baseCurrency"), "role" to "owner")
                households[id] = h
                sync[id] = FakeServer()
                send(ex, 201, h)
            }
            else -> {
                val m = Regex("^/api/households/([^/]+)(/.*)?$").matchEntire(path) ?: return err(ex, 404, "NOT_FOUND")
                val hid = m.groupValues[1]
                val rest = m.groupValues[2]
                val fs = sync[hid] ?: return err(ex, 404, "NOT_FOUND")
                when {
                    rest == "/sync" -> {
                        val ops = body.objs("ops").map { Op.fromJson(it) }
                        fs.rejectCodeFor = { op ->
                            if (op.entity == "account" && op.action == "create" &&
                                fs.entities.count { it.key.startsWith("account:") && !it.value.second } >= accountLimit
                            ) "PLAN_LIMIT" else null
                        }
                        val r = fs.push(body.str("clientId") ?: "", ops)
                        send(ex, 200, jobj("results" to r.results.map { res ->
                            mapOf("opId" to res.opId, "status" to res.status, "code" to res.code, "conflicts" to res.conflicts, "entity" to res.entity)
                        }, "cursor" to r.cursor))
                    }
                    rest == "/changes" -> {
                        val since = Regex("since=(\\d+)").find(query)?.groupValues?.get(1)?.toLong() ?: 0
                        val p = fs.pull(since)
                        send(ex, 200, jobj("cursor" to p.cursor, "changes" to p.changes.map {
                            mapOf("seq" to it.seq, "entity" to it.entity, "id" to it.id, "deleted" to it.deleted, "data" to it.data)
                        }))
                    }
                    rest == "/rates" -> send(ex, 200, JsonArray(emptyList()))
                    rest == "/budgets" -> send(ex, 200, JsonArray(emptyList()))
                    rest == "/billing" -> send(ex, 200, jobj(
                        "plan" to "free", "status" to "none", "currentPeriodEnd" to null, "cancelAtPeriodEnd" to false, "subscriptionId" to null,
                        "usage" to mapOf("members" to 1, "accounts" to 0, "recurring" to 0, "assistantMessages" to 0),
                        "limits" to mapOf("members" to 2, "accounts" to 5, "recurring" to 2, "assistantMessages" to 0, "importRows" to 500),
                    ))
                    rest == "/billing/checkout" -> send(ex, 200, jobj("url" to checkoutUrl))
                    rest == "/reports/cashflow" -> send(ex, 200, jobj("baseCurrency" to "USD", "months" to listOf(mapOf("month" to "2026-01", "income" to 1000, "expense" to 250, "net" to 750))))
                    rest == "/assistant/conversations" && method == "GET" -> send(ex, 200, JsonArray(emptyList()))
                    rest == "/assistant/conversations" -> err(ex, 402, "PLAN_REQUIRED")
                    rest.isEmpty() -> send(ex, 200, households[hid])
                    else -> err(ex, 404, "NOT_FOUND")
                }
            }
        }
    }
}
