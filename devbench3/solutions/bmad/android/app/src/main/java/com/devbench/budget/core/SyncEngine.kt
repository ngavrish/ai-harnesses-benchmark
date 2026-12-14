package com.devbench.budget.core

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject

interface SyncListener {
    /** Local data changed (server state or queue) — rebuild the view. */
    fun onDataChanged()

    /** Result of the last attempt to reach the server. */
    fun onStatus(online: Boolean)

    /** Some ops were merged/rejected. */
    fun onConflict(text: String)

    /** A PLAN_LIMIT / PLAN_REQUIRED rejection. */
    fun onPaywall(text: String)

    /** Live `billing` notification. */
    fun onBilling() {}
}

/** Push/pull sync (SPEC §8), auto-sync ticker and live WebSocket for one open household. */
class SyncEngine(
    val data: HouseholdData,
    private val store: Store,
    private val clientId: String,
    private val apiProvider: () -> Api?,
    private val listener: SyncListener,
    private val tickMillis: Long = 3000,
) {
    private val mutex = Mutex()
    private val requests = Channel<Unit>(Channel.CONFLATED)
    private var jobs = ArrayList<Job>()
    private var scope: CoroutineScope? = null

    @Volatile private var liveGen = 0

    @Volatile private var socket: WebSocket? = null

    @Volatile private var metaLoaded = false
    private val h get() = "/api/households/" + data.id

    // ---------------------------------------------------------------- background
    fun start(scope: CoroutineScope) {
        this.scope = scope
        jobs.add(
            scope.launch(Dispatchers.IO) {
                for (r in requests) {
                    try {
                        sync()
                    } catch (_: Exception) {
                    }
                }
            },
        )
        jobs.add(
            scope.launch(Dispatchers.Default) {
                while (isActive) {
                    delay(tickMillis)
                    val pending = synchronized(data) { data.queue.isNotEmpty() }
                    if (pending) requestSync()
                }
            },
        )
        requestSync()
        startLive()
    }

    fun stop() {
        liveGen++
        socket?.close(1000, "bye")
        socket = null
        jobs.forEach { it.cancel() }
        jobs.clear()
        requests.close()
        scope = null
    }

    fun requestSync() {
        requests.trySend(Unit)
    }

    private fun startLive() {
        val gen = ++liveGen
        connect(gen)
    }

    private fun connect(gen: Int) {
        if (gen != liveGen) return
        val api = apiProvider() ?: return
        val token = api.token ?: return
        val url = api.wsUrl(h + "/live?token=" + Api.enc(token))
        val req = try {
            Request.Builder().url(url).build()
        } catch (_: Exception) {
            return
        }
        socket = Api.wsClient.newWebSocket(
            req,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    if (gen != liveGen) {
                        webSocket.close(1000, null)
                        return
                    }
                    requestSync()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    if (gen != liveGen) return
                    val type = try {
                        JSONObject(text).optString("type")
                    } catch (_: Exception) {
                        ""
                    }
                    when (type) {
                        "changes" -> requestSync()
                        "billing" -> listener.onBilling()
                    }
                }

                private val reconnecting = java.util.concurrent.atomic.AtomicBoolean(false)

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    // answer the server's close frame so the socket completes, then reconnect
                    webSocket.close(1000, null)
                    reconnect()
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = reconnect()

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = reconnect()

                private fun reconnect() {
                    if (gen != liveGen) return
                    if (!reconnecting.compareAndSet(false, true)) return
                    val s = scope ?: return
                    s.launch(Dispatchers.IO) {
                        delay(1000)
                        connect(gen)
                    }
                }
            },
        )
    }

    // ---------------------------------------------------------------- sync
    /** One full sync round: push the queue, then pull. Returns true when the server was reachable. */
    suspend fun sync(): Boolean = mutex.withLock {
        val api = apiProvider() ?: return false
        try {
            if (!metaLoaded) loadMeta(api)
            push(api)
            pull(api)
            try {
                loadRates(api)
            } catch (e: ApiException) {
                if (e.isNetwork) throw e
            }
            listener.onStatus(true)
            true
        } catch (e: ApiException) {
            synchronized(data) {
                data.queue.forEach { it.inFlight = false }
                Queue.compact(data)
            }
            store.save(data)
            listener.onDataChanged()
            listener.onStatus(!e.isNetwork)
            !e.isNetwork
        }
    }

    private fun loadMeta(api: Api) {
        try {
            val o = api.getObj(h)
            synchronized(data) {
                o.optString("baseCurrency").takeIf { it.isNotEmpty() }?.let { data.baseCurrency = it }
                o.optString("role").takeIf { it.isNotEmpty() }?.let { data.role = it }
                o.optString("timezone").takeIf { it.isNotEmpty() }?.let { data.timezone = it }
                o.optString("name").takeIf { it.isNotEmpty() }?.let { data.name = it }
            }
            metaLoaded = true
        } catch (e: ApiException) {
            if (e.isNetwork) throw e
        }
    }

    private fun push(api: Api) {
        val batch = synchronized(data) {
            data.queue.take(500).onEach { it.inFlight = true }.also { Queue.resolveBaseVersions(data, it) }
        }
        if (batch.isEmpty()) return
        store.save(data)
        val ops = JSONArray()
        batch.forEach { ops.put(it.toWire()) }
        val resp: JSONObject = try {
            api.postObj("$h/sync", JSONObject().put("clientId", clientId).put("ops", ops))
        } catch (e: ApiException) {
            synchronized(data) { batch.forEach { it.inFlight = false } }
            store.save(data)
            throw e
        }
        val results = resp.optJSONArray("results") ?: JSONArray()
        val byOp = HashMap<String, JSONObject>()
        for (i in 0 until results.length()) results.optJSONObject(i)?.let { byOp[it.optString("opId")] = it }
        val conflicts = ArrayList<String>()
        var paywall: String? = null
        synchronized(data) {
            for (op in batch) {
                val r = byOp[op.opId]
                if (r == null) {
                    op.inFlight = false
                    continue
                }
                val status = r.optString("status")
                val m = data.map(op.entity)
                val ent = r.optJSONObject("entity")
                if (ent != null) {
                    m[op.id] = ent
                    data.touchOrder(op.id)
                } else if (status != "rejected" || op.action != "create") {
                    m.remove(op.id)
                }
                when (status) {
                    "merged" -> {
                        val fields = r.optJSONArray("conflicts")
                        val names = if (fields == null) "" else (0 until fields.length()).joinToString(",") { fields.optString(it) }
                        conflicts.add("Conflict: ${op.entity} ${op.id} merged fields $names")
                    }
                    "rejected" -> {
                        val code = r.optString("code", "REJECTED")
                        conflicts.add("Conflict: ${op.entity} ${op.id} rejected $code")
                        if (code == "PLAN_LIMIT" || code == "PLAN_REQUIRED") {
                            val limit = r.optString("limit").takeIf { it.isNotEmpty() }
                                ?: when (op.entity) {
                                    "account" -> "accounts"
                                    "recurring" -> "recurring"
                                    else -> code
                                }
                            paywall = "Upgrade required: plan limit '$limit' reached ($code)"
                        }
                    }
                }
                data.queue.remove(op)
            }
        }
        store.save(data)
        listener.onDataChanged()
        if (conflicts.isNotEmpty()) listener.onConflict(conflicts.joinToString("\n"))
        paywall?.let { listener.onPaywall(it) }
    }

    /** Pull `GET H/changes?since=cursor`; on 410 drop the server state and pull from 0. */
    fun pull(api: Api) {
        val since = synchronized(data) { data.cursor }
        var full = since == 0L
        val resp = try {
            api.getObj("$h/changes?since=$since")
        } catch (e: ApiException) {
            if (e.status == 410 || e.code == "RESYNC_REQUIRED") {
                full = true
                val r = api.getObj("$h/changes?since=0")
                synchronized(data) { data.clearServer() }
                r
            } else {
                throw e
            }
        }
        val changes = resp.optJSONArray("changes") ?: JSONArray()
        synchronized(data) {
            for (i in 0 until changes.length()) {
                val c = changes.optJSONObject(i) ?: continue
                val entity = c.optString("entity")
                if (entity !in SYNC_ENTITIES) continue
                val id = c.optString("id")
                val d = c.optJSONObject("data")
                if (c.optBoolean("deleted", false) || d == null) {
                    data.map(entity).remove(id)
                } else {
                    data.map(entity)[id] = d
                    data.touchOrder(id)
                }
            }
            if (resp.has("cursor")) data.cursor = resp.optLong("cursor", data.cursor)
        }
        if (full && changes.length() > 0) fixOrder(api)
        store.save(data)
        listener.onDataChanged()
    }

    /** After a full pull, take creation order from the server lists (best effort). */
    private fun fixOrder(api: Api) {
        try {
            val lists = listOf("$h/accounts" to false, "$h/categories" to false, "$h/transactions?limit=1000" to true)
            for ((path, reversed) in lists) {
                val arr = api.getArr(path)
                val ids = (0 until arr.length()).mapNotNull { arr.optJSONObject(it)?.optString("id") }
                synchronized(data) {
                    for (id in if (reversed) ids.reversed() else ids) data.order[id] = ++data.orderSeq
                }
            }
        } catch (_: ApiException) {
        }
    }

    private fun loadRates(api: Api) {
        val arr = api.getArr("$h/rates")
        val list = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
            .map { Rate(it.optString("currency"), it.optString("date"), it.optString("rate")) }
        synchronized(data) { data.rates = list }
    }
}
