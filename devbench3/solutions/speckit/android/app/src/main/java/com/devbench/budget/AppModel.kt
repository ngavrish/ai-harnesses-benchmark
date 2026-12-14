package com.devbench.budget

import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import com.devbench.budget.core.Api
import com.devbench.budget.core.ApiException
import com.devbench.budget.core.LocalDb
import com.devbench.budget.core.Money
import com.devbench.budget.core.View
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.lng
import com.devbench.budget.core.objects
import com.devbench.budget.core.str
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

data class HouseholdInfo(val id: String, val name: String, val baseCurrency: String, val role: String, val timezone: String) {
    fun toJson(): JSONObject = jsonOf("id" to id, "name" to name, "baseCurrency" to baseCurrency, "role" to role, "timezone" to timezone)

    companion object {
        fun fromJson(o: JSONObject) = HouseholdInfo(
            o.optString("id"), o.optString("name"), o.optString("baseCurrency"), o.optString("role", "owner"),
            o.str("timezone") ?: "UTC",
        )
    }
}

class AppModel(app: Application) : ViewModel() {
    private val prefs = app.getSharedPreferences("budget", Context.MODE_PRIVATE)
    private val filesDir: File = app.filesDir
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    var serverUrl by mutableStateOf(prefs.getString("serverUrl", "http://127.0.0.1:8080") ?: "")
    var token by mutableStateOf(prefs.getString("token", null))
    var email by mutableStateOf(prefs.getString("email", "") ?: "")
    var households by mutableStateOf(loadHouseholds())
    var current by mutableStateOf<HouseholdInfo?>(null)
    var screen by mutableStateOf("accounts")
    var view by mutableStateOf(View())
    var pending by mutableIntStateOf(0)
    var syncStatus by mutableStateOf("offline")
    var conflict by mutableStateOf<String?>(null)
    var formError by mutableStateOf<String?>(null)
    var paywall by mutableStateOf<String?>(null)
    var billing by mutableStateOf<JSONObject?>(null)
    var busy by mutableStateOf(false)
    var budgetMonth by mutableStateOf(LocalDate.now().toString().substring(0, 7))
    /** Reference lists shared by several online screens (preloaded so that dropdowns are ready). */
    var entities by mutableStateOf<List<JSONObject>>(emptyList())
    var lawyers by mutableStateOf<List<JSONObject>>(emptyList())

    private val dbLock = Any()
    private var db: LocalDb? = null
    private val syncLock = ReentrantLock()
    @Volatile private var generation = 0
    @Volatile private var ws: WebSocket? = null
    @Volatile private var wsOpen = false
    @Volatile private var lastSyncAttempt = 0L
    @Volatile private var lastLocalChange = 0L
    private val syncRequested = AtomicBoolean(false)
    @Volatile private var alive = true

    /** Persists preferences synchronously; ignored after the model is cleared (stale background work). */
    private fun edit(block: (android.content.SharedPreferences.Editor) -> Unit) {
        if (!alive) return
        val e = prefs.edit()
        block(e)
        e.commit()
    }

    init {
        val cur = prefs.getString("current", null)
        if (token != null && cur != null) {
            try {
                openHousehold(HouseholdInfo.fromJson(JSONObject(cur)))
            } catch (e: Exception) {
                edit { it.remove("current") }
            }
        } else if (token != null) {
            refreshMe()
        }
    }

    fun api(): Api = Api(serverUrl, token)
    val hPath: String get() = "/api/households/${current?.id}"
    val isViewer: Boolean get() = current?.role == "viewer"
    val isOwner: Boolean get() = current?.role == "owner"

    // ------------------------------------------------------------------ errors

    fun handleError(e: Throwable) {
        when (e) {
            is ApiException -> {
                syncStatus = "online"
                formError = e.display
                if (e.code == "PLAN_LIMIT" || e.code == "PLAN_REQUIRED") paywall = paywallText(e.code, e.error?.str("limit"), e.error?.lng("max"))
            }
            is IOException -> {
                syncStatus = "offline"
                formError = "OFFLINE: server unreachable (${e.message ?: e.javaClass.simpleName})"
            }
            else -> formError = "ERROR: ${e.message ?: e.javaClass.simpleName}"
        }
    }

    fun paywallText(code: String, limit: String?, max: Long?): String {
        val what = limit ?: "assistant"
        val m = if (max != null) " (max $max)" else ""
        return if (code == "PLAN_REQUIRED") "Upgrade required: $what is not available on your plan ($code). Open Billing to upgrade."
        else "Plan limit reached: $what$m ($code). Open Billing to upgrade."
    }

    /** Runs an online-only request on IO; flushes the queue first so the server sees local changes. */
    fun <T> online(flush: Boolean = true, onError: ((Throwable) -> Unit)? = null, block: (Api) -> T, done: (T) -> Unit = {}) {
        scope.launch {
            busy = true
            try {
                if (flush && current != null && pending > 0) doSync()
                val r = block(api())
                syncStatus = "online"
                formError = null
                done(r)
            } catch (e: Throwable) {
                handleError(e)
                onError?.invoke(e)
            } finally {
                busy = false
            }
        }
    }

    // ------------------------------------------------------------------ auth & households

    fun login(url: String, mail: String, password: String, register: Boolean) {
        val u = Api.normalizeUrl(url)
        serverUrl = u
        edit { it.putString("serverUrl", u) }
        scope.launch {
            try {
                val a = Api(u, null)
                val path = if (register) "/api/auth/register" else "/api/auth/login"
                val r = a.obj("POST", path, jsonOf("email" to mail.trim(), "password" to password))
                val t = r.getString("token")
                val em = r.optJSONObject("user")?.optString("email") ?: mail
                edit { it.putString("token", t).putString("email", em) }
                email = em
                formError = null
                syncStatus = "online"
                try { loadMe(Api(u, t)) } catch (e: Exception) { /* list loads later */ }
                token = t
            } catch (e: Throwable) {
                handleError(e)
            }
        }
    }

    private fun loadMe(a: Api) {
        val me = a.obj("GET", "/api/me")
        val list = me.optJSONArray("households").objects().map { HouseholdInfo.fromJson(it) }
        households = list
        val hs = JSONArray(list.map { it.toJson() }).toString()
        edit { it.putString("households", hs) }
        current?.let { c -> list.firstOrNull { it.id == c.id }?.let { if (it != c) selectHousehold(it) } }
    }

    private fun loadHouseholds(): List<HouseholdInfo> = try {
        JSONArray(prefs.getString("households", "[]")).objects().map { HouseholdInfo.fromJson(it) }
    } catch (e: Exception) { emptyList() }

    fun refreshMe() {
        scope.launch {
            try {
                loadMe(api())
                syncStatus = "online"
            } catch (e: ApiException) {
                if (e.status == 401) formError = e.display
            } catch (e: Throwable) {
                syncStatus = "offline"
            }
        }
    }

    fun logout() {
        closeHousehold()
        households.forEach { File(filesDir, "hh-${it.id}.json").delete() }
        token = null
        households = emptyList()
        formError = null
        paywall = null
        edit { it.remove("token").remove("email").remove("current").remove("households") }
    }

    fun createHousehold(name: String, currency: String) {
        online(flush = false, block = { a ->
            val r = a.obj("POST", "/api/households", jsonOf("name" to name.trim(), "baseCurrency" to currency.trim().uppercase()))
            try { loadMe(a) } catch (e: Exception) { /* list refresh is best effort */ }
            HouseholdInfo.fromJson(r)
        }) { h -> openHousehold(households.firstOrNull { it.id == h.id } ?: h) }
    }

    private fun selectHousehold(h: HouseholdInfo) {
        current = h
        val cj = h.toJson().toString()
        edit { it.putString("current", cj) }
        publish()
    }

    fun openHousehold(h: HouseholdInfo) {
        closeHousehold()
        val loaded = synchronized(dbLock) {
            val f = File(filesDir, "hh-${h.id}.json")
            val d = try {
                if (f.exists()) LocalDb.fromJson(h.id, JSONObject(f.readText())) else LocalDb(h.id)
            } catch (e: Exception) { LocalDb(h.id) }
            db = d
            d
        }
        screen = "accounts"
        conflict = null
        paywall = null
        formError = null
        billing = null
        selectHousehold(h)
        val gen = ++generation
        loaded.let { publish() }
        startSession(gen)
    }

    fun closeHousehold() {
        generation++
        ws?.cancel()
        ws = null
        wsOpen = false
        current = null
        synchronized(dbLock) { db = null }
        edit { it.remove("current") }
        view = View()
        pending = 0
    }

    fun backToHouseholds() {
        closeHousehold()
        formError = null
        refreshMe()
    }

    // ------------------------------------------------------------------ local data

    private fun saveDb() {
        if (!alive) return
        val d = db ?: return
        val f = File(filesDir, "hh-${d.householdId}.json")
        val tmp = File(filesDir, "hh-${d.householdId}.json.tmp")
        tmp.writeText(d.toJson().toString())
        tmp.renameTo(f)
    }

    fun publish() {
        val (v, n) = synchronized(dbLock) {
            val d = db ?: return
            d.view(current?.baseCurrency ?: "USD") to d.queue.size
        }
        view = v
        pending = n
    }

    /** Applies a local (offline-capable) change. Returns false when refused. */
    fun mutate(block: LocalDb.() -> Unit): Boolean {
        if (isViewer) {
            formError = "FORBIDDEN: viewer cannot change data"
            return false
        }
        synchronized(dbLock) {
            val d = db ?: return false
            d.block()
            saveDb()
        }
        lastLocalChange = System.currentTimeMillis()
        formError = null
        publish()
        return true
    }

    fun localEntity(entity: String, id: String): JSONObject? = synchronized(dbLock) { db?.localEntity(entity, id) }

    // ------------------------------------------------------------------ sync

    fun requestSync() {
        if (!syncRequested.compareAndSet(false, true)) return
        scope.launch {
            syncRequested.set(false)
            doSync()
        }
    }

    fun syncNow() {
        scope.launch {
            busy = true
            try { doSync(manual = true) } finally { busy = false }
        }
    }

    /** Push queue, then pull changes. Blocking; call on a background thread. */
    fun doSync(manual: Boolean = false) {
        syncLock.withLock {
            val h = current ?: return
            val gen = generation
            val a = api()
            lastSyncAttempt = System.currentTimeMillis()
            val notes = mutableListOf<String>()
            try {
                while (true) {
                    val d = synchronized(dbLock) { db } ?: return
                    if (gen != generation) return
                    val ops = synchronized(dbLock) {
                        val o = d.queue.take(500).toList()
                        o.forEach { it.sent = true }
                        if (o.isNotEmpty()) saveDb()
                        o
                    }
                    if (ops.isEmpty()) break
                    val body = jsonOf("clientId" to d.clientId, "ops" to JSONArray(ops.map { it.toJson() }))
                    val res = a.obj("POST", "/api/households/${h.id}/sync", body)
                    synchronized(dbLock) {
                        if (db !== d) return
                        for (r in res.optJSONArray("results").objects()) {
                            val opId = r.optString("opId")
                            val op = ops.firstOrNull { it.opId == opId } ?: continue
                            d.queue.removeAll { it.opId == opId }
                            val ent = r.optJSONObject("entity")
                            if (ent != null) d.putServer(op.entity, op.id, ent) else d.removeServer(op.entity, op.id)
                            when (r.optString("status")) {
                                "merged" -> notes.add("${op.entity} ${op.action} merged (conflicts: ${r.optJSONArray("conflicts")?.join(", ") ?: ""})")
                                "rejected" -> {
                                    val code = r.optString("code", "REJECTED")
                                    notes.add("${op.entity} ${op.action} rejected: $code")
                                    if (code == "PLAN_LIMIT" || code == "PLAN_REQUIRED") {
                                        val limit = r.optJSONObject("error")?.str("limit") ?: r.str("limit") ?: when (op.entity) {
                                            "account" -> "accounts"
                                            "recurring" -> "recurring"
                                            else -> op.entity
                                        }
                                        paywall = paywallText(code, limit, r.lng("max"))
                                    }
                                }
                            }
                        }
                        saveDb()
                    }
                    publish()
                    if (ops.size < 500) break
                }
                pull(a, h.id, gen)
                syncStatus = "online"
                if (notes.isNotEmpty()) conflict = "Sync conflict: " + notes.joinToString("; ")
                if (manual) formError = null
            } catch (e: ApiException) {
                syncStatus = "online"
                if (manual || e.status == 401) formError = e.display
            } catch (e: IOException) {
                syncStatus = "offline"
            } catch (e: Exception) {
                if (manual) formError = "ERROR: ${e.message}"
            }
        }
    }

    private fun pull(a: Api, hid: String, gen: Int) {
        val since = synchronized(dbLock) { db?.cursor ?: return }
        var full = since == 0L
        val hp = "/api/households/$hid"
        val resp = try {
            a.obj("GET", "$hp/changes?since=$since")
        } catch (e: ApiException) {
            if (e.status == 410 || e.code == "RESYNC_REQUIRED") {
                full = true
                a.obj("GET", "$hp/changes?since=0")
            } else throw e
        }
        var rankIds: List<String>? = null
        if (full) {
            rankIds = try {
                a.arr("GET", "$hp/accounts").objects().map { it.optString("id") } +
                    a.arr("GET", "$hp/categories").objects().map { it.optString("id") } +
                    a.arr("GET", "$hp/transactions?limit=1000").objects().map { it.optString("id") }.reversed()
            } catch (e: ApiException) { null }
        }
        val rates = try { LocalDb.parseRates(a.arr("GET", "$hp/rates")) } catch (e: ApiException) { null }
        val month = budgetMonth
        val sb = try { a.arr("GET", "$hp/budgets?month=$month").objects() } catch (e: ApiException) { null }
        synchronized(dbLock) {
            val d = db ?: return
            if (gen != generation || d.householdId != hid) return
            if (full) d.resetServer()
            resp.optJSONArray("changes").objects().forEach { d.applyChange(it) }
            d.cursor = resp.optLong("cursor", d.cursor)
            rankIds?.let { d.reRank(it) }
            rates?.let { d.rates = it }
            sb?.forEach { d.serverBudgets[it.optString("id")] = it }
            saveDb()
        }
        publish()
    }

    /** Reloads shared reference lists (entities, lawyers); silent on errors. */
    fun refreshRefs() {
        val h = current ?: return
        scope.launch {
            try {
                val a = api()
                val e = a.arr("GET", "/api/households/${h.id}/entities").objects()
                if (current?.id == h.id) entities = e
                if (lawyers.isEmpty()) {
                    val l = a.arr("GET", "/api/households/${h.id}/legal/lawyers").objects()
                    if (current?.id == h.id) lawyers = l
                }
            } catch (e: Exception) { /* optional */ }
        }
    }

    private fun startSession(gen: Int) {
        entities = emptyList()
        lawyers = emptyList()
        refreshRefs()
        requestSync()
        refreshBilling()
        refreshMe()
        connectLive(gen)
        scope.launch {
            var lastPoll = System.currentTimeMillis()
            while (isActive && gen == generation) {
                delay(1000)
                if (gen != generation) break
                val now = System.currentTimeMillis()
                val n = pending
                if (n > 0 && ((now - lastSyncAttempt >= 5000 && now - lastLocalChange >= 1500) || now - lastSyncAttempt >= 9000)) {
                    doSync()
                    lastPoll = now
                } else if (!wsOpen && now - lastPoll >= 3000) {
                    lastPoll = now
                    doSync()
                }
            }
        }
    }

    private fun connectLive(gen: Int) {
        if (gen != generation) return
        val h = current ?: return
        val t = token ?: return
        val scheduled = AtomicBoolean(false)
        fun reconnect() {
            if (gen == generation) wsOpen = false
            if (!scheduled.compareAndSet(false, true)) return
            scope.launch {
                delay(1000)
                connectLive(gen)
            }
        }
        try {
            ws = api().webSocket("/api/households/${h.id}/live?token=${Api.enc(t)}", object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    if (gen != generation) { webSocket.cancel(); return }
                    wsOpen = true
                    requestSync()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    if (gen != generation) { webSocket.cancel(); return }
                    val o = try { JSONObject(text) } catch (e: Exception) { return }
                    when (o.optString("type")) {
                        "changes" -> requestSync()
                        "billing" -> refreshBilling()
                    }
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(1000, null)
                    reconnect()
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = reconnect()
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = reconnect()
            })
        } catch (e: Exception) {
            reconnect()
        }
    }

    fun refreshBilling(refresh: Boolean = false) {
        val h = current ?: return
        scope.launch {
            try {
                val b = api().obj("GET", "/api/households/${h.id}/billing" + if (refresh) "?refresh=true" else "")
                if (current?.id == h.id) billing = b
            } catch (e: Throwable) {
                if (refresh) {
                    try {
                        val b = api().obj("GET", "/api/households/${h.id}/billing")
                        if (current?.id == h.id) billing = b
                    } catch (e2: Throwable) { /* ignore */ }
                }
            }
        }
    }

    fun onResume() {
        if (current != null) refreshBilling(refresh = true)
    }

    // ------------------------------------------------------------------ domain actions (offline-first)

    fun addAccount(name: String, currency: String, opening: String): Boolean {
        if (name.isBlank()) { formError = "VALIDATION: name required"; return false }
        val cur = currency.trim().uppercase().ifEmpty { current?.baseCurrency ?: "" }
        if (!Regex("^[A-Z]{3}$").matches(cur)) { formError = "VALIDATION: invalid currency"; return false }
        val ob = if (opening.isBlank()) 0L else Money.parse(opening, allowNegative = true)
            ?: run { formError = "VALIDATION: invalid amount"; return false }
        val id = UUID.randomUUID().toString()
        return mutate { enqueue("account", "create", id, jsonOf("name" to name.trim(), "currency" to cur, "openingBalance" to ob)) }
    }

    fun deleteEntity(entity: String, id: String): Boolean = mutate { enqueue(entity, "delete", id, null) }

    fun addCategory(name: String, kind: String): Boolean {
        if (name.isBlank()) { formError = "VALIDATION: name required"; return false }
        val id = UUID.randomUUID().toString()
        return mutate { enqueue("category", "create", id, jsonOf("name" to name.trim(), "kind" to kind)) }
    }

    /** Saves a transaction (create when [editId] is null). [data] holds all fields. */
    fun saveTransaction(editId: String?, data: JSONObject): Boolean {
        if (editId == null) {
            val id = UUID.randomUUID().toString()
            return mutate { enqueue("transaction", "create", id, data) }
        }
        val cur = localEntity("transaction", editId) ?: run { formError = "NOT_FOUND: transaction"; return false }
        val patch = JSONObject()
        for (k in data.keys()) {
            if (k == "type") continue
            val nv = data.get(k)
            val ov = if (cur.has(k)) cur.get(k) else JSONObject.NULL
            if (nv.toString() != ov.toString()) patch.put(k, nv)
        }
        if (patch.length() == 0) { formError = null; return true }
        return mutate { enqueue("transaction", "update", editId, patch) }
    }

    fun saveBudget(month: String, categoryId: String?, limitText: String, rollover: Boolean): Boolean {
        if (!Regex("^\\d{4}-(0[1-9]|1[0-2])$").matches(month.trim())) { formError = "VALIDATION: month must be YYYY-MM"; return false }
        if (categoryId == null) { formError = "VALIDATION: category required"; return false }
        val limit = Money.parse(limitText) ?: run { formError = "VALIDATION: invalid amount"; return false }
        if (limit <= 0) { formError = "VALIDATION: limit must be > 0"; return false }
        val m = month.trim()
        val id = "$m:$categoryId"
        val existing = localEntity("budget", id)
        return mutate {
            if (existing != null) enqueue("budget", "update", id, jsonOf("limit" to limit, "rollover" to rollover))
            else enqueue("budget", "create", id, jsonOf("month" to m, "categoryId" to categoryId, "limit" to limit, "rollover" to rollover))
        }
    }

    override fun onCleared() {
        alive = false
        generation++
        ws?.cancel()
        scope.cancel()
        super.onCleared()
    }
}
