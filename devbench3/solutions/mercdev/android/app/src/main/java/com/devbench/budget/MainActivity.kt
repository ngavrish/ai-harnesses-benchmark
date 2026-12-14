package com.devbench.budget

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) { AppRoot() }
            }
        }
    }
}

private fun prefs(ctx: Context) = ctx.getSharedPreferences("family_budget", Context.MODE_PRIVATE)

@Composable
fun AppRoot() {
    val ctx = LocalContext.current
    var session by remember {
        mutableStateOf(prefs(ctx).getString("session", null)?.let { runCatching { Session.fromJson(JSONObject(it)) }.getOrNull() })
    }
    val s = session
    if (s == null) {
        LoginScreen { prefs(ctx).edit().putString("session", it.toJson().toString()).apply(); session = it }
    } else {
        HouseholdsScreen(s) {
            prefs(ctx).edit().remove("session").remove("household").apply()
            session = null
        }
    }
}

// ---------------- shared widgets ----------------
@Composable
fun Field(tag: String, value: String, label: String = tag, onChange: (String) -> Unit) {
    OutlinedTextField(value = value, onValueChange = onChange, label = { Text(label) }, singleLine = !tag.endsWith("csv") && tag != "legal-question",
        modifier = Modifier.fillMaxWidth().testTag(tag))
}

@Composable
fun Btn(tag: String, text: String, enabled: Boolean = true, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.testTag(tag).padding(2.dp)) { Text(text) }
}

/** Dropdown rendered inline: clicking [tag] reveals options tagged "[tag]-option". */
@Composable
fun Picker(tag: String, options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Column(Modifier.padding(vertical = 2.dp)) {
        OutlinedButton(onClick = { open = !open }, modifier = Modifier.testTag(tag)) {
            Text(options.firstOrNull { it.first == selected }?.second ?: "Select…")
        }
        if (open) options.forEach { (id, name) ->
            Text(name, Modifier.testTag("$tag-option").clickable { onSelect(id); open = false }.padding(8.dp))
        }
    }
}

@Composable
fun Check(tag: String, label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row { Checkbox(checked = checked, onCheckedChange = onChange, modifier = Modifier.testTag(tag)); Text(label, Modifier.padding(top = 12.dp)) }
}

fun names(list: List<JSONObject>) = list.map { it.getString("id") to it.optString("name") }

// ---------------- login & households ----------------
@Composable
fun LoginScreen(onLogin: (Session) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var url by remember { mutableStateOf(prefs(ctx).getString("server", "http://10.0.2.2:8080")!!) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    fun go(path: String) = scope.launch {
        try {
            prefs(ctx).edit().putString("server", url).apply()
            val r = Http.call(url, null, "POST", "/api/auth/$path", JSONObject().put("email", email).put("password", password)) as JSONObject
            val u = r.getJSONObject("user")
            onLogin(Session(url, r.getString("token"), u.getString("id"), u.getString("email")))
        } catch (e: Exception) {
            error = errorText(e)
        }
    }
    Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState())) {
        Text("Family Budget", style = MaterialTheme.typography.headlineMedium)
        Field("server-url", url, "Server") { url = it }
        Field("auth-email", email, "Email") { email = it }
        Field("auth-password", password, "Password") { password = it }
        Row {
            Btn("auth-login", "Log in") { go("login") }
            Btn("auth-register", "Register") { go("register") }
        }
        if (error.isNotEmpty()) Text(error, color = Color.Red, modifier = Modifier.testTag("form-error"))
    }
}

@Composable
fun HouseholdsScreen(session: Session, onLogout: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val cacheKey = "households_${session.userId}"
    val list = remember { mutableStateListOf<Household>().apply { prefs(ctx).getString(cacheKey, null)?.let { JSONArray(it).objects().forEach { o -> add(Household.fromJson(o)) } } } }
    var open by remember { mutableStateOf(prefs(ctx).getString("household", null)?.let { Household.fromJson(JSONObject(it)) }) }
    var name by remember { mutableStateOf("") }
    var cur by remember { mutableStateOf("USD") }
    var error by remember { mutableStateOf("") }
    suspend fun load() {
        try {
            val me = Http.call(session.serverUrl, session.token, "GET", "/api/me") as JSONObject
            val hs = me.getJSONArray("households")
            prefs(ctx).edit().putString(cacheKey, hs.toString()).apply()
            list.clear()
            list.addAll(hs.objects().map { Household.fromJson(it) })
        } catch (e: ApiException) {
            if (e.status == 401) onLogout()
        } catch (_: Exception) {
        }
    }
    fun choose(h: Household?) {
        prefs(ctx).edit().apply { if (h == null) remove("household") else putString("household", h.toJson().toString()) }.apply()
        open = h
        if (h == null) scope.launch { load() }
    }
    LaunchedEffect(session) { load() }
    val h = open
    if (h != null) {
        HouseholdView(session, h, onBack = { choose(null) }, onLogout = onLogout)
        return
    }
    Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState())) {
        Text("Households", style = MaterialTheme.typography.headlineSmall)
        Btn("auth-logout", "Log out") { onLogout() }
        list.forEach { x -> Text(x.name, Modifier.fillMaxWidth().testTag("household-row").clickable { choose(x) }.padding(12.dp)) }
        Field("household-name", name, "Name") { name = it }
        Field("household-currency", cur, "Currency") { cur = it.uppercase() }
        Btn("household-create", "Create") {
            scope.launch {
                try {
                    val r = Http.call(session.serverUrl, session.token, "POST", "/api/households", JSONObject().put("name", name).put("baseCurrency", cur)) as JSONObject
                    choose(Household.fromJson(r))
                } catch (e: Exception) {
                    error = errorText(e)
                }
            }
        }
        if (error.isNotEmpty()) Text(error, color = Color.Red, modifier = Modifier.testTag("form-error"))
    }
}

// ---------------- household shell ----------------
class UiCtx(val session: Session, val hh: Household, val store: HHStore, val scope: CoroutineScope, val fail: (Throwable) -> Unit, val ok: () -> Unit) {
    suspend fun call(method: String, path: String, body: Any? = null): Any? = Http.call(session.serverUrl, session.token, method, "/api/households/${hh.id}$path", body)

    /** Runs an action, reporting errors to the form-error element. */
    fun run(block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
                ok()
            } catch (e: Exception) {
                fail(e)
            }
        }
    }
}

val CORE_SCREENS = listOf("accounts", "categories", "transactions", "budgets", "reports", "import", "assistant", "billing")
val OFFICE = listOf("entities", "assets", "performance", "payables", "forecast", "tax", "accounting", "documents", "calendar", "legal")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HouseholdView(session: Session, hh: Household, onBack: () -> Unit, onLogout: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val store = remember(hh.id) { HHStore(ctx.filesDir, session, hh, scope) }
    DisposableEffect(store) {
        store.start()
        onDispose { store.stop() }
    }
    var screen by remember { mutableStateOf("accounts") }
    var error by remember { mutableStateOf("") }
    var paywall by remember { mutableStateOf("") }
    val ui = remember(store) {
        UiCtx(session, hh, store, scope, fail = { e ->
            if (e is ApiException && e.status == 401) onLogout()
            error = errorText(e)
            if (isPlanError(e)) {
                val ae = e as ApiException
                paywall = paywallText(ae.code, ae.body?.optJSONObject("error")?.optString("limit")?.ifEmpty { null } ?: if (ae.code == "PLAN_REQUIRED") "assistant" else null)
            }
        }, ok = { error = "" })
    }
    @Suppress("UNUSED_VARIABLE") val v = store.version
    Column(Modifier.padding(8.dp).verticalScroll(rememberScrollState())) {
        Text(hh.name, style = MaterialTheme.typography.titleLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            (CORE_SCREENS + OFFICE).forEach { s ->
                OutlinedButton(onClick = { screen = s; error = "" }, modifier = Modifier.testTag("nav-$s")) { Text(s) }
            }
            OutlinedButton(onClick = onBack, modifier = Modifier.testTag("nav-households")) { Text("households") }
        }
        Row {
            Text(store.status, Modifier.testTag("sync-status").padding(8.dp))
            Text("pending", Modifier.padding(8.dp))
            Text("${store.pending()}", Modifier.testTag("sync-pending").padding(8.dp))
            Btn("sync-now", "Sync") { scope.launch { store.sync() } }
        }
        store.conflict?.let {
            Row {
                Text(it, Modifier.testTag("sync-conflict").padding(8.dp), color = Color(0xFF8A4B00))
                Btn("sync-conflict-dismiss", "Dismiss") { store.dismissConflict() }
            }
        }
        val pw = paywall.ifEmpty { store.paywall ?: "" }
        if (pw.isNotEmpty()) Text(pw, Modifier.testTag("paywall").clickable { paywall = ""; store.paywall = null; screen = "billing" }.padding(8.dp), color = Color(0xFF8A6D00))
        if (error.isNotEmpty()) Text(error, Modifier.testTag("form-error"), color = Color.Red)
        when (screen) {
            "accounts" -> AccountsScreen(ui)
            "categories" -> CategoriesScreen(ui)
            "transactions" -> TransactionsScreen(ui)
            "budgets" -> BudgetsScreen(ui)
            "reports" -> ReportsScreen(ui)
            "import" -> ImportScreen(ui)
            "assistant" -> AssistantScreen(ui)
            "billing" -> BillingScreen(ui)
            else -> OfficeScreen(screen, ui)
        }
    }
}

fun today(): String = LocalDate.now().toString()

@Composable
fun AccountsScreen(ui: UiCtx) {
    val store = ui.store
    @Suppress("UNUSED_VARIABLE") val v = store.version
    var name by remember { mutableStateOf("") }
    var cur by remember { mutableStateOf(ui.hh.baseCurrency) }
    var opening by remember { mutableStateOf("") }
    if (!store.readOnly) {
        Field("account-name", name, "Name") { name = it }
        Field("account-currency", cur, "Currency") { cur = it.uppercase() }
        Field("account-opening", opening, "Opening balance") { opening = it }
        Btn("account-add", "Add account") {
            ui.run {
                val ob = if (opening.isBlank()) 0 else Money.parse(opening, true) ?: throw IllegalArgumentException("VALIDATION: invalid opening balance")
                if (name.isBlank()) throw IllegalArgumentException("VALIDATION: name required")
                store.create("account", JSONObject().put("name", name.trim()).put("currency", cur).put("openingBalance", ob))
                name = ""
                opening = ""
            }
        }
    }
    store.view("account").forEach { a ->
        Row(Modifier.testTag("account-row")) {
            Text(a.optString("name"), Modifier.padding(8.dp))
            Text(Money.fmt(store.balance(a.getString("id"))), Modifier.testTag("account-balance").padding(8.dp))
            if (!store.readOnly) Btn("account-delete", "Delete") { ui.run { store.remove("account", a.getString("id")) } }
        }
    }
}

@Composable
fun CategoriesScreen(ui: UiCtx) {
    val store = ui.store
    @Suppress("UNUSED_VARIABLE") val v = store.version
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("expense") }
    if (!store.readOnly) {
        Field("category-name", name, "Name") { name = it }
        Picker("category-kind", listOf("income" to "income", "expense" to "expense"), kind) { kind = it }
        Btn("category-add", "Add category") {
            ui.run {
                if (name.isBlank()) throw IllegalArgumentException("VALIDATION: name required")
                store.create("category", JSONObject().put("name", name.trim()).put("kind", kind))
                name = ""
            }
        }
    }
    store.view("category").forEach { c -> Text("${c.optString("name")}", Modifier.testTag("category-row").padding(6.dp)) }
}

data class SplitRow(val categoryId: String = "", val amount: String = "")

@Composable
fun TransactionsScreen(ui: UiCtx) {
    val store = ui.store
    @Suppress("UNUSED_VARIABLE") val v = store.version
    val accounts = store.view("account")
    val cats = store.view("category")
    var editing by remember { mutableStateOf<String?>(null) }
    var type by remember { mutableStateOf("expense") }
    var account by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(today()) }
    var amount by remember { mutableStateOf("") }
    var payee by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    val splits = remember { mutableStateListOf(SplitRow()) }
    var toAccount by remember { mutableStateOf("") }
    var toAmount by remember { mutableStateOf("") }
    fun reset() {
        editing = null; amount = ""; payee = ""; note = ""; toAmount = ""
        splits.clear(); splits.add(SplitRow())
    }
    if (!store.readOnly) {
        Row {
            listOf("expense", "income", "transfer").forEach { k ->
                OutlinedButton(onClick = { if (editing == null) type = k }, modifier = Modifier.testTag("tx-type-$k")) { Text(if (type == k) "[$k]" else k) }
            }
        }
        Picker("tx-account", names(accounts), account) { account = it }
        Field("tx-date", date, "Date") { date = it }
        Field("tx-amount", amount, "Amount") { amount = it }
        Field("tx-payee", payee, "Payee") { payee = it }
        Field("tx-note", note, "Note") { note = it }
        if (type == "transfer") {
            Picker("tx-to-account", names(accounts), toAccount) { toAccount = it }
            Field("tx-to-amount", toAmount, "To amount") { toAmount = it }
        } else {
            splits.forEachIndexed { i, s ->
                Picker("tx-split-category", names(cats.filter { it.optString("kind") == type }), s.categoryId) { splits[i] = s.copy(categoryId = it) }
                Field("tx-split-amount", s.amount, "Split amount") { splits[i] = s.copy(amount = it) }
            }
            Btn("tx-split-add", "+ split") { splits.add(SplitRow()) }
        }
        Btn("tx-save", if (editing != null) "Save changes" else "Save") {
            ui.run {
                val amt = Money.parse(amount)?.takeIf { it > 0 } ?: throw IllegalArgumentException("VALIDATION: amount must be positive")
                val acc = account.ifEmpty { accounts.firstOrNull()?.getString("id") ?: "" }
                if (acc.isEmpty()) throw IllegalArgumentException("VALIDATION: account required")
                val data = JSONObject().put("type", type).put("date", date).put("accountId", acc).put("amount", amt).put("payee", payee).put("note", note)
                if (type == "transfer") {
                    val to = toAccount.ifEmpty { accounts.firstOrNull { it.getString("id") != acc }?.getString("id") ?: "" }
                    if (to.isEmpty()) throw IllegalArgumentException("VALIDATION: destination account required")
                    val same = accounts.firstOrNull { it.getString("id") == acc }?.optString("currency") == accounts.firstOrNull { it.getString("id") == to }?.optString("currency")
                    val ta = if (toAmount.isBlank()) (if (same) amt else null) else Money.parse(toAmount)
                    if (ta == null || ta <= 0) throw IllegalArgumentException("VALIDATION: toAmount required")
                    data.put("toAccountId", to).put("toAmount", ta).put("splits", JSONArray())
                } else {
                    val kindCats = cats.filter { it.optString("kind") == type }
                    val arr = JSONArray()
                    var sum = 0L
                    splits.forEachIndexed { i, s ->
                        val a = if (splits.size == 1 && s.amount.isBlank()) amt else Money.parse(s.amount) ?: 0
                        val c = s.categoryId.ifEmpty { if (i == 0) kindCats.firstOrNull()?.getString("id") ?: "" else "" }
                        if (a <= 0 || c.isEmpty()) throw IllegalArgumentException("VALIDATION: invalid split")
                        sum += a
                        arr.put(JSONObject().put("categoryId", c).put("amount", a))
                    }
                    if (sum != amt) throw IllegalArgumentException("VALIDATION: splits must sum to amount")
                    data.put("splits", arr)
                }
                val e = editing
                if (e != null) {
                    data.remove("type")
                    store.update("transaction", e, data)
                } else store.create("transaction", data)
                reset()
            }
        }
    }
    store.view("transaction").forEach { t ->
        Column(Modifier.testTag("tx-row").padding(4.dp)) {
            Text("${t.optString("date")} ${Money.fmt(t.optLong("amount"))} ${t.optString("payee")} ${t.optString("note")}")
            if (!store.readOnly) Row {
                Btn("tx-edit", "Edit") {
                    editing = t.getString("id"); type = t.optString("type"); account = t.optString("accountId"); date = t.optString("date")
                    amount = Money.fmt(t.optLong("amount")); payee = t.optString("payee"); note = t.optString("note")
                    toAccount = t.optString("toAccountId").takeIf { !t.isNull("toAccountId") } ?: ""
                    toAmount = if (t.isNull("toAmount")) "" else Money.fmt(t.optLong("toAmount"))
                    splits.clear()
                    val sp = t.optJSONArray("splits")?.objects().orEmpty()
                    if (sp.isEmpty()) splits.add(SplitRow()) else sp.forEach { splits.add(SplitRow(it.getString("categoryId"), Money.fmt(it.getLong("amount")))) }
                }
                Btn("tx-delete", "Delete") { ui.run { store.remove("transaction", t.getString("id")) } }
            }
        }
    }
}

@Composable
fun BudgetsScreen(ui: UiCtx) {
    val store = ui.store
    @Suppress("UNUSED_VARIABLE") val v = store.version
    var month by remember { mutableStateOf(today().substring(0, 7)) }
    var cat by remember { mutableStateOf("") }
    var limit by remember { mutableStateOf("") }
    var rollover by remember { mutableStateOf(false) }
    val cats = store.view("category").filter { it.optString("kind") == "expense" }
    Field("budget-month", month, "Month") { month = it }
    if (!store.readOnly) {
        Picker("budget-category", names(cats), cat) { cat = it }
        Field("budget-limit", limit, "Limit") { limit = it }
        Check("budget-rollover", "Rollover", rollover) { rollover = it }
        Btn("budget-save", "Save budget") {
            ui.run {
                val l = Money.parse(limit)?.takeIf { it > 0 } ?: throw IllegalArgumentException("VALIDATION: positive limit required")
                val c = cat.ifEmpty { cats.firstOrNull()?.getString("id") ?: throw IllegalArgumentException("VALIDATION: category required") }
                if (!Regex("^\\d{4}-\\d{2}$").matches(month)) throw IllegalArgumentException("VALIDATION: month must be YYYY-MM")
                val id = "$month:$c"
                if (store.get("budget", id) != null) store.update("budget", id, JSONObject().put("limit", l).put("rollover", rollover))
                else store.create("budget", JSONObject().put("month", month).put("categoryId", c).put("limit", l).put("rollover", rollover))
            }
        }
    }
    if (Regex("^\\d{4}-\\d{2}$").matches(month)) store.budgets(month).forEach { b ->
        Row(Modifier.testTag("budget-row")) {
            Text(b.name, Modifier.padding(6.dp))
            Text(Money.fmt(b.spent), Modifier.testTag("budget-spent").padding(6.dp))
            Text(Money.fmt(b.remaining), Modifier.testTag("budget-remaining").padding(6.dp))
            Text(if (b.remaining >= 0) "OK" else "OVER", Modifier.testTag("budget-status").padding(6.dp))
        }
    }
}

@Composable
fun ReportsScreen(ui: UiCtx) {
    var from by remember { mutableStateOf(today().substring(0, 7)) }
    var to by remember { mutableStateOf(today().substring(0, 7)) }
    val rows = remember { mutableStateListOf<JSONObject>() }
    Field("report-from", from, "From") { from = it }
    Field("report-to", to, "To") { to = it }
    Btn("report-show", "Show") {
        ui.run {
            val r = ui.call("GET", "/reports/cashflow?from=$from&to=$to") as JSONObject
            rows.clear(); rows.addAll(r.getJSONArray("months").objects())
        }
    }
    rows.forEach { m ->
        Row(Modifier.testTag("cashflow-row")) {
            Text(m.getString("month"), Modifier.padding(4.dp))
            Text(Money.fmt(m.getLong("income")), Modifier.testTag("cashflow-income").padding(4.dp))
            Text(Money.fmt(m.getLong("expense")), Modifier.testTag("cashflow-expense").padding(4.dp))
            Text(Money.fmt(m.getLong("net")), Modifier.testTag("cashflow-net").padding(4.dp))
        }
    }
}

@Composable
fun ImportScreen(ui: UiCtx) {
    val store = ui.store
    @Suppress("UNUSED_VARIABLE") val v = store.version
    var acc by remember { mutableStateOf("") }
    var inc by remember { mutableStateOf("") }
    var exp by remember { mutableStateOf("") }
    var csv by remember { mutableStateOf("") }
    var result by remember { mutableStateOf("") }
    val cats = store.view("category")
    Picker("import-account", names(store.view("account")), acc) { acc = it }
    Picker("import-income-category", names(cats.filter { it.optString("kind") == "income" }), inc) { inc = it }
    Picker("import-expense-category", names(cats.filter { it.optString("kind") == "expense" }), exp) { exp = it }
    Field("import-csv", csv, "CSV") { csv = it }
    Btn("import-run", "Import") {
        ui.run {
            val a = acc.ifEmpty { store.view("account").firstOrNull()?.getString("id") ?: "" }
            val i = inc.ifEmpty { cats.firstOrNull { it.optString("kind") == "income" }?.getString("id") ?: "" }
            val e = exp.ifEmpty { cats.firstOrNull { it.optString("kind") == "expense" }?.getString("id") ?: "" }
            val r = ui.call("POST", "/accounts/$a/import", JSONObject().put("csv", csv).put("incomeCategoryId", i).put("expenseCategoryId", e)) as JSONObject
            result = "imported ${r.getInt("imported")}, duplicates ${r.getInt("duplicates")}, errors ${r.getJSONArray("errors").length()}"
            store.sync()
        }
    }
    if (result.isNotEmpty()) Text(result, Modifier.testTag("import-result"))
}

@Composable
fun AssistantScreen(ui: UiCtx) {
    val convs = remember { mutableStateListOf<JSONObject>() }
    var open by remember { mutableStateOf<JSONObject?>(null) }
    var text by remember { mutableStateOf("") }
    var pending by remember { mutableStateOf(false) }
    suspend fun load() {
        val l = ui.call("GET", "/assistant/conversations") as JSONArray
        convs.clear(); convs.addAll(l.objects())
    }
    suspend fun openConv(id: String) {
        open = ui.call("GET", "/assistant/conversations/$id") as JSONObject
    }
    LaunchedEffect(Unit) { runCatching { load() }.onFailure { ui.fail(it) } }
    Btn("assistant-new", "New conversation") {
        ui.run {
            val c = ui.call("POST", "/assistant/conversations", JSONObject()) as JSONObject
            load(); openConv(c.getString("id"))
        }
    }
    convs.forEach { c -> Text(c.optString("createdAt"), Modifier.testTag("assistant-conversation").clickable { ui.run { openConv(c.getString("id")) } }.padding(8.dp)) }
    val o = open ?: return
    o.getJSONArray("messages").objects().forEach { m ->
        Column(Modifier.testTag("assistant-message").padding(4.dp)) {
            Text(m.optString("text"))
            m.optJSONArray("toolCalls")?.objects()?.forEach { t -> Text("[${t.optString("name")}]", Modifier.testTag("assistant-tool")) }
            m.optJSONObject("pendingAction")?.let { a ->
                Column(Modifier.testTag("assistant-action")) {
                    if (a.optString("status") == "pending") Row {
                        Btn("assistant-confirm", "Confirm") {
                            ui.run {
                                try { ui.call("POST", "/assistant/conversations/${o.getString("id")}/actions/${a.getString("id")}/confirm") } finally { openConv(o.getString("id")); ui.store.sync() }
                            }
                        }
                        Btn("assistant-reject", "Reject") {
                            ui.run { try { ui.call("POST", "/assistant/conversations/${o.getString("id")}/actions/${a.getString("id")}/reject") } finally { openConv(o.getString("id")) } }
                        }
                    } else Text(a.optString("status"))
                }
            }
        }
    }
    if (pending) Text("…", Modifier.testTag("assistant-pending"))
    Field("assistant-input", text, "Message") { text = it }
    Btn("assistant-send", "Send", enabled = !pending) {
        ui.run {
            pending = true
            try {
                val msg = text
                ui.call("POST", "/assistant/conversations/${o.getString("id")}/messages", JSONObject().put("text", msg))
                text = ""
            } finally {
                pending = false
                runCatching { openConv(o.getString("id")) }
            }
        }
    }
}

@Composable
fun BillingScreen(ui: UiCtx) {
    val ctx = LocalContext.current
    var b by remember { mutableStateOf<JSONObject?>(null) }
    suspend fun load() {
        b = runCatching { ui.call("GET", "/billing?refresh=true") }.getOrNull() as? JSONObject ?: ui.call("GET", "/billing") as JSONObject
    }
    LaunchedEffect(Unit) {
        ui.store.onBilling = { ui.scope.launch { runCatching { load() } } }
        runCatching { load() }.onFailure { ui.fail(it) }
    }
    DisposableEffect(Unit) { onDispose { ui.store.onBilling = null } }
    fun lim(o: JSONObject, k: String) = if (o.isNull(k)) "∞" else o.get(k).toString()
    b?.let { x ->
        Text(x.optString("plan"), Modifier.testTag("billing-plan"))
        Text(x.optString("status"), Modifier.testTag("billing-status"))
        val u = x.getJSONObject("usage")
        val l = x.getJSONObject("limits")
        Text("accounts ${u.optInt("accounts")}/${lim(l, "accounts")}, assistant ${u.optInt("assistantMessages")}/${lim(l, "assistantMessages")}", Modifier.testTag("billing-usage"))
    }
    if (ui.hh.role == "owner") {
        listOf("plus", "family").forEach { p ->
            Btn("billing-upgrade-$p", "Upgrade to $p") {
                ui.run {
                    val r = ui.call("POST", "/billing/checkout", JSONObject().put("plan", p).put("successUrl", "familybudget://billing").put("cancelUrl", "familybudget://billing")) as JSONObject
                    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(r.getString("url"))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }
        }
        Btn("billing-cancel", "Cancel at period end") { ui.run { b = ui.call("POST", "/billing/cancel", JSONObject().put("atPeriodEnd", true)) as JSONObject } }
    }
}
