package com.devbench.budget.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppState
import com.devbench.budget.data.Money
import com.devbench.budget.data.asArr
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.obj
import com.devbench.budget.data.objs
import com.devbench.budget.data.str
import com.devbench.budget.data.text
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64

// ---------- helpers ----------

private fun JsonElement?.objList(): List<JsonObject> = this.asArr()?.mapNotNull { it as? JsonObject } ?: emptyList()

private fun AppState.rest(method: String, path: String, body: JsonElement? = null, onError: ((Exception) -> Unit)? = null, onOk: (JsonElement?) -> Unit) {
    val id = hid ?: return
    bg({ api.call(method, "/api/households/$id$path", body) }, onError, onOk)
}

private fun AppState.restQuiet(path: String, onOk: (JsonElement?) -> Unit) {
    val id = hid ?: return
    bgQuiet({ api.call("GET", "/api/households/$id$path") }, onOk)
}

/**
 * Text-field state whose default is shown as a placeholder (the field itself starts empty unless [prefill]),
 * so typing into it never concatenates with a pre-filled value. [value] is the effective value (default when blank).
 */
class DefState(val placeholder: String, prefill: Boolean) {
    var raw by mutableStateOf(if (prefill) placeholder else "")
    var value: String
        get() = if (raw.isBlank()) placeholder else raw
        set(v) { raw = v }
}

@Composable
private fun st(default: String = "", prefill: Boolean = false): DefState = remember { DefState(default, prefill) }

private fun money(o: JsonObject?, k: String): String = o?.long(k)?.let { Money.format(it) } ?: "—"
private fun opt(list: List<JsonObject>, label: String = "name") = list.map { (it.str("id") ?: "") to (it.str(label) ?: "") }
private fun values(vararg v: String) = v.map { it to it }
private fun cents(s: String): Long? = Money.parse(s)
private fun today(): String = LocalDate.now().toString()

@Composable
fun FamilyOfficeScreen(s: AppState, screen: String) {
    when (screen) {
        "entities" -> EntitiesScreen(s)
        "assets" -> AssetsScreen(s)
        "performance" -> PerformanceScreen(s)
        "payables" -> PayablesScreen(s)
        "forecast" -> ForecastScreen(s)
        "tax" -> TaxScreen(s)
        "accounting" -> AccountingScreen(s)
        "documents" -> DocumentsScreen(s)
        "calendar" -> CalendarScreen(s)
        "legal" -> LegalScreen(s)
        else -> Text("Unknown screen")
    }
}

// ---------- 13. Entities ----------

@Composable
fun EntitiesScreen(s: AppState) {
    var reload by remember { mutableIntStateOf(0) }
    val entities = remember { mutableStateListOf<JsonObject>() }
    var selected by remember { mutableStateOf<String?>(null) }
    var networth by remember { mutableStateOf<JsonObject?>(null) }
    var structure by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    var holdings by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    val name = st(); var type by remember { mutableStateOf("llc") }; val taxId = st()
    var owner by remember { mutableStateOf<String?>(null) }; var owned by remember { mutableStateOf<String?>(null) }
    val percent = st(); val from = st(today()); val sdate = st(today())
    LaunchedEffect(s.hid, reload) { s.rest("GET", "/entities") { entities.clear(); entities.addAll(it.objList()) } }
    LaunchedEffect(selected, reload) {
        val e = selected ?: return@LaunchedEffect
        s.rest("GET", "/entities/$e/networth?asOf=${today()}") { networth = it as? JsonObject }
    }
    Title("Entities")
    if (s.canEdit) {
        Field("entity-name", "Entity name", name.raw, { name.raw = it }, placeholder = name.placeholder)
        Dropdown("entity-type", "Type", values("individual", "trust", "llc", "partnership", "foundation", "other"), type, { type = it })
        Field("entity-taxid", "Tax id", taxId.raw, { taxId.raw = it }, placeholder = taxId.placeholder)
        Btn("entity-add", "Add entity") {
            s.rest("POST", "/entities", jobj("name" to name.value.trim(), "type" to type, "taxId" to taxId.value.trim().ifEmpty { null })) { name.value = ""; taxId.value = ""; reload++ }
        }
    }
    entities.forEach { e ->
        val id = e.str("id") ?: ""
        ItemRow("entity-row", onClick = { selected = id; networth = null }) {
            Line {
                Text((if (selected == id) "▶ " else "") + (e.str("name") ?: ""), modifier = Modifier.weight(1f))
                Text("(${e.str("type") ?: ""})", fontSize = 12.sp, color = Color.Gray)
            }
            if (selected == id) Line { Text("net worth", fontSize = 12.sp); Tagged("entity-networth", money(networth, "total")) }
        }
    }
    if (s.canEdit) {
        Title("Ownership")
        Dropdown("own-owner", "Owner", opt(entities), owner, { owner = it })
        Dropdown("own-owned", "Owned", opt(entities), owned, { owned = it })
        Field("own-percent", "Percent", percent.raw, { percent.raw = it }, placeholder = percent.placeholder)
        Field("own-from", "From (YYYY-MM-DD)", from.raw, { from.raw = it }, placeholder = from.placeholder)
        Btn("own-add", "Add ownership") {
            s.rest("POST", "/ownerships", jobj("ownerId" to owner, "ownedId" to owned, "percent" to percent.value.trim(), "from" to from.value.trim(), "to" to null)) { percent.value = ""; reload++ }
        }
    }
    Title("Structure")
    Field("structure-date", "As of (YYYY-MM-DD)", sdate.raw, { sdate.raw = it }, placeholder = sdate.placeholder)
    Btn("structure-show", "Show structure") {
        val d = sdate.value.trim()
        val sel = selected
        s.rest("GET", "/structure?asOf=$d") { r ->
            structure = (r as? JsonObject)?.objs("entities") ?: emptyList()
            if (sel != null) s.rest("GET", "/entities/$sel/networth?asOf=$d") { n ->
                holdings = (n as? JsonObject)?.objs("holdings")?.associate { (it.str("entityId") ?: "") to (it.str("effectivePercent") ?: "") } ?: emptyMap()
            } else holdings = emptyMap()
        }
    }
    structure.forEach { e ->
        val id = e.str("id") ?: ""
        val pct = holdings[id] ?: if (selected == id) "100.000000" else e.objs("owners").joinToString(", ") { it.str("percent") ?: "" }.ifEmpty { "—" }
        ItemRow("structure-row") {
            Line { Text(e.str("name") ?: "", modifier = Modifier.weight(1f)); Tagged("structure-percent", pct) }
        }
    }
}

// ---------- 14. Assets ----------

@Composable
fun AssetsScreen(s: AppState) {
    var reload by remember { mutableIntStateOf(0) }
    val assets = remember { mutableStateListOf<JsonObject>() }
    val valuesMap = remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var selected by remember { mutableStateOf<String?>(null) }
    var metrics by remember { mutableStateOf<JsonObject?>(null) }
    val name = st(); var kind by remember { mutableStateOf("real_estate") }; val currency = st(s.baseCurrency)
    val acquired = st(today()); val cost = st(); val commitment = st()
    val vdate = st(today()); val vvalue = st()
    val fdate = st(today()); var ftype by remember { mutableStateOf("call") }; val famount = st()
    LaunchedEffect(s.hid, reload) {
        s.rest("GET", "/assets") { r ->
            val list = r.objList()
            assets.clear(); assets.addAll(list)
            list.forEach { a ->
                val id = a.str("id") ?: ""
                s.restQuiet("/assets/$id/value") { v -> valuesMap.value = valuesMap.value + (id to money(v as? JsonObject, "value")) }
            }
        }
    }
    LaunchedEffect(selected, reload) {
        val id = selected ?: return@LaunchedEffect
        metrics = null
        if (assets.firstOrNull { it.str("id") == id }?.str("kind") == "private_fund") s.restQuiet("/assets/$id/fund") { metrics = it as? JsonObject }
    }
    Title("Assets")
    if (s.canEdit) {
        Field("asset-name", "Asset name", name.raw, { name.raw = it }, placeholder = name.placeholder)
        Dropdown("asset-kind", "Kind", values("real_estate", "private_fund", "art", "vehicle", "other"), kind, { kind = it })
        Field("asset-currency", "Currency", currency.raw, { currency.raw = it }, placeholder = currency.placeholder)
        Field("asset-acquired", "Acquired (YYYY-MM-DD)", acquired.raw, { acquired.raw = it }, placeholder = acquired.placeholder)
        Field("asset-cost", "Acquisition cost", cost.raw, { cost.raw = it }, placeholder = cost.placeholder)
        Field("asset-commitment", "Commitment (funds)", commitment.raw, { commitment.raw = it }, placeholder = commitment.placeholder)
        Btn("asset-add", "Add asset") {
            val c = cents(cost.value.ifBlank { "0" }) ?: return@Btn run { s.formError = "VALIDATION: invalid cost" }
            val cm = if (commitment.value.isBlank()) null else cents(commitment.value) ?: return@Btn run { s.formError = "VALIDATION: invalid commitment" }
            s.rest("POST", "/assets", jobj(
                "name" to name.value.trim(), "kind" to kind, "entityId" to null, "currency" to currency.value.trim().uppercase(),
                "acquiredDate" to acquired.value.trim(), "acquisitionCost" to c, "disposedDate" to null, "disposalProceeds" to null,
                "commitment" to (if (kind == "private_fund") cm else null),
            )) { name.value = ""; cost.value = ""; commitment.value = ""; reload++ }
        }
    }
    assets.forEach { a ->
        val id = a.str("id") ?: ""
        ItemRow("asset-row", onClick = { selected = id }) {
            Line {
                Text((if (selected == id) "▶ " else "") + (a.str("name") ?: ""), modifier = Modifier.weight(1f))
                Text(a.str("currency") ?: "", fontSize = 12.sp, color = Color.Gray)
                Tagged("asset-value", valuesMap.value[id] ?: "—")
            }
        }
    }
    val sel = assets.firstOrNull { it.str("id") == selected }
    if (sel != null) {
        Title("Selected: ${sel.str("name")}")
        if (s.canEdit) {
            Field("valuation-date", "Valuation date", vdate.raw, { vdate.raw = it }, placeholder = vdate.placeholder)
            Field("valuation-value", "Valuation value", vvalue.raw, { vvalue.raw = it }, placeholder = vvalue.placeholder)
            Btn("valuation-add", "Add valuation") {
                val v = cents(vvalue.value) ?: return@Btn run { s.formError = "VALIDATION: invalid value" }
                s.rest("POST", "/valuations", jobj("assetId" to selected, "date" to vdate.value.trim(), "value" to v, "source" to "")) { vvalue.value = ""; reload++ }
            }
        }
        if (sel.str("kind") == "private_fund") {
            if (s.canEdit) {
                Field("fundflow-date", "Flow date", fdate.raw, { fdate.raw = it }, placeholder = fdate.placeholder)
                Dropdown("fundflow-type", "Flow type", values("call", "distribution", "fee"), ftype, { ftype = it })
                Field("fundflow-amount", "Flow amount", famount.raw, { famount.raw = it }, placeholder = famount.placeholder)
                Btn("fundflow-add", "Add flow") {
                    val v = cents(famount.value) ?: return@Btn run { s.formError = "VALIDATION: invalid amount" }
                    s.rest("POST", "/fundflows", jobj("assetId" to selected, "date" to fdate.value.trim(), "type" to ftype, "amount" to v)) { famount.value = ""; reload++ }
                }
            }
            val m = metrics
            Tagged("fund-metrics", if (m == null) "DPI — TVPI — IRR —" else "DPI ${m["dpi"].text().ifEmpty { "—" }} TVPI ${m["tvpi"].text().ifEmpty { "—" }} IRR ${m["irr"].text().ifEmpty { "—" }} RVPI ${m["rvpi"].text().ifEmpty { "—" }}")
        }
    }
}

// ---------- 15. Performance ----------

@Composable
fun PerformanceScreen(s: AppState) {
    var account by remember { mutableStateOf<String?>(null) }
    val from = st(java.time.YearMonth.now().toString()); val to = st(java.time.YearMonth.now().toString())
    var result by remember { mutableStateOf<JsonObject?>(null) }
    val accounts = s.list("account")
    Title("Performance")
    Dropdown("perf-account", "Account", opt(accounts), account, { account = it })
    Field("perf-from", "From (YYYY-MM)", from.raw, { from.raw = it }, placeholder = from.placeholder)
    Field("perf-to", "To (YYYY-MM)", to.raw, { to.raw = it }, placeholder = to.placeholder)
    Btn("perf-show", "Show") {
        val acc = account ?: accounts.firstOrNull()?.str("id") ?: return@Btn run { s.formError = "VALIDATION: account is required" }
        s.rest("GET", "/accounts/$acc/performance?from=${from.value.trim()}&to=${to.value.trim()}", onError = { result = null }) { result = it as? JsonObject }
    }
    result?.let { r ->
        r.objs("months").forEach { m ->
            ItemRow("perf-row") {
                Line {
                    Tagged("perf-month", m.str("month") ?: "")
                    Text("BMV ${money(m, "bmv")} EMV ${money(m, "emv")}", fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Tagged("perf-return", m["return"].text().ifEmpty { "—" })
                }
            }
        }
        Line { Text("TWR"); Tagged("perf-twr", r["twr"].text().ifEmpty { "—" }) }
        Line { Text("IRR"); Tagged("perf-irr", r["irr"].text().ifEmpty { "—" }) }
    }
}

// ---------- 16. Payables ----------

@Composable
fun PayablesScreen(s: AppState) {
    var reload by remember { mutableIntStateOf(0) }
    val vendors = remember { mutableStateListOf<JsonObject>() }
    val bills = remember { mutableStateListOf<JsonObject>() }
    var overdue by remember { mutableStateOf(false) }
    val vname = st(); val vcountry = st(); val viban = st(); var vcat by remember { mutableStateOf<String?>(null) }
    var bvendor by remember { mutableStateOf<String?>(null) }; var baccount by remember { mutableStateOf<String?>(null) }
    var bcat by remember { mutableStateOf<String?>(null) }
    val bnumber = st(); val bissue = st(today()); val bdue = st(today()); val bamount = st()
    val reason = st(); val payDate = st(today())
    val pmin = st(); val papprovals = st("1")
    val rules = remember { mutableStateListOf<JsonObject>() }
    val accounts = s.list("account")
    val expenseCats = s.list("category").filter { it.str("kind") == "expense" }
    LaunchedEffect(s.hid, reload, overdue) {
        s.rest("GET", "/vendors") { vendors.clear(); vendors.addAll(it.objList()) }
        s.rest("GET", "/bills" + if (overdue) "?overdue=true" else "") { bills.clear(); bills.addAll(it.objList()) }
    }
    LaunchedEffect(s.hid) { s.restQuiet("/approval-policy") { r -> rules.clear(); rules.addAll((r as? JsonObject)?.objs("rules") ?: emptyList()) } }
    fun action(id: String, act: String, body: JsonObject? = null) = s.rest("POST", "/bills/$id/$act", body ?: jobj()) { reload++ }
    Title("Vendors")
    if (s.canEdit) {
        Field("vendor-name", "Vendor name", vname.raw, { vname.raw = it }, placeholder = vname.placeholder)
        Field("vendor-country", "Country (XX)", vcountry.raw, { vcountry.raw = it }, placeholder = vcountry.placeholder)
        Field("vendor-iban", "IBAN", viban.raw, { viban.raw = it }, placeholder = viban.placeholder)
        Dropdown("vendor-category", "Default category", opt(expenseCats), vcat, { vcat = it })
        Btn("vendor-add", "Add vendor") {
            s.rest("POST", "/vendors", jobj(
                "name" to vname.value.trim(), "country" to vcountry.value.trim().uppercase(),
                "iban" to viban.value.trim().ifEmpty { null }, "defaultCategoryId" to (vcat ?: expenseCats.firstOrNull()?.str("id")),
            )) { vname.value = ""; viban.value = ""; reload++ }
        }
    }
    vendors.forEach { v -> ItemRow("vendor-row") { Line { Text(v.str("name") ?: "", Modifier.weight(1f)); Text(v.str("country") ?: "", fontSize = 12.sp) } } }
    Title("Bills")
    if (s.canEdit) {
        Dropdown("bill-vendor", "Vendor", opt(vendors), bvendor, { bvendor = it })
        Dropdown("bill-account", "Pay from account", opt(accounts), baccount, { baccount = it })
        Dropdown("bill-category", "Category (optional)", opt(expenseCats), bcat, { bcat = it })
        Field("bill-number", "Bill number", bnumber.raw, { bnumber.raw = it }, placeholder = bnumber.placeholder)
        Field("bill-issue", "Issue date", bissue.raw, { bissue.raw = it }, placeholder = bissue.placeholder)
        Field("bill-due", "Due date", bdue.raw, { bdue.raw = it }, placeholder = bdue.placeholder)
        Field("bill-amount", "Amount", bamount.raw, { bamount.raw = it }, placeholder = bamount.placeholder)
        Btn("bill-add", "Add bill") {
            val amt = cents(bamount.value) ?: return@Btn run { s.formError = "VALIDATION: invalid amount" }
            val body = linkedMapOf<String, Any?>(
                "vendorId" to (bvendor ?: vendors.firstOrNull()?.str("id")), "accountId" to (baccount ?: accounts.firstOrNull()?.str("id")),
                "entityId" to null, "number" to bnumber.value.trim(), "issueDate" to bissue.value.trim(), "dueDate" to bdue.value.trim(), "amount" to amt,
            )
            if (bcat != null) body["categoryId"] = bcat
            s.rest("POST", "/bills", com.devbench.budget.data.toJson(body)) { bnumber.value = ""; bamount.value = ""; reload++ }
        }
    }
    Toggle("bill-filter-overdue", "Overdue only", overdue, { overdue = it }, checkbox = true)
    bills.forEach { b ->
        val id = b.str("id") ?: ""
        val status = b.str("status") ?: ""
        ItemRow("bill-row") {
            Line {
                Text(b.str("number") ?: "", Modifier.weight(1f))
                Text(money(b, "amount"))
                Tagged("bill-status", status)
            }
            Text("due ${b.str("dueDate") ?: ""}", fontSize = 12.sp, color = Color.Gray)
            if (s.canEdit) {
                Line {
                    if (status == "draft") SmallBtn("bill-submit", "Submit") { action(id, "submit") }
                    if (status == "pending") SmallBtn("bill-approve", "Approve") { action(id, "approve") }
                    if (status == "pending") SmallBtn("bill-reject", "Reject") { action(id, "reject", jobj("reason" to reason.value.trim())) }
                    if (status in listOf("draft", "pending", "approved")) SmallBtn("bill-cancel", "Cancel") { action(id, "cancel") }
                    if (status == "approved") SmallBtn("bill-pay", "Pay") { action(id, "pay", jobj("date" to payDate.value.trim())) }
                }
                if (status == "pending") Field("bill-reject-reason", "Reject reason", reason.raw, { reason.raw = it }, placeholder = reason.placeholder)
                if (status == "approved") Field("bill-pay-date", "Pay date", payDate.raw, { payDate.raw = it }, placeholder = payDate.placeholder)
            }
        }
    }
    if (s.isOwner) {
        Title("Approval policy")
        rules.forEach { r -> Text("≥ ${money(r, "minAmount")}: ${r.long("approvals")} approvals", fontSize = 13.sp) }
        Field("policy-min", "Min amount", pmin.raw, { pmin.raw = it }, placeholder = pmin.placeholder)
        Field("policy-approvals", "Approvals", papprovals.raw, { papprovals.raw = it }, placeholder = papprovals.placeholder)
        SmallBtn("policy-add-rule", "Add rule") {
            val m = cents(pmin.value.ifBlank { "0" }); val a = papprovals.value.trim().toLongOrNull()
            if (m == null || a == null) s.formError = "VALIDATION: invalid rule"
            else { rules.removeAll { it.long("minAmount") == m }; rules.add(jobj("minAmount" to m, "approvals" to a)); pmin.value = "" }
        }
        Btn("policy-save", "Save policy") {
            s.rest("PUT", "/approval-policy", jobj("rules" to rules.toList())) { r -> rules.clear(); rules.addAll((r as? JsonObject)?.objs("rules") ?: emptyList()) }
        }
    }
}

// ---------- 17. Forecast ----------

@Composable
fun ForecastScreen(s: AppState) {
    var account by remember { mutableStateOf<String?>(null) }
    val from = st(today()); val to = st(LocalDate.now().plusDays(30).toString())
    var r by remember { mutableStateOf<JsonObject?>(null) }
    val accounts = s.list("account")
    Title("Forecast")
    Dropdown("fc-account", "Account", opt(accounts), account, { account = it })
    Field("fc-from", "From", from.raw, { from.raw = it }, placeholder = from.placeholder)
    Field("fc-to", "To", to.raw, { to.raw = it }, placeholder = to.placeholder)
    Btn("fc-show", "Show forecast") {
        val acc = account ?: accounts.firstOrNull()?.str("id") ?: return@Btn run { s.formError = "VALIDATION: account is required" }
        s.rest("GET", "/accounts/$acc/forecast?from=${from.value.trim()}&to=${to.value.trim()}", onError = { r = null }) { r = it as? JsonObject }
    }
    r?.let { f ->
        Line { Text("opening"); Tagged("fc-opening", money(f, "opening")) }
        Line { Text("closing"); Tagged("fc-closing", money(f, "closing")) }
        Line { Text("min"); Tagged("fc-min", f.obj("min")?.let { money(it, "balance") } ?: "—"); Text(f.obj("min")?.str("date") ?: "", fontSize = 12.sp, color = Color.Gray) }
        Line { Text("first negative"); Tagged("fc-first-negative", f.str("firstNegative") ?: "—") }
        f.objs("points").forEach { p ->
            ItemRow("fc-point") { Line { Text(p.str("date") ?: "", Modifier.weight(1f)); Tagged("fc-balance", money(p, "balance")) } }
        }
    }
}

// ---------- 18. Tax ----------

@Composable
fun TaxScreen(s: AppState) {
    var tab by remember { mutableStateOf("ndfl") }
    val main = st(); val inv = st(); var resident by remember { mutableStateOf(true) }
    val irIncome = st(); var situation by remember { mutableStateOf("single") }; val parts = st("1")
    val ifiValue = st(); var ifiMain by remember { mutableStateOf(false) }; val debts = st("0")
    val ifiAssets = remember { mutableStateListOf<JsonObject>() }
    var result by remember { mutableStateOf<String?>(null) }
    var basis by remember { mutableStateOf<List<String>>(emptyList()) }
    Title("Tax calculators")
    Line {
        SmallBtn("tax-tab-ndfl", "НДФЛ") { tab = "ndfl"; result = null }
        SmallBtn("tax-tab-ir", "IR") { tab = "ir"; result = null }
        SmallBtn("tax-tab-ifi", "IFI") { tab = "ifi"; result = null }
    }
    when (tab) {
        "ndfl" -> {
            Field("tax-ndfl-main", "Main base (RUB)", main.raw, { main.raw = it }, placeholder = main.placeholder)
            Field("tax-ndfl-investment", "Investment base (RUB)", inv.raw, { inv.raw = it }, placeholder = inv.placeholder)
            Toggle("tax-ndfl-resident", "Resident", resident, { resident = it }, checkbox = true)
        }
        "ir" -> {
            Field("tax-ir-income", "Income (EUR)", irIncome.raw, { irIncome.raw = it }, placeholder = irIncome.placeholder)
            Dropdown("tax-ir-situation", "Situation", values("single", "couple"), situation, { situation = it })
            Field("tax-ir-parts", "Parts", parts.raw, { parts.raw = it }, placeholder = parts.placeholder)
        }
        else -> {
            ifiAssets.forEach { a -> Text("asset ${a.long("value")} EUR" + if (a["mainResidence"].text() == "true") " (main residence)" else "", fontSize = 13.sp) }
            Field("tax-ifi-asset-value", "Asset value (EUR)", ifiValue.raw, { ifiValue.raw = it }, placeholder = ifiValue.placeholder)
            Toggle("tax-ifi-asset-main", "Main residence", ifiMain, { ifiMain = it }, checkbox = true)
            SmallBtn("tax-ifi-asset-add", "Add asset") {
                val v = ifiValue.value.trim().toLongOrNull()
                if (v == null) s.formError = "VALIDATION: invalid value" else { ifiAssets.add(jobj("value" to v, "mainResidence" to ifiMain)); ifiValue.value = ""; ifiMain = false }
            }
            Field("tax-ifi-debts", "Debts (EUR)", debts.raw, { debts.raw = it }, placeholder = debts.placeholder)
        }
    }
    Btn("tax-calc", "Calculate") {
        when (tab) {
            "ndfl" -> {
                val m = cents(main.value.ifBlank { "0" }); val i = cents(inv.value.ifBlank { "0" })
                if (m == null || i == null) { s.formError = "VALIDATION: invalid amount"; return@Btn }
                s.rest("POST", "/tax/ru/ndfl", jobj("year" to 2026, "resident" to resident, "main" to m, "investment" to i)) { r ->
                    val o = r as? JsonObject; result = money(o, "total"); basis = o?.arr("basis") ?: emptyList()
                }
            }
            "ir" -> {
                val inc = irIncome.value.trim().toLongOrNull() ?: run { s.formError = "VALIDATION: invalid income"; return@Btn }
                s.rest("POST", "/tax/fr/ir", jobj("year" to 2025, "income" to inc, "situation" to situation, "parts" to parts.raw.trim().ifEmpty { if (situation == "couple") "2" else "1" })) { r ->
                    val o = r as? JsonObject; result = o?.get("net").text(); basis = o?.arr("basis") ?: emptyList()
                }
            }
            else -> {
                val pendingValue = ifiValue.value.trim().toLongOrNull()
                val list = ifiAssets.toList() + listOfNotNull(pendingValue?.let { jobj("value" to it, "mainResidence" to ifiMain) })
                val d = debts.value.trim().ifEmpty { "0" }.toLongOrNull() ?: run { s.formError = "VALIDATION: invalid debts"; return@Btn }
                s.rest("POST", "/tax/fr/ifi", jobj("year" to 2026, "assets" to list, "debts" to d)) { r ->
                    val o = r as? JsonObject; result = o?.get("tax").text(); basis = o?.arr("basis") ?: emptyList()
                }
            }
        }
    }
    result?.let {
        Line { Text("Result:"); Tagged("tax-result", it, bold = true) }
        Tagged("tax-basis", basis.joinToString("\n"))
    }
}

private fun JsonObject.arr(k: String): List<String> = (this[k] as? kotlinx.serialization.json.JsonArray)?.map { it.text() } ?: emptyList()

// ---------- 19. Accounting ----------

class JeLine { var account by mutableStateOf<String?>(null); var debit by mutableStateOf(""); var credit by mutableStateOf("") }

@Composable
fun AccountingScreen(s: AppState) {
    var reload by remember { mutableIntStateOf(0) }
    val entities = remember { mutableStateListOf<JsonObject>() }
    var entity by remember { mutableStateOf<String?>(null) }
    var books by remember { mutableStateOf<JsonObject?>(null) }
    val chart = remember { mutableStateListOf<JsonObject>() }
    val entries = remember { mutableStateListOf<JsonObject>() }
    var framework by remember { mutableStateOf("ru") }; val currency = st("RUB")
    val jdate = st(today()); var journal by remember { mutableStateOf("OD") }; val jlabel = st(); val jpiece = st()
    val lines = remember { mutableStateListOf(JeLine(), JeLine()) }
    val tbFrom = st("${LocalDate.now().year}-01-01"); val tbTo = st("${LocalDate.now().year}-12-31")
    var tb by remember { mutableStateOf<JsonObject?>(null) }
    val isYear = st(LocalDate.now().year.toString()); var isResult by remember { mutableStateOf<String?>(null) }
    val closeYear = st(LocalDate.now().year.toString())
    var vat by remember { mutableStateOf<String?>(null) }
    var fec by remember { mutableStateOf<String?>(null) }
    var consParent by remember { mutableStateOf<String?>(null) }; val consYear = st(LocalDate.now().year.toString())
    var cons by remember { mutableStateOf<JsonObject?>(null) }
    LaunchedEffect(s.hid) { s.rest("GET", "/entities") { entities.clear(); entities.addAll(it.objList()) } }
    LaunchedEffect(entity, reload) {
        val e = entity ?: return@LaunchedEffect
        s.restQuiet("/entities/$e/books") { books = it as? JsonObject }
        s.restQuiet("/entities/$e/chart") { r -> chart.clear(); chart.addAll(r.objList()) }
        s.restQuiet("/entities/$e/entries") { r -> entries.clear(); entries.addAll(r.objList()) }
    }
    val e = entity
    Title("Accounting")
    Dropdown("acc-entity", "Entity", opt(entities.filter { it.str("type") != "individual" }), entity, { entity = it; books = null; chart.clear(); entries.clear() })
    if (e == null) return
    Text("Books: " + (books?.let { "${it.str("framework")} ${it.str("currency")} closed ${it["closedYears"].text()}" } ?: "none"), fontSize = 12.sp)
    if (s.isOwner) {
        Dropdown("acc-framework", "Framework", values("ru", "fr"), framework, { framework = it })
        Field("acc-currency", "Books currency", currency.raw, { currency.raw = it }, placeholder = currency.placeholder)
        Btn("acc-books-save", "Save books") {
            s.rest("PUT", "/entities/$e/books", jobj("framework" to framework, "currency" to currency.raw.trim().ifEmpty { if (framework == "fr") "EUR" else "RUB" }.uppercase())) { books = it as? JsonObject; reload++ }
        }
    }
    val codes = chart.map { (it.str("code") ?: "") }
    val leaves = codes.filter { c -> codes.none { it != c && it.startsWith(c) && (it.length > c.length) && (it[c.length] == '.' || books?.str("framework") == "fr") } }
    if (s.canEdit) {
        Title("Journal entry")
        Field("je-date", "Date", jdate.raw, { jdate.raw = it }, placeholder = jdate.placeholder)
        Dropdown("je-journal", "Journal", values("AC", "VE", "BQ", "OD"), journal, { journal = it })
        Field("je-label", "Label", jlabel.raw, { jlabel.raw = it }, placeholder = jlabel.placeholder)
        Field("je-piece", "Piece ref", jpiece.raw, { jpiece.raw = it }, placeholder = jpiece.placeholder)
        lines.forEachIndexed { i, l ->
            Column(Modifier.padding(start = 8.dp)) {
                Text("Line ${i + 1}", fontSize = 12.sp, color = Color.Gray)
                Dropdown("je-line-account", "Account", leaves.map { it to it }, l.account, { l.account = it })
                Field("je-line-debit", "Debit", l.debit, { l.debit = it })
                Field("je-line-credit", "Credit", l.credit, { l.credit = it })
            }
        }
        SmallBtn("je-line-add", "Add line") { lines.add(JeLine()) }
        Btn("je-post", "Post entry") {
            val ls = lines.map { l ->
                val d = cents(l.debit.ifBlank { "0" }); val c = cents(l.credit.ifBlank { "0" })
                if (d == null || c == null) { s.formError = "VALIDATION: invalid line amount"; return@Btn }
                jobj("account" to l.account, "debit" to d, "credit" to c, "label" to null, "partnerId" to null)
            }
            s.rest("POST", "/entities/$e/entries", jobj("date" to jdate.value.trim(), "journal" to journal, "label" to jlabel.value.trim(), "pieceRef" to jpiece.value.trim(), "lines" to ls)) {
                jlabel.value = ""; jpiece.value = ""; lines.clear(); lines.add(JeLine()); lines.add(JeLine()); reload++
            }
        }
    }
    entries.forEach { en ->
        ItemRow("je-row") {
            Line {
                Text("#${en.long("number") ?: ""}")
                Text(en.str("date") ?: "")
                Text(en.str("label") ?: "", Modifier.weight(1f))
                if (s.canEdit && en.str("reversalOf") == null) SmallBtn("je-reverse", "Reverse") {
                    s.rest("POST", "/entities/$e/entries/${en.str("id")}/reverse", jobj("date" to jdate.value.trim())) { reload++ }
                }
            }
        }
    }
    Title("Trial balance")
    Field("tb-from", "From", tbFrom.raw, { tbFrom.raw = it }, placeholder = tbFrom.placeholder)
    Field("tb-to", "To", tbTo.raw, { tbTo.raw = it }, placeholder = tbTo.placeholder)
    Line {
        Btn("tb-show", "Show TB") { s.rest("GET", "/entities/$e/trial-balance?from=${tbFrom.value.trim()}&to=${tbTo.value.trim()}") { tb = it as? JsonObject } }
        Btn("vat-show", "VAT") { s.rest("GET", "/entities/$e/vat?from=${tbFrom.value.trim()}&to=${tbTo.value.trim()}") { vat = money(it as? JsonObject, "net") } }
    }
    vat?.let { Line { Text("VAT net"); Tagged("vat-net", it) } }
    val cols = listOf("openingDebit", "openingCredit", "debit", "credit", "closingDebit", "closingCredit")
    tb?.let { t ->
        t.objs("rows").forEach { r -> ItemRow("tb-row") { Text("${r.str("code")} ${r.str("name") ?: ""}"); Text(cols.joinToString(" ") { money(r, it) }, fontSize = 12.sp) } }
        Tagged("tb-totals", cols.joinToString(" ") { money(t.obj("totals"), it) })
    }
    Title("Income statement")
    Field("is-year", "Year", isYear.raw, { isYear.raw = it }, placeholder = isYear.placeholder)
    Btn("is-show", "Show result") {
        s.rest("GET", "/entities/$e/income-statement?year=${isYear.value.trim()}") { r ->
            val o = r as? JsonObject
            isResult = "revenue ${money(o, "revenue")} expenses ${money(o, "expenses")} result ${money(o, "result")}"
        }
    }
    isResult?.let { Tagged("is-result", it) }
    if (s.isOwner) {
        Field("close-year", "Year to close", closeYear.raw, { closeYear.raw = it }, placeholder = closeYear.placeholder)
        Btn("close-year-run", "Close year") { s.rest("POST", "/entities/$e/close-year", jobj("year" to closeYear.value.trim().toLongOrNull())) { reload++ } }
    }
    if (books?.str("framework") == "fr") {
        Btn("fec-download", "Download FEC") {
            val id = s.hid ?: return@Btn
            s.bg({ s.api.text("/api/households/$id/entities/$e/fec?year=${closeYear.value.trim()}") }) { txt -> fec = "FEC: ${txt.split("\r\n").count { it.isNotEmpty() }} lines" }
        }
        fec?.let { Text(it, fontSize = 12.sp) }
    }
    Title("Consolidation")
    Dropdown("cons-parent", "Parent", opt(entities.filter { it.str("type") != "individual" }), consParent, { consParent = it })
    Field("cons-year", "Year", consYear.raw, { consYear.raw = it }, placeholder = consYear.placeholder)
    Btn("cons-show", "Consolidate") {
        val p = consParent ?: e
        s.rest("GET", "/consolidation?parentId=$p&year=${consYear.value.trim()}", onError = { cons = null }) { cons = it as? JsonObject }
    }
    cons?.let { c ->
        c.objs("accounts").forEach { a -> ItemRow("cons-account-row") { Line { Text(a.str("code") ?: "", Modifier.weight(1f)); Text(money(a, "balance")) } } }
        Line { Text("Minority"); Tagged("cons-minority", money(c, "totalMinority")) }
    }
}

// ---------- 20. Documents ----------

@Composable
fun DocumentsScreen(s: AppState) {
    var reload by remember { mutableIntStateOf(0) }
    val docs = remember { mutableStateListOf<JsonObject>() }
    val entities = remember { mutableStateListOf<JsonObject>() }
    val folder = st("/"); val file = st(); val content = st()
    var entity by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<String?>(null) }
    var versions by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    var downloaded by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(s.hid, reload, folder.value) {
        val f = folder.value.trim().ifEmpty { "/" }
        s.restQuiet("/documents?folder=${java.net.URLEncoder.encode(f, "UTF-8")}") { r -> docs.clear(); docs.addAll(r.objList()) }
    }
    LaunchedEffect(s.hid) { s.restQuiet("/entities") { r -> entities.clear(); entities.addAll(r.objList()) } }
    LaunchedEffect(selected, reload) { val d = selected ?: return@LaunchedEffect; s.restQuiet("/documents/$d/versions") { versions = it.objList() } }
    fun b64(): String = Base64.getEncoder().encodeToString(content.value.toByteArray())
    Title("Documents")
    Field("doc-folder", "Folder", folder.raw, { folder.raw = it }, placeholder = folder.placeholder)
    if (s.canEdit) {
        Field("doc-file", "File name", file.raw, { file.raw = it }, placeholder = file.placeholder)
        Field("doc-content", "File content (text)", content.raw, { content.raw = it }, placeholder = content.placeholder, singleLine = false)
        Dropdown("doc-entity", "Entity", listOf("" to "(none)") + opt(entities), entity ?: "", { entity = it.ifEmpty { null } })
        Btn("doc-upload", "Upload") {
            s.rest("POST", "/documents", jobj(
                "name" to file.value.trim(), "folder" to folder.value.trim().ifEmpty { "/" }, "entityId" to entity,
                "mime" to "text/plain", "content" to b64(), "legalHold" to false,
            )) { file.value = ""; reload++ }
        }
    }
    docs.forEach { d ->
        val id = d.str("id") ?: ""
        val hold = d["legalHold"].text() == "true"
        ItemRow("doc-row", onClick = { selected = id }) {
            Line {
                Text(d.str("name") ?: "", Modifier.weight(1f))
                Text("v", fontSize = 12.sp); Tagged("doc-version", d.long("version")?.toString() ?: "")
                if (hold) Text("hold", fontSize = 12.sp, color = Color.Red)
            }
            Line {
                SmallBtn("doc-download", "Download") {
                    val hh = s.hid ?: return@SmallBtn
                    s.bg({ s.api.text("/api/households/$hh/documents/$id/content") }) { downloaded = "${d.str("name")}: $it" }
                }
                if (s.canEdit) {
                    SmallBtn("doc-new-version", "New version") { s.rest("PUT", "/documents/$id/content", jobj("content" to b64())) { reload++ } }
                    SmallBtn("doc-delete", "Delete") { s.rest("DELETE", "/documents/$id") { reload++ } }
                }
                if (s.isOwner) SmallBtn("doc-hold", if (hold) "Release hold" else "Legal hold") { s.rest("PATCH", "/documents/$id", jobj("legalHold" to !hold)) { reload++ } }
            }
            if (selected == id) {
                Column(Modifier.padding(4.dp).testTag("doc-versions")) {
                    versions.forEach { v -> Text("v${v.long("version")} ${v.long("size")} bytes ${v.str("createdAt") ?: ""}", fontSize = 12.sp) }
                }
            }
        }
    }
    downloaded?.let { Text(it, fontSize = 12.sp) }
}


// ---------- 21. Calendar ----------

@Composable
fun CalendarScreen(s: AppState) {
    val title = st(); var kind by remember { mutableStateOf("meeting") }
    val start = st("${today()}T09:00"); val tz = st(prefill = true, default = (s.current?.str("timezone")) ?: ZoneId.systemDefault().id.let { if (it == "GMT") "UTC" else it })
    val duration = st("60"); var freq by remember { mutableStateOf("none") }; val interval = st("1"); val count = st(); val reminders = st()
    val from = st(today()); val to = st(LocalDate.now().plusDays(30).toString())
    var items by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    LaunchedEffect(s.hid) { s.restQuiet("") { r -> (r as? JsonObject)?.str("timezone")?.let { if (tz.raw.isBlank() || tz.raw == ZoneId.systemDefault().id) tz.raw = it } } }
    fun show() {
        s.rest("GET", "/calendar?from=${from.value.trim()}T00:00:00.000Z&to=${to.value.trim()}T00:00:00.000Z", onError = { items = emptyList() }) { items = it.objList() }
    }
    Title("Calendar")
    if (s.canEdit) {
        Field("event-title", "Title", title.raw, { title.raw = it }, placeholder = title.placeholder)
        Dropdown("event-kind", "Kind", values("deadline", "meeting", "task"), kind, { kind = it })
        Field("event-start", "Start (YYYY-MM-DDTHH:MM local)", start.raw, { start.raw = it }, placeholder = start.placeholder)
        Field("event-timezone", "Timezone", tz.raw, { tz.raw = it }, placeholder = tz.placeholder)
        Field("event-duration", "Duration (min)", duration.raw, { duration.raw = it }, placeholder = duration.placeholder)
        Dropdown("event-freq", "Repeat", values("none", "weekly", "monthly", "yearly"), freq, { freq = it })
        Field("event-interval", "Interval", interval.raw, { interval.raw = it }, placeholder = interval.placeholder)
        Field("event-count", "Count", count.raw, { count.raw = it }, placeholder = count.placeholder)
        Field("event-reminders", "Reminders (min, comma separated)", reminders.raw, { reminders.raw = it }, placeholder = reminders.placeholder)
        Btn("event-add", "Add event") {
            val rem = reminders.value.split(",").map { it.trim() }.filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: -1 }
            val rec = if (freq == "none") null else mapOf("freq" to freq, "interval" to (interval.value.trim().toLongOrNull() ?: 1), "until" to null, "count" to count.value.trim().toLongOrNull())
            val dur = if (kind == "deadline") 0 else duration.value.trim().toLongOrNull() ?: 0
            s.rest("POST", "/events", jobj(
                "title" to title.value.trim(), "kind" to kind, "start" to start.value.trim(), "timezone" to tz.value.trim(),
                "durationMinutes" to dur, "entityId" to null, "recurrence" to rec, "reminders" to rem,
            )) { title.value = "" }
        }
    }
    Field("cal-from", "From (date)", from.raw, { from.raw = it }, placeholder = from.placeholder)
    Field("cal-to", "To (date)", to.raw, { to.raw = it }, placeholder = to.placeholder)
    Btn("cal-show", "Show calendar") { show() }
    items.forEach { it0 ->
        ItemRow("cal-item") {
            Line { Text(it0.str("title") ?: "", Modifier.weight(1f)); Text("(${it0.str("kind") ?: ""})", fontSize = 12.sp) }
            Tagged("cal-local", "${it0.str("localStart") ?: ""} ${it0.str("timezone") ?: ""}")
            Tagged("cal-utc", it0.str("startUtc") ?: "")
            if (it0.str("source") == "event" && s.canEdit) {
                val done = it0["done"].text() == "true"
                val body = jobj("occurrence" to (it0.long("occurrence") ?: 0))
                if (!done) SmallBtn("cal-complete", "Complete") { s.rest("POST", "/events/${it0.str("id")}/complete", body) { show() } }
                else SmallBtn("cal-reopen", "Reopen") { s.rest("POST", "/events/${it0.str("id")}/reopen", body) { show() } }
            }
        }
    }
}

// ---------- 22. Legal ----------

@Composable
fun LegalScreen(s: AppState) {
    val question = st(); var jurisdiction by remember { mutableStateOf("auto") }
    var consultation by remember { mutableStateOf<JsonObject?>(null) }
    val norms = remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    val lawyers = remember { mutableStateListOf<JsonObject>() }
    var lawyer by remember { mutableStateOf<String?>(null) }
    val date = st(LocalDate.now().plusDays(3).toString())
    var slots by remember { mutableStateOf<List<String>>(emptyList()) }
    var slot by remember { mutableStateOf<String?>(null) }
    val duration = st("30")
    var reload by remember { mutableIntStateOf(0) }
    val bookings = remember { mutableStateListOf<JsonObject>() }
    LaunchedEffect(s.hid) {
        s.restQuiet("/legal/lawyers") { r -> lawyers.clear(); lawyers.addAll(r.objList()) }
        listOf("ru", "fr").forEach { j -> s.restQuiet("/legal/norms?jurisdiction=$j") { r -> norms.value = norms.value + r.objList().associate { (it.str("id") ?: "") to (it.str("title") ?: "") } } }
    }
    LaunchedEffect(s.hid, reload) { s.restQuiet("/legal/bookings") { r -> bookings.clear(); bookings.addAll(r.objList()) } }
    val lw = lawyers.firstOrNull { it.str("id") == (lawyer ?: lawyers.firstOrNull()?.str("id")) }
    val zone = runCatching { ZoneId.of(lw?.str("timezone") ?: "UTC") }.getOrDefault(ZoneId.of("UTC"))
    Title("Legal assistant")
    Field("legal-question", "Question", question.raw, { question.raw = it }, placeholder = question.placeholder, singleLine = false)
    Dropdown("legal-jurisdiction", "Jurisdiction", values("auto", "ru", "fr"), jurisdiction, { jurisdiction = it })
    Btn("legal-ask", "Ask") {
        s.rest("POST", "/legal/consultations", jobj("question" to question.value.trim(), "jurisdiction" to (if (jurisdiction == "auto") null else jurisdiction))) { consultation = it as? JsonObject }
    }
    consultation?.let { c ->
        Column(Modifier.padding(4.dp).testTag("legal-consultation")) {
            Line { Text("Status:"); Tagged("legal-status", c.str("status") ?: "") }
            Tagged("legal-answer", c.str("answer") ?: "")
            (c["citations"] as? kotlinx.serialization.json.JsonArray)?.forEach { ci ->
                val id = ci.text()
                Tagged("legal-citation", "$id ${norms.value[id] ?: ""}".trim())
            }
            c.str("disclaimer")?.let { Tagged("legal-disclaimer", it) }
        }
    }
    Title("Book a lawyer")
    Dropdown("lawyer-select", "Lawyer", opt(lawyers), lawyer ?: lawyers.firstOrNull()?.str("id"), { lawyer = it; slots = emptyList() })
    Field("lawyer-date", "Date (lawyer local)", date.raw, { date.raw = it }, placeholder = date.placeholder)
    Btn("lawyer-slots-show", "Show slots") {
        val l = lw?.str("id") ?: return@Btn
        s.rest("GET", "/legal/lawyers/$l/slots?date=${date.value.trim()}") { r -> slots = r.asArr()?.map { it.text() } ?: emptyList(); slot = null }
    }
    slots.forEach { sl ->
        val local = runCatching { Instant.parse(sl).atZone(zone).toLocalTime().toString().take(5) }.getOrDefault(sl)
        Text(
            local,
            color = if (slot == sl) Color.Black else Color(0xFF1565C0),
            fontWeight = if (slot == sl) androidx.compose.ui.text.font.FontWeight.Bold else null,
            modifier = Modifier.testTag("lawyer-slot").clickable { slot = sl }.padding(horizontal = 12.dp, vertical = 8.dp),
        )
    }
    Field("booking-duration", "Duration (min)", duration.raw, { duration.raw = it }, placeholder = duration.placeholder)
    Btn("booking-create", "Book") {
        val l = lw?.str("id") ?: return@Btn
        val st0 = slot ?: slots.firstOrNull() ?: return@Btn run { s.formError = "VALIDATION: choose a slot" }
        s.rest("POST", "/legal/bookings", jobj("lawyerId" to l, "start" to st0, "durationMinutes" to (duration.value.trim().toLongOrNull() ?: 30), "consultationId" to null)) { reload++ }
    }
    bookings.forEach { b ->
        ItemRow("booking-row") {
            Text(lawyers.firstOrNull { it.str("id") == b.str("lawyerId") }?.str("name") ?: (b.str("lawyerId") ?: ""), fontSize = 12.sp)
            Line {
                Tagged("booking-local", "${b.str("localStart") ?: ""} ${b.str("timezone") ?: ""}")
                Tagged("booking-price", "${money(b, "price")} ${b.str("currency") ?: ""}")
                Tagged("booking-status", b.str("status") ?: "")
            }
            if (b.str("status") == "booked") SmallBtn("booking-cancel", "Cancel booking") { s.rest("POST", "/legal/bookings/${b.str("id")}/cancel", jobj()) { reload++ } }
            if (b["cancellationFee"] != null && b["cancellationFee"].text().isNotEmpty()) Line { Text("fee", fontSize = 12.sp); Tagged("booking-fee", money(b, "cancellationFee")) }
        }
    }
}
