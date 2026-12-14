package com.devbench.budget

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.devbench.budget.core.Api
import com.devbench.budget.core.ApiException
import com.devbench.budget.core.HouseholdData
import com.devbench.budget.core.LocalView
import com.devbench.budget.core.Prefs
import com.devbench.budget.core.Store
import com.devbench.budget.core.SyncEngine
import com.devbench.budget.core.SyncListener
import com.devbench.budget.core.ViewData
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

enum class Screen { LOGIN, HOUSEHOLDS, HOUSEHOLD }

/**
 * Observable application state + actions. Network work runs on Dispatchers.IO,
 * UI state is only written on the main thread.
 */
class AppState(context: Context, private val activity: Activity? = null) {
    val appContext: Context = context.applicationContext
    val prefs = Prefs(appContext)
    val store = Store(appContext)
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    var screen by mutableStateOf(Screen.LOGIN)
    var tab by mutableStateOf("accounts")
    var serverUrl by mutableStateOf(prefs.serverUrl)
    var email by mutableStateOf(prefs.email ?: "")
    var households by mutableStateOf<List<JSONObject>>(emptyList())

    var formError by mutableStateOf<String?>(null)
    var paywall by mutableStateOf<String?>(null)
    var online by mutableStateOf(false)
    var conflict by mutableStateOf<String?>(null)
    var view by mutableStateOf(ViewData.EMPTY)
    var pending by mutableIntStateOf(0)

    /** Bumped on live `billing` notifications and on activity resume (billing screen refreshes). */
    var billingSignal by mutableIntStateOf(0)

    var household: HouseholdData? = null
        private set
    var householdTimezone by mutableStateOf("UTC")
    private var engine: SyncEngine? = null

    val hid: String get() = household?.id ?: ""

    /** Path prefix `H` = `/api/households/<hid>`. */
    val h: String get() = "/api/households/$hid"
    val role: String get() = view.role
    val isViewer: Boolean get() = view.role == "viewer"
    val isOwner: Boolean get() = view.role == "owner"
    val baseCurrency: String get() = view.baseCurrency

    private val listener = object : SyncListener {
        override fun onDataChanged() = publish()
        override fun onStatus(online: Boolean) {
            scope.launch { this@AppState.online = online }
        }

        override fun onConflict(text: String) {
            scope.launch { conflict = text }
        }

        override fun onPaywall(text: String) {
            scope.launch { paywall = text }
        }

        override fun onBilling() {
            scope.launch { billingSignal++ }
        }
    }

    init {
        loadCachedHouseholds()
        val token = prefs.token
        if (token != null) {
            screen = Screen.HOUSEHOLDS
            val hhId = prefs.householdId
            val info = households.firstOrNull { it.optString("id") == hhId }
            if (hhId != null) {
                openHousehold(info ?: JSONObject().put("id", hhId))
            } else {
                refreshHouseholds()
            }
        }
    }

    fun api(): Api? {
        val token = prefs.token ?: return null
        return Api(prefs.serverUrl, token)
    }

    // ------------------------------------------------------------------ errors
    fun showError(text: String) {
        formError = text
    }

    fun clearError() {
        formError = null
    }

    private fun applyError(e: ApiException) {
        formError = e.display()
        if (e.isNetwork) online = false else online = true
        if (e.code == "PLAN_LIMIT" || e.code == "PLAN_REQUIRED") {
            val limit = e.limit ?: if (e.code == "PLAN_REQUIRED") "assistant" else "plan"
            paywall = "Upgrade required: plan limit '$limit' reached (${e.code})"
        }
    }

    /**
     * Online-only call: runs [block] on IO; success → [onOk] on main (and clears `form-error`
     * when [clearError]); failure → `form-error` (+ `paywall` for PLAN_*), then [onError].
     */
    fun <T> request(
        block: (Api) -> T,
        api: Api? = null,
        clearError: Boolean = true,
        onError: (ApiException) -> Unit = {},
        silent: Boolean = false,
        onOk: (T) -> Unit = {},
    ) {
        val a = api ?: api()
        if (a == null) {
            formError = "UNAUTHORIZED: not logged in"
            return
        }
        scope.launch {
            try {
                val r = withContext(Dispatchers.IO) { block(a) }
                online = true
                if (clearError) formError = null
                onOk(r)
            } catch (e: ApiException) {
                if (silent) online = !e.isNetwork else applyError(e)
                onError(e)
            } catch (e: Exception) {
                formError = "ERROR: " + (e.message ?: e.javaClass.simpleName)
            }
        }
    }

    // ------------------------------------------------------------------ auth
    fun auth(register: Boolean, url: String, emailIn: String, password: String) {
        val u = url.trim().trimEnd('/')
        if (u.isEmpty()) {
            showError("VALIDATION: server url is required")
            return
        }
        prefs.serverUrl = u
        serverUrl = u
        val api = Api(u, null)
        request(
            { a ->
                val body = JSONObject().put("email", emailIn.trim()).put("password", password)
                val res = a.postObj(if (register) "/api/auth/register" else "/api/auth/login", body)
                val token = res.getString("token")
                val me = Api(u, token).getObj("/api/me")
                Triple(token, res.optJSONObject("user")?.optString("email") ?: emailIn.trim(), me)
            },
            api = api,
        ) { (token, mail, me) ->
            prefs.token = token
            prefs.email = mail
            email = mail
            setHouseholds(me.optJSONArray("households") ?: JSONArray())
            screen = Screen.HOUSEHOLDS
        }
    }

    fun logout() {
        closeHousehold()
        prefs.clearSession()
        households = emptyList()
        prefs.householdsJson = null
        formError = null
        paywall = null
        screen = Screen.LOGIN
    }

    private fun loadCachedHouseholds() {
        val json = prefs.householdsJson ?: return
        try {
            val arr = JSONArray(json)
            households = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
        } catch (_: Exception) {
        }
    }

    private fun setHouseholds(arr: JSONArray) {
        prefs.householdsJson = arr.toString()
        households = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
    }

    fun refreshHouseholds() {
        request({ a -> a.getObj("/api/me") }, clearError = false) { me ->
            setHouseholds(me.optJSONArray("households") ?: JSONArray())
        }
    }

    fun createHousehold(name: String, currency: String) {
        val n = name.trim()
        val c = currency.trim().uppercase().ifEmpty { "USD" }
        if (n.isEmpty() || n.length > 50) {
            showError("VALIDATION: name must be 1-50 characters")
            return
        }
        if (!Regex("^[A-Z]{3}$").matches(c)) {
            showError("VALIDATION: currency must be 3 letters")
            return
        }
        request({ a -> a.postObj("/api/households", JSONObject().put("name", n).put("baseCurrency", c)) }) { hh ->
            val arr = JSONArray()
            households.forEach { arr.put(it) }
            arr.put(hh)
            setHouseholds(arr)
            openHousehold(hh)
        }
    }

    // ------------------------------------------------------------------ household
    /** Rebuilds the view from local data and posts it to the UI. Safe from any thread. */
    fun publish() {
        val d = household ?: return
        val v = synchronized(d) { LocalView.build(d) }
        val tz = synchronized(d) { d.timezone }
        scope.launch {
            if (household === d) {
                view = v
                pending = v.pending
                householdTimezone = tz
            }
        }
    }

    fun openHousehold(info: JSONObject) {
        closeHousehold()
        val id = info.getString("id")
        val d = store.load(id)
        synchronized(d) {
            info.optString("name").takeIf { it.isNotEmpty() }?.let { d.name = it }
            info.optString("baseCurrency").takeIf { it.isNotEmpty() }?.let { d.baseCurrency = it }
            info.optString("role").takeIf { it.isNotEmpty() }?.let { d.role = it }
            info.optString("timezone").takeIf { it.isNotEmpty() }?.let { d.timezone = it }
        }
        store.save(d)
        prefs.householdId = id
        household = d
        view = synchronized(d) { LocalView.build(d) }
        pending = view.pending
        householdTimezone = d.timezone
        conflict = null
        paywall = null
        formError = null
        tab = "accounts"
        screen = Screen.HOUSEHOLD
        val e = SyncEngine(d, store, prefs.clientId, { api() }, listener)
        engine = e
        e.start(scope)
    }

    fun closeHousehold() {
        engine?.stop()
        engine = null
        household = null
        view = ViewData.EMPTY
        pending = 0
        conflict = null
    }

    fun backToHouseholds() {
        closeHousehold()
        prefs.householdId = null
        formError = null
        paywall = null
        screen = Screen.HOUSEHOLDS
        refreshHouseholds()
    }

    fun navigate(t: String) {
        tab = t
        formError = null
    }

    fun syncNow() {
        engine?.requestSync()
    }

    fun dismissConflict() {
        conflict = null
    }

    /**
     * Local (offline-capable) mutation through the op queue. [block] runs under the data lock
     * and returns an error text (nothing is enqueued) or null.
     */
    fun mutate(block: (HouseholdData, ViewData) -> String?): Boolean {
        val d = household ?: return false
        if (isViewer) {
            showError("FORBIDDEN: viewer cannot modify data")
            return false
        }
        val err = synchronized(d) { block(d, LocalView.build(d)) }
        if (err != null) {
            showError(err)
            return false
        }
        store.save(d)
        formError = null
        view = synchronized(d) { LocalView.build(d) }
        pending = view.pending
        engine?.requestSync()
        return true
    }

    /** Re-pull after a server-side change made through REST (import, assistant, bills). */
    fun refreshData() {
        engine?.requestSync()
    }

    /** Stores server-computed budget values (fallback when a rate is missing locally). */
    fun rememberServerBudgets(arr: JSONArray) {
        val d = household ?: return
        synchronized(d) {
            for (i in 0 until arr.length()) {
                val b = arr.optJSONObject(i) ?: continue
                d.serverBudgets[b.optString("id")] = b
            }
        }
        store.save(d)
        publish()
    }

    fun openUrl(url: String) {
        val ctx: Context = activity ?: appContext
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            if (activity == null) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            showError("NO_BROWSER: cannot open $url")
        }
    }

    fun onResume() {
        billingSignal++
    }

    fun dispose() {
        engine?.stop()
        engine = null
        scope.cancel()
    }
}
