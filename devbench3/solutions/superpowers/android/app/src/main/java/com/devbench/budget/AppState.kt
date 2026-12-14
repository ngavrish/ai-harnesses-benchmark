package com.devbench.budget

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.devbench.budget.data.Api
import com.devbench.budget.data.ApiException
import com.devbench.budget.data.HttpTransport
import com.devbench.budget.data.NetworkException
import com.devbench.budget.data.Rate
import com.devbench.budget.data.SyncEngine
import com.devbench.budget.data.SyncReport
import com.devbench.budget.data.asArr
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.obj
import com.devbench.budget.data.objs
import com.devbench.budget.data.parseJson
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.io.File
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Holds all UI-visible state; owned by MainActivity. Background work runs on executors, results are posted to main. */
class AppState(private val ctx: Context) {
    private val prefs = ctx.getSharedPreferences("budget", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val io: ExecutorService = Executors.newCachedThreadPool()
    private val syncExec: ExecutorService = Executors.newSingleThreadExecutor()
    private val sched: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val closed = AtomicBoolean(false)

    var serverUrl by mutableStateOf(prefs.getString("serverUrl", null) ?: "")
    var token by mutableStateOf(prefs.getString("token", null))
        private set
    var email by mutableStateOf(prefs.getString("email", null) ?: "")
        private set
    var households by mutableStateOf(loadHouseholds())
        private set
    var current by mutableStateOf(prefs.getString("current", null)?.let { runCatching { parseJson(it) as JsonObject }.getOrNull() })
        private set
    var screen by mutableStateOf("accounts")
    var formError by mutableStateOf<String?>(null)
    var paywall by mutableStateOf<String?>(null)
    var online by mutableStateOf(true)
    var pending by mutableIntStateOf(0)
    var conflict by mutableStateOf<String?>(null)
    /** Bumped whenever local data changes; composables read it to recompose. */
    var dataVersion by mutableIntStateOf(0)
    var busy by mutableIntStateOf(0)

    val api = Api({ serverUrl }, { token })
    var engine: SyncEngine? = null
        private set
    var rates: List<Rate> = emptyList()
        private set

    /** Set by the activity: opens an external URL. */
    var openUrl: (String) -> Unit = {}

    private val clientId: String = prefs.getString("clientId", null) ?: UUID.randomUUID().toString().also {
        prefs.edit().putString("clientId", it).commit()
    }

    @Volatile private var socket: WebSocket? = null
    @Volatile private var socketHid: String? = null
    private val syncRunning = AtomicBoolean(false)
    private val syncAgain = AtomicBoolean(false)

    val hid: String? get() = current?.str("id")
    val role: String get() = current?.str("role") ?: "viewer"
    val canEdit: Boolean get() = role == "owner" || role == "editor"
    val isOwner: Boolean get() = role == "owner"
    val baseCurrency: String get() = current?.str("baseCurrency") ?: "USD"

    init {
        sched.scheduleWithFixedDelay({
            val e = engine
            if (!closed.get() && current != null && e != null && e.pendingCount() > 0) requestSync()
        }, 3, 3, TimeUnit.SECONDS)
        current?.let { openHousehold(it, save = false) }
    }

    fun ui(block: () -> Unit) {
        if (closed.get()) return
        if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post { if (!closed.get()) block() }
    }

    // ---------- generic background helper ----------

    fun <T> bg(work: () -> T, onError: ((Exception) -> Unit)? = null, onOk: (T) -> Unit) {
        busy++
        io.execute {
            try {
                val r = work()
                ui { busy--; online = true; formError = null; onOk(r) }
            } catch (e: Exception) {
                ui {
                    busy--
                    if (onError != null) onError(e)
                    showError(e)
                }
            }
        }
    }

    /** Background call that never touches form-error (best-effort refreshes). */
    fun <T> bgQuiet(work: () -> T, onOk: (T) -> Unit) {
        io.execute {
            try {
                val r = work()
                ui { onOk(r) }
            } catch (_: Exception) {
            }
        }
    }

    fun showError(e: Exception) {
        when (e) {
            is NetworkException -> { online = false; formError = "offline: server unreachable" }
            is ApiException -> {
                online = true
                formError = "${e.code}: ${e.message}"
                if (e.code == "PLAN_LIMIT" || e.code == "PLAN_REQUIRED") {
                    paywall = paywallText(e.code, e.error?.str("limit"), e.error?.long("max"), null)
                }
            }
            else -> formError = "ERROR: ${e.message}"
        }
    }

    private fun paywallText(code: String, limit: String?, max: Long?, entity: String?): String {
        val name = limit ?: when (entity) {
            "account" -> "accounts"
            "recurring" -> "recurring"
            null -> if (code == "PLAN_REQUIRED") "assistant" else "accounts"
            else -> entity
        }
        val maxText = if (max != null) " (max $max)" else ""
        return if (code == "PLAN_REQUIRED") "Upgrade required: $name is not available on your plan ($code)"
        else "Plan limit reached: $name$maxText. Upgrade your plan ($code)"
    }

    // ---------- auth ----------

    fun auth(register: Boolean, mail: String, password: String) {
        serverUrl = serverUrl.trim()
        if (serverUrl.isEmpty()) { formError = "VALIDATION: server URL is required"; return }
        if (!serverUrl.contains("://")) serverUrl = "http://$serverUrl"
        prefs.edit().putString("serverUrl", serverUrl).commit()
        formError = null
        bg({
            val path = if (register) "/api/auth/register" else "/api/auth/login"
            val r = api.call("POST", path, jobj("email" to mail, "password" to password)) as JsonObject
            r
        }) { r ->
            token = r.str("token")
            email = r.obj("user")?.str("email") ?: mail
            prefs.edit().putString("token", token).putString("email", email).commit()
            refreshMe()
        }
    }

    fun refreshMe() {
        if (token == null) return
        bg({ api.call("GET", "/api/me") as JsonObject }) { r ->
            val list = r.objs("households")
            households = list
            prefs.edit().putString("households", JsonArray(list).toString()).commit()
            // keep current role/name fresh
            current?.let { c -> list.firstOrNull { it.str("id") == c.str("id") }?.let { saveCurrent(it) } }
        }
    }

    private fun loadHouseholds(): List<JsonObject> =
        prefs.getString("households", null)?.let { s -> runCatching { parseJson(s).asArr()?.mapNotNull { it as? JsonObject } }.getOrNull() } ?: emptyList()

    fun logout() {
        stopLive()
        token = null
        current = null
        engine = null
        households = emptyList()
        prefs.edit().remove("token").remove("current").remove("households").remove("email").commit()
        formError = null; paywall = null; conflict = null
    }

    // ---------- households ----------

    fun createHousehold(name: String, currency: String) {
        bg({ api.call("POST", "/api/households", jobj("name" to name.trim(), "baseCurrency" to currency.trim())) as JsonObject }) { h ->
            households = households + h
            prefs.edit().putString("households", JsonArray(households).toString()).commit()
            openHousehold(h)
        }
    }

    private fun saveCurrent(h: JsonObject) {
        current = h
        prefs.edit().putString("current", h.toString()).commit()
    }

    fun openHousehold(h: JsonObject, save: Boolean = true) {
        if (save) saveCurrent(h) else current = h
        val id = h.str("id") ?: return
        screen = "accounts"
        conflict = null; paywall = null; formError = null
        engine = loadEngine(id)
        rates = loadRates(id)
        pending = engine?.pendingCount() ?: 0
        dataVersion++
        startLive(id)
        requestSync()
    }

    fun leaveHousehold() {
        stopLive()
        current = null
        engine = null
        prefs.edit().remove("current").commit()
        conflict = null; paywall = null; formError = null
        refreshMe()
    }

    private fun engineFile(id: String) = File(ctx.filesDir, "hh_${id.replace(Regex("[^A-Za-z0-9_-]"), "_")}.json")

    private fun loadEngine(id: String): SyncEngine {
        val f = engineFile(id)
        val saver: (String) -> Unit = { s ->
            val tmp = File(f.path + ".tmp")
            tmp.writeText(s)
            if (!tmp.renameTo(f)) { f.writeText(s); tmp.delete() }
        }
        if (f.exists()) runCatching { return SyncEngine.fromJson(f.readText(), saver) }
        return SyncEngine(clientId, saver)
    }

    private fun loadRates(id: String): List<Rate> =
        prefs.getString("rates_$id", null)?.let { s ->
            runCatching {
                parseJson(s).asArr()!!.mapNotNull { it as? JsonObject }.map { Rate(it.str("currency") ?: "", it.str("date") ?: "", it.str("rate") ?: "1") }
            }.getOrNull()
        } ?: emptyList()

    // ---------- local mutations ----------

    fun list(entity: String): List<JsonObject> {
        @Suppress("UNUSED_VARIABLE") val v = dataVersion
        return engine?.list(entity) ?: emptyList()
    }

    fun mutate(block: (SyncEngine) -> Unit): Boolean {
        val e = engine ?: return false
        if (!canEdit) { formError = "FORBIDDEN: viewer cannot change data"; return false }
        block(e)
        formError = null
        pending = e.pendingCount()
        dataVersion++
        requestSync()
        return true
    }

    // ---------- sync ----------

    fun requestSync() {
        val id = hid ?: return
        val e = engine ?: return
        if (closed.get()) return
        if (!syncRunning.compareAndSet(false, true)) { syncAgain.set(true); return }
        syncExec.execute {
            try {
                do {
                    syncAgain.set(false)
                    runSync(id, e)
                } while (syncAgain.get() && !closed.get() && engine === e)
            } finally {
                syncRunning.set(false)
            }
        }
    }

    /** Runs a sync synchronously (background thread). */
    private fun runSync(id: String, e: SyncEngine) {
        try {
            val report = e.sync(HttpTransport(api, id))
            if (report.pulledTransactions) runCatching {
                val list = api.call("GET", "/api/households/$id/transactions?limit=1000").asArr()?.mapNotNull { it as? JsonObject } ?: emptyList()
                e.applyServerOrder("transaction", list.map { (it.str("id") ?: "") to (it.str("date") ?: "") })
            }
            val newRates = runCatching { api.call("GET", "/api/households/$id/rates").asArr() }.getOrNull()
            ui {
                if (engine !== e) return@ui
                online = true
                if (newRates != null) {
                    rates = newRates.mapNotNull { it as? JsonObject }.map { Rate(it.str("currency") ?: "", it.str("date") ?: "", it.str("rate") ?: "1") }
                    prefs.edit().putString("rates_$id", newRates.toString()).commit()
                }
                handleReport(report)
                pending = e.pendingCount()
                dataVersion++
            }
        } catch (ex: NetworkException) {
            ui { if (engine === e) { online = false; pending = e.pendingCount() } }
        } catch (ex: ApiException) {
            ui { if (engine === e) { online = true; pending = e.pendingCount(); showError(ex) } }
        } catch (ex: Exception) {
            ui { if (engine === e) formError = "ERROR: ${ex.message}" }
        }
    }

    /** Blocking sync for use inside bg work (e.g. before import). */
    fun syncBlocking() {
        val id = hid ?: return
        val e = engine ?: return
        val report = e.sync(HttpTransport(api, id))
        ui { handleReport(report); pending = e.pendingCount(); dataVersion++ }
    }

    private fun handleReport(r: SyncReport) {
        if (r.conflicts.isEmpty()) return
        val merged = r.conflicts.filter { it.second.status == "merged" }
        val rejected = r.conflicts.filter { it.second.status == "rejected" }
        val parts = ArrayList<String>()
        if (merged.isNotEmpty()) parts.add("merged ${merged.size}: " + merged.joinToString { "${it.first.entity} (${it.second.conflicts.joinToString("/")})" })
        if (rejected.isNotEmpty()) parts.add("rejected ${rejected.size}: " + rejected.joinToString { "${it.first.entity} ${it.first.action} ${it.second.code}" })
        conflict = "Sync conflict — " + parts.joinToString("; ")
        rejected.firstOrNull { it.second.code == "PLAN_LIMIT" || it.second.code == "PLAN_REQUIRED" }?.let { (op, res) ->
            val raw = res.raw
            paywall = paywallText(res.code!!, raw?.str("limit") ?: raw?.obj("error")?.str("limit"), raw?.long("max"), op.entity)
        }
        rejected.lastOrNull()?.let { formError = "${it.second.code}: ${it.first.entity} ${it.first.action} rejected" }
    }

    // ---------- live ----------

    private fun startLive(id: String) {
        stopLive()
        socketHid = id
        connectLive(id)
    }

    private fun connectLive(id: String) {
        if (closed.get() || socketHid != id || token == null) return
        val tk = token ?: return
        try {
            socket = api.openSocket("/api/households/$id/live?token=$tk", object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    ui { online = true }
                    requestSync()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val o = runCatching { parseJson(text) as JsonObject }.getOrNull() ?: return
                    when (o.str("type")) {
                        "changes" -> {
                            val c = o.long("cursor") ?: Long.MAX_VALUE
                            if (c > (engine?.cursor ?: 0) || (engine?.pendingCount() ?: 0) > 0) requestSync()
                        }
                        "billing" -> ui { billingReload++; if (screen != "billing") loadBilling(false) }
                    }
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = retry(webSocket)
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = retry(webSocket)

                private fun retry(ws: WebSocket) {
                    if (socket !== ws && socket != null) return
                    if (closed.get() || socketHid != id) return
                    runCatching { sched.schedule({ if (socket === ws || socket == null) connectLive(id) }, 1, TimeUnit.SECONDS) }
                }
            })
        } catch (e: Exception) {
            runCatching { sched.schedule({ connectLive(id) }, 1, TimeUnit.SECONDS) }
        }
    }

    private fun stopLive() {
        socketHid = null
        val s = socket
        socket = null
        runCatching { s?.cancel() }
    }

    var billing by mutableStateOf<JsonObject?>(null)
    var checkoutPending = false

    fun loadBilling(refresh: Boolean) {
        val id = hid ?: return
        bg({ api.call("GET", "/api/households/$id/billing" + if (refresh) "?refresh=true" else "") as JsonObject }) { billing = it }
    }

    fun checkout(plan: String) {
        val id = hid ?: return
        bg({
            api.call(
                "POST", "/api/households/$id/billing/checkout",
                jobj("plan" to plan, "successUrl" to "familybudget://billing/success", "cancelUrl" to "familybudget://billing/cancel"),
            ) as JsonObject
        }) { r ->
            val url = r.str("url")
            if (url != null) { checkoutPending = true; openUrl(url) }
        }
    }

    /** Called when the activity resumes or gets the billing deep link. */
    fun onResumed(fromBillingLink: Boolean) {
        if (current == null) return
        if (fromBillingLink) screen = "billing"
        if (checkoutPending || fromBillingLink) {
            checkoutPending = false
            loadBilling(true)
        }
    }

    /** Incremented on live billing notification; billing screen observes it. */
    var billingReload by mutableIntStateOf(0)

    fun close() {
        closed.set(true)
        stopLive()
        sched.shutdownNow()
        io.shutdownNow()
        syncExec.shutdownNow()
        api.shutdown()
    }
}
