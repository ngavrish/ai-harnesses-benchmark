package com.devbench.budget

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Form state: a map of field tag -> value. */
class Form(initial: Map<String, String>) {
    val values = mutableStateMapOf<String, String>().apply { putAll(initial) }
    operator fun get(k: String) = values[k] ?: ""
}

@Composable
fun F(form: Form, tag: String, label: String = tag) = Field(tag, form[tag], label) { form.values[tag] = it }

@Composable
fun rememberForm(vararg pairs: Pair<String, String>) = remember { Form(pairs.toMap()) }

@Composable
fun rememberList(ui: UiCtx, path: String, reload: Int = 0): MutableList<JSONObject> {
    val list = remember(path) { mutableStateListOf<JSONObject>() }
    LaunchedEffect(path, reload) {
        runCatching { ui.call("GET", path) as JSONArray }.onSuccess { list.clear(); list.addAll(it.objects()) }.onFailure { ui.fail(it) }
    }
    return list
}

private fun money(s: String, name: String): Long = Money.parse(s.ifBlank { "0" }) ?: throw IllegalArgumentException("VALIDATION: invalid $name")
private fun orNull(s: String): Any = if (s.isBlank()) JSONObject.NULL else s.trim()

@Composable
fun OfficeScreen(screen: String, ui: UiCtx) {
    key(screen) {
        when (screen) {
            "entities" -> EntitiesScreen(ui)
            "assets" -> AssetsScreen(ui)
            "performance" -> PerformanceScreen(ui)
            "payables" -> PayablesScreen(ui)
            "forecast" -> ForecastScreen(ui)
            "tax" -> TaxScreen(ui)
            "accounting" -> AccountingScreen(ui)
            "documents" -> DocumentsScreen(ui)
            "calendar" -> CalendarScreen(ui)
            "legal" -> LegalScreen(ui)
        }
    }
}

@Composable
fun EntitiesScreen(ui: UiCtx) {
    var reload by remember { mutableStateOf(0) }
    val list = rememberList(ui, "/entities", reload)
    val f = rememberForm("entity-type" to "llc", "own-from" to today(), "structure-date" to today())
    var owner by remember { mutableStateOf("") }
    var owned by remember { mutableStateOf("") }
    val structure = remember { mutableStateListOf<JSONObject>() }
    val nw = remember { mutableStateMapOf<String, Long>() }
    F(f, "entity-name")
    Picker("entity-type", listOf("individual", "trust", "llc", "partnership", "foundation", "other").map { it to it }, f["entity-type"]) { f.values["entity-type"] = it }
    F(f, "entity-taxid")
    Btn("entity-add", "Add entity") { ui.run { ui.call("POST", "/entities", JSONObject().put("name", f["entity-name"]).put("type", f["entity-type"]).put("taxId", orNull(f["entity-taxid"]))); reload++ } }
    list.forEach { e ->
        Row(Modifier.testTag("entity-row").clickable { ui.run { nw[e.getString("id")] = (ui.call("GET", "/entities/${e.getString("id")}/networth") as JSONObject).getLong("total") } }) {
            Text(e.optString("name"), Modifier.padding(6.dp))
            nw[e.getString("id")]?.let { Text(Money.fmt(it), Modifier.testTag("entity-networth").padding(6.dp)) }
        }
    }
    Picker("own-owner", names(list), owner) { owner = it }
    Picker("own-owned", names(list), owned) { owned = it }
    F(f, "own-percent")
    F(f, "own-from")
    Btn("own-add", "Add ownership") { ui.run { ui.call("POST", "/ownerships", JSONObject().put("ownerId", owner).put("ownedId", owned).put("percent", f["own-percent"]).put("from", f["own-from"])) } }
    F(f, "structure-date")
    Btn("structure-show", "Show structure") {
        ui.run {
            val s = ui.call("GET", "/structure?asOf=${f["structure-date"]}") as JSONObject
            structure.clear(); structure.addAll(s.getJSONArray("entities").objects())
        }
    }
    val byId = list.associate { it.getString("id") to it.optString("name") }
    structure.forEach { e ->
        Row(Modifier.testTag("structure-row")) {
            Text(e.optString("name"), Modifier.padding(4.dp))
            Text(e.getJSONArray("owners").objects().joinToString { "${byId[it.getString("ownerId")] ?: it.getString("ownerId")} ${it.getString("percent")}%" }.ifEmpty { "—" }, Modifier.testTag("structure-percent").padding(4.dp))
        }
    }
}

@Composable
fun AssetsScreen(ui: UiCtx) {
    var reload by remember { mutableStateOf(0) }
    val list = rememberList(ui, "/assets", reload)
    val values = remember { mutableStateMapOf<String, Long>() }
    val f = rememberForm("asset-kind" to "real_estate", "asset-currency" to ui.hh.baseCurrency, "asset-acquired" to today(), "valuation-date" to today(), "fundflow-date" to today(), "fundflow-type" to "call")
    var sel by remember { mutableStateOf<JSONObject?>(null) }
    var metrics by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(list.size, reload) {
        list.forEach { a -> runCatching { values[a.getString("id")] = (ui.call("GET", "/assets/${a.getString("id")}/value") as JSONObject).getLong("value") } }
    }
    suspend fun refreshFund(a: JSONObject) {
        if (a.optString("kind") == "private_fund") metrics = ui.call("GET", "/assets/${a.getString("id")}/fund") as JSONObject
    }
    F(f, "asset-name")
    Picker("asset-kind", listOf("real_estate", "private_fund", "art", "vehicle", "other").map { it to it }, f["asset-kind"]) { f.values["asset-kind"] = it }
    F(f, "asset-currency"); F(f, "asset-acquired"); F(f, "asset-cost"); F(f, "asset-commitment")
    Btn("asset-add", "Add asset") {
        ui.run {
            val fund = f["asset-kind"] == "private_fund"
            ui.call("POST", "/assets", JSONObject().put("name", f["asset-name"]).put("kind", f["asset-kind"]).put("currency", f["asset-currency"]).put("acquiredDate", f["asset-acquired"])
                .put("acquisitionCost", money(f["asset-cost"], "cost")).put("commitment", if (fund) money(f["asset-commitment"], "commitment") else JSONObject.NULL))
            reload++
        }
    }
    list.forEach { a ->
        Row(Modifier.testTag("asset-row").clickable { sel = a; ui.run { refreshFund(a) } }) {
            Text(a.optString("name"), Modifier.padding(6.dp))
            Text(Money.fmt(values[a.getString("id")] ?: a.optLong("acquisitionCost")), Modifier.testTag("asset-value").padding(6.dp))
        }
    }
    val s = sel ?: return
    F(f, "valuation-date"); F(f, "valuation-value")
    Btn("valuation-add", "Add valuation") { ui.run { ui.call("POST", "/valuations", JSONObject().put("assetId", s.getString("id")).put("date", f["valuation-date"]).put("value", money(f["valuation-value"], "value"))); reload++; refreshFund(s) } }
    if (s.optString("kind") == "private_fund") {
        F(f, "fundflow-date")
        Picker("fundflow-type", listOf("call", "distribution", "fee").map { it to it }, f["fundflow-type"]) { f.values["fundflow-type"] = it }
        F(f, "fundflow-amount")
        Btn("fundflow-add", "Add flow") { ui.run { ui.call("POST", "/fundflows", JSONObject().put("assetId", s.getString("id")).put("date", f["fundflow-date"]).put("type", f["fundflow-type"]).put("amount", money(f["fundflow-amount"], "amount"))); refreshFund(s) } }
        metrics?.let { m -> Text("DPI ${m.opt("dpi")} TVPI ${m.opt("tvpi")} IRR ${m.opt("irr")}", Modifier.testTag("fund-metrics")) }
    }
}

@Composable
fun PerformanceScreen(ui: UiCtx) {
    val accounts = ui.store.view("account")
    var acc by remember { mutableStateOf("") }
    val f = rememberForm("perf-from" to today().substring(0, 7), "perf-to" to today().substring(0, 7))
    var r by remember { mutableStateOf<JSONObject?>(null) }
    Picker("perf-account", names(accounts), acc) { acc = it }
    F(f, "perf-from"); F(f, "perf-to")
    Btn("perf-show", "Show") { ui.run { r = ui.call("GET", "/accounts/${acc.ifEmpty { accounts.firstOrNull()?.getString("id") ?: "" }}/performance?from=${f["perf-from"]}&to=${f["perf-to"]}") as JSONObject } }
    r?.let { x ->
        x.getJSONArray("months").objects().forEach { m ->
            Row(Modifier.testTag("perf-row")) {
                Text(m.getString("month"), Modifier.testTag("perf-month").padding(4.dp))
                Text(if (m.isNull("return")) "—" else m.getString("return"), Modifier.testTag("perf-return").padding(4.dp))
            }
        }
        Text(if (x.isNull("twr")) "—" else x.getString("twr"), Modifier.testTag("perf-twr"))
        Text(if (x.isNull("irr")) "—" else x.getString("irr"), Modifier.testTag("perf-irr"))
    }
}

@Composable
fun PayablesScreen(ui: UiCtx) {
    var reload by remember { mutableStateOf(0) }
    var overdue by remember { mutableStateOf(false) }
    val vendors = rememberList(ui, "/vendors", reload)
    val bills = rememberList(ui, if (overdue) "/bills?overdue=true" else "/bills", reload)
    val accounts = ui.store.view("account")
    val f = rememberForm("vendor-country" to "FR", "bill-issue" to today(), "bill-due" to today(), "bill-pay-date" to today(), "policy-min" to "0", "policy-approvals" to "1")
    var vendor by remember { mutableStateOf("") }
    var account by remember { mutableStateOf("") }
    val rules = remember { mutableStateListOf<JSONObject>() }
    fun act(id: String, a: String, body: JSONObject? = null) = ui.run { ui.call("POST", "/bills/$id/$a", body ?: JSONObject()); reload++ }
    F(f, "vendor-name"); F(f, "vendor-country"); F(f, "vendor-iban")
    Btn("vendor-add", "Add vendor") { ui.run { ui.call("POST", "/vendors", JSONObject().put("name", f["vendor-name"]).put("country", f["vendor-country"]).put("iban", orNull(f["vendor-iban"]))); reload++ } }
    vendors.forEach { Text(it.optString("name"), Modifier.testTag("vendor-row")) }
    Picker("bill-vendor", names(vendors), vendor) { vendor = it }
    Picker("bill-account", names(accounts), account) { account = it }
    F(f, "bill-number"); F(f, "bill-issue"); F(f, "bill-due"); F(f, "bill-amount")
    Btn("bill-add", "Add bill") {
        ui.run {
            val v = vendors.firstOrNull { it.getString("id") == vendor } ?: vendors.firstOrNull()
            val cat = v?.optString("defaultCategoryId")?.takeIf { !v.isNull("defaultCategoryId") } ?: ui.store.view("category").firstOrNull { it.optString("kind") == "expense" }?.getString("id")
            ui.call("POST", "/bills", JSONObject().put("vendorId", v?.getString("id") ?: "").put("accountId", account.ifEmpty { accounts.firstOrNull()?.getString("id") ?: "" })
                .put("number", f["bill-number"]).put("issueDate", f["bill-issue"]).put("dueDate", f["bill-due"]).put("amount", money(f["bill-amount"], "amount")).put("categoryId", cat ?: JSONObject.NULL))
            reload++
        }
    }
    Check("bill-filter-overdue", "Overdue only", overdue) { overdue = it }
    F(f, "bill-reject-reason"); F(f, "bill-pay-date")
    bills.forEach { b ->
        val id = b.getString("id")
        val st = b.optString("status")
        Column(Modifier.testTag("bill-row")) {
            Text("${b.optString("number")} ${Money.fmt(b.optLong("amount"))}")
            Text(st, Modifier.testTag("bill-status"))
            Row {
                if (st == "draft") Btn("bill-submit", "Submit") { act(id, "submit") }
                if (st == "pending") Btn("bill-approve", "Approve") { act(id, "approve") }
                if (st == "pending") Btn("bill-reject", "Reject") { act(id, "reject", JSONObject().put("reason", f["bill-reject-reason"])) }
                if (st in listOf("draft", "pending", "approved")) Btn("bill-cancel", "Cancel") { act(id, "cancel") }
                if (st == "approved") Btn("bill-pay", "Pay") { act(id, "pay", JSONObject().put("date", f["bill-pay-date"])) }
            }
        }
    }
    if (ui.hh.role == "owner") {
        F(f, "policy-min"); F(f, "policy-approvals")
        Btn("policy-add-rule", "Add rule") { ui.run { rules.add(JSONObject().put("minAmount", money(f["policy-min"], "minimum")).put("approvals", f["policy-approvals"].toIntOrNull() ?: 1)) } }
        Btn("policy-save", "Save policy") { ui.run { ui.call("PUT", "/approval-policy", JSONObject().put("rules", JSONArray(rules.toList()))) } }
    }
}

@Composable
fun ForecastScreen(ui: UiCtx) {
    val accounts = ui.store.view("account")
    var acc by remember { mutableStateOf("") }
    val f = rememberForm("fc-from" to today(), "fc-to" to today())
    var r by remember { mutableStateOf<JSONObject?>(null) }
    Picker("fc-account", names(accounts), acc) { acc = it }
    F(f, "fc-from"); F(f, "fc-to")
    Btn("fc-show", "Show") { ui.run { r = ui.call("GET", "/accounts/${acc.ifEmpty { accounts.firstOrNull()?.getString("id") ?: "" }}/forecast?from=${f["fc-from"]}&to=${f["fc-to"]}") as JSONObject } }
    r?.let { x ->
        Text(Money.fmt(x.getLong("opening")), Modifier.testTag("fc-opening"))
        Text(Money.fmt(x.getLong("closing")), Modifier.testTag("fc-closing"))
        Text(Money.fmt(x.getJSONObject("min").getLong("balance")), Modifier.testTag("fc-min"))
        Text(if (x.isNull("firstNegative")) "—" else x.getString("firstNegative"), Modifier.testTag("fc-first-negative"))
        x.getJSONArray("points").objects().forEach { p ->
            Row(Modifier.testTag("fc-point")) { Text(p.getString("date"), Modifier.padding(4.dp)); Text(Money.fmt(p.getLong("balance")), Modifier.testTag("fc-balance")) }
        }
    }
}

@Composable
fun TaxScreen(ui: UiCtx) {
    var tab by remember { mutableStateOf("ndfl") }
    val f = rememberForm("tax-ir-situation" to "single", "tax-ir-parts" to "1")
    var resident by remember { mutableStateOf(true) }
    var main by remember { mutableStateOf(false) }
    val assets = remember { mutableStateListOf<JSONObject>() }
    var result by remember { mutableStateOf<Pair<String, List<String>>?>(null) }
    Row { listOf("ndfl", "ir", "ifi").forEach { t -> Btn("tax-tab-$t", t) { tab = t; result = null } } }
    when (tab) {
        "ndfl" -> { F(f, "tax-ndfl-main"); F(f, "tax-ndfl-investment"); Check("tax-ndfl-resident", "Resident", resident) { resident = it } }
        "ir" -> {
            F(f, "tax-ir-income")
            Picker("tax-ir-situation", listOf("single" to "single", "couple" to "couple"), f["tax-ir-situation"]) { f.values["tax-ir-situation"] = it }
            F(f, "tax-ir-parts")
        }
        else -> {
            F(f, "tax-ifi-asset-value")
            Check("tax-ifi-asset-main", "Main residence", main) { main = it }
            Btn("tax-ifi-asset-add", "Add asset") { assets.add(JSONObject().put("value", f["tax-ifi-asset-value"].toLongOrNull() ?: 0).put("mainResidence", main)) }
            Text("${assets.size} assets")
            F(f, "tax-ifi-debts")
        }
    }
    Btn("tax-calc", "Calculate") {
        ui.run {
            val year = if (java.time.Year.now().value >= 2026) 2026 else 2025
            val r: JSONObject
            val value: String
            when (tab) {
                "ndfl" -> {
                    r = ui.call("POST", "/tax/ru/ndfl", JSONObject().put("year", year).put("resident", resident).put("main", money(f["tax-ndfl-main"], "main")).put("investment", money(f["tax-ndfl-investment"], "investment"))) as JSONObject
                    value = Money.fmt(r.getLong("total"))
                }
                "ir" -> {
                    r = ui.call("POST", "/tax/fr/ir", JSONObject().put("year", 2025).put("income", f["tax-ir-income"].toLongOrNull() ?: 0).put("situation", f["tax-ir-situation"]).put("parts", f["tax-ir-parts"])) as JSONObject
                    value = r.get("net").toString()
                }
                else -> {
                    r = ui.call("POST", "/tax/fr/ifi", JSONObject().put("year", 2026).put("assets", JSONArray(assets.toList())).put("debts", f["tax-ifi-debts"].toLongOrNull() ?: 0)) as JSONObject
                    value = r.get("tax").toString()
                }
            }
            val basis = r.getJSONArray("basis")
            result = value to (0 until basis.length()).map { basis.getString(it) }
        }
    }
    result?.let { (v, basis) ->
        Text(v, Modifier.testTag("tax-result"))
        Text(basis.joinToString("\n"), Modifier.testTag("tax-basis"))
    }
}

@Composable
fun AccountingScreen(ui: UiCtx) {
    val ents = rememberList(ui, "/entities")
    var ent by remember { mutableStateOf("") }
    val e = ent.ifEmpty { ents.firstOrNull { it.optString("type") != "individual" }?.getString("id") ?: "" }
    val year = today().substring(0, 4)
    val f = rememberForm("acc-framework" to "fr", "acc-currency" to "EUR", "je-date" to today(), "je-journal" to "OD", "tb-from" to "$year-01-01", "tb-to" to today(), "is-year" to year, "close-year" to year, "cons-year" to year)
    val lines = remember { mutableStateListOf(Triple("", "", ""), Triple("", "", "")) }
    var reload by remember { mutableStateOf(0) }
    val entries = remember { mutableStateListOf<JSONObject>() }
    var tb by remember { mutableStateOf<JSONObject?>(null) }
    var inc by remember { mutableStateOf<JSONObject?>(null) }
    var vat by remember { mutableStateOf<JSONObject?>(null) }
    var cons by remember { mutableStateOf<JSONObject?>(null) }
    var consParent by remember { mutableStateOf("") }
    LaunchedEffect(e, reload) { if (e.isNotEmpty()) runCatching { entries.clear(); entries.addAll((ui.call("GET", "/entities/$e/entries") as JSONArray).objects()) } }
    Picker("acc-entity", names(ents), e) { ent = it }
    Picker("acc-framework", listOf("fr" to "fr", "ru" to "ru"), f["acc-framework"]) { f.values["acc-framework"] = it }
    F(f, "acc-currency")
    Btn("acc-books-save", "Save books") { ui.run { ui.call("PUT", "/entities/$e/books", JSONObject().put("framework", f["acc-framework"]).put("currency", f["acc-currency"])) } }
    F(f, "je-date")
    Picker("je-journal", listOf("AC", "VE", "BQ", "OD").map { it to it }, f["je-journal"]) { f.values["je-journal"] = it }
    F(f, "je-label"); F(f, "je-piece")
    lines.forEachIndexed { i, l ->
        Field("je-line-account", l.first, "Account") { lines[i] = l.copy(first = it) }
        Field("je-line-debit", l.second, "Debit") { lines[i] = l.copy(second = it) }
        Field("je-line-credit", l.third, "Credit") { lines[i] = l.copy(third = it) }
    }
    Btn("je-line-add", "+ line") { lines.add(Triple("", "", "")) }
    Btn("je-post", "Post entry") {
        ui.run {
            val arr = JSONArray(lines.map { JSONObject().put("account", it.first).put("debit", money(it.second, "debit")).put("credit", money(it.third, "credit")) })
            ui.call("POST", "/entities/$e/entries", JSONObject().put("date", f["je-date"]).put("journal", f["je-journal"]).put("label", f["je-label"]).put("pieceRef", f["je-piece"]).put("lines", arr))
            reload++
        }
    }
    entries.forEach { x ->
        Row(Modifier.testTag("je-row")) {
            Text("${x.optInt("number")} ${x.optString("date")} ${x.optString("label")}", Modifier.padding(4.dp))
            Btn("je-reverse", "Reverse") { ui.run { ui.call("POST", "/entities/$e/entries/${x.getString("id")}/reverse", JSONObject().put("date", today())); reload++ } }
        }
    }
    F(f, "tb-from"); F(f, "tb-to")
    Btn("tb-show", "Trial balance") { ui.run { tb = ui.call("GET", "/entities/$e/trial-balance?from=${f["tb-from"]}&to=${f["tb-to"]}") as JSONObject } }
    val cols = listOf("openingDebit", "openingCredit", "debit", "credit", "closingDebit", "closingCredit")
    tb?.let { t ->
        t.getJSONArray("rows").objects().forEach { r -> Text(r.getString("code") + " " + cols.joinToString(" ") { Money.fmt(r.getLong(it)) }, Modifier.testTag("tb-row")) }
        Text(cols.joinToString(" ") { Money.fmt(t.getJSONObject("totals").getLong(it)) }, Modifier.testTag("tb-totals"))
    }
    F(f, "is-year")
    Btn("is-show", "Income statement") { ui.run { inc = ui.call("GET", "/entities/$e/income-statement?year=${f["is-year"]}") as JSONObject } }
    inc?.let { Text("revenue ${Money.fmt(it.getLong("revenue"))} expenses ${Money.fmt(it.getLong("expenses"))} result ${Money.fmt(it.getLong("result"))}", Modifier.testTag("is-result")) }
    F(f, "close-year")
    Btn("close-year-run", "Close year") { ui.run { ui.call("POST", "/entities/$e/close-year", JSONObject().put("year", f["close-year"].toIntOrNull() ?: 0)); reload++ } }
    Btn("vat-show", "VAT") { ui.run { vat = ui.call("GET", "/entities/$e/vat?from=${f["tb-from"]}&to=${f["tb-to"]}") as JSONObject } }
    vat?.let { Text(Money.fmt(it.getLong("net")), Modifier.testTag("vat-net")) }
    Btn("fec-download", "Download FEC") { ui.run { ui.call("GET", "/entities/$e/fec?year=${f["is-year"]}") } }
    Picker("cons-parent", names(ents), consParent) { consParent = it }
    F(f, "cons-year")
    Btn("cons-show", "Consolidate") { ui.run { cons = ui.call("GET", "/consolidation?parentId=${consParent.ifEmpty { e }}&year=${f["cons-year"]}") as JSONObject } }
    cons?.let { c ->
        c.getJSONArray("accounts").objects().forEach { a -> Text("${a.getString("code")} ${Money.fmt(a.getLong("balance"))}", Modifier.testTag("cons-account-row")) }
        Text(Money.fmt(c.getLong("totalMinority")), Modifier.testTag("cons-minority"))
    }
}

@Composable
fun DocumentsScreen(ui: UiCtx) {
    val f = rememberForm("doc-folder" to "/")
    var reload by remember { mutableStateOf(0) }
    val docs = rememberList(ui, "/documents?folder=${java.net.URLEncoder.encode(f["doc-folder"], "UTF-8")}", reload)
    val ents = rememberList(ui, "/entities")
    var ent by remember { mutableStateOf("") }
    var versions by remember { mutableStateOf("") }
    F(f, "doc-folder")
    F(f, "doc-file", "File name")
    Picker("doc-entity", names(ents), ent) { ent = it }
    fun content(): String = android.util.Base64.encodeToString(f["doc-file"].ifBlank { throw IllegalArgumentException("VALIDATION: choose a file") }.toByteArray(), android.util.Base64.NO_WRAP)
    Btn("doc-upload", "Upload") {
        ui.run {
            ui.call("POST", "/documents", JSONObject().put("name", f["doc-file"].substringAfterLast('/')).put("folder", f["doc-folder"]).put("entityId", if (ent.isEmpty()) JSONObject.NULL else ent).put("mime", "text/plain").put("content", content()))
            reload++
        }
    }
    docs.forEach { d ->
        val id = d.getString("id")
        Column(Modifier.testTag("doc-row")) {
            Row { Text(d.optString("name"), Modifier.padding(4.dp)); Text("${d.optInt("version")}", Modifier.testTag("doc-version").padding(4.dp)) }
            Row {
                Btn("doc-download", "Download") { ui.run { Http.call(ui.session.serverUrl, ui.session.token, "GET", "/api/households/${ui.hh.id}/documents/$id/content") } }
                Btn("doc-new-version", "New version") { ui.run { ui.call("PUT", "/documents/$id/content", JSONObject().put("content", content())); reload++ } }
                Btn("doc-delete", "Delete") { ui.run { ui.call("DELETE", "/documents/$id"); reload++ } }
                if (ui.hh.role == "owner") Btn("doc-hold", if (d.optBoolean("legalHold")) "Release" else "Hold") { ui.run { ui.call("PATCH", "/documents/$id", JSONObject().put("legalHold", !d.optBoolean("legalHold"))); reload++ } }
            }
            Text("versions", Modifier.clickable { ui.run { versions = (ui.call("GET", "/documents/$id/versions") as JSONArray).objects().joinToString { "v${it.optInt("version")} ${it.optInt("size")}B" } } })
        }
    }
    if (versions.isNotEmpty()) Text(versions, Modifier.testTag("doc-versions"))
}

@Composable
fun CalendarScreen(ui: UiCtx) {
    var tz by remember { mutableStateOf("UTC") }
    LaunchedEffect(Unit) { runCatching { tz = (ui.call("GET", "") as JSONObject).optString("timezone", "UTC") } }
    val f = rememberForm("event-kind" to "meeting", "event-start" to "${today()}T09:00", "event-duration" to "60", "event-freq" to "none", "event-interval" to "1", "cal-from" to today())
    val items = remember { mutableStateListOf<JSONObject>() }
    suspend fun show() {
        val from = f["cal-from"]
        val to = f["cal-to"].ifBlank { java.time.LocalDate.parse(from).plusDays(31).toString() }
        items.clear(); items.addAll((ui.call("GET", "/calendar?from=${from}T00:00:00Z&to=${to}T00:00:00Z") as JSONArray).objects())
    }
    F(f, "event-title")
    Picker("event-kind", listOf("deadline", "meeting", "task").map { it to it }, f["event-kind"]) { f.values["event-kind"] = it }
    F(f, "event-start")
    Field("event-timezone", f["event-timezone"].ifEmpty { tz }, "Time zone") { f.values["event-timezone"] = it }
    F(f, "event-duration")
    Picker("event-freq", listOf("none", "weekly", "monthly", "yearly").map { it to it }, f["event-freq"]) { f.values["event-freq"] = it }
    F(f, "event-interval"); F(f, "event-count"); F(f, "event-reminders")
    Btn("event-add", "Add event") {
        ui.run {
            val rec: Any = if (f["event-freq"] == "none") JSONObject.NULL else JSONObject().put("freq", f["event-freq"]).put("interval", f["event-interval"].toIntOrNull() ?: 1)
                .put("count", f["event-count"].toIntOrNull() ?: JSONObject.NULL).put("until", JSONObject.NULL)
            val rem = JSONArray(f["event-reminders"].split(",").mapNotNull { it.trim().toIntOrNull() })
            ui.call("POST", "/events", JSONObject().put("title", f["event-title"]).put("kind", f["event-kind"]).put("start", f["event-start"]).put("timezone", f["event-timezone"].ifEmpty { tz })
                .put("durationMinutes", if (f["event-kind"] == "deadline") 0 else f["event-duration"].toIntOrNull() ?: 0).put("recurrence", rec).put("reminders", rem))
            show()
        }
    }
    F(f, "cal-from"); F(f, "cal-to")
    Btn("cal-show", "Show") { ui.run { show() } }
    items.forEach { i ->
        Column(Modifier.testTag("cal-item")) {
            Text(i.optString("title"))
            Text("${i.optString("localStart")} ${i.optString("timezone")}", Modifier.testTag("cal-local"))
            Text(i.optString("startUtc"), Modifier.testTag("cal-utc"))
            if (i.optString("source") == "event") {
                val path = "/events/${i.getString("id")}/${if (i.optBoolean("done")) "reopen" else "complete"}"
                Btn(if (i.optBoolean("done")) "cal-reopen" else "cal-complete", if (i.optBoolean("done")) "Reopen" else "Complete") { ui.run { ui.call("POST", path, JSONObject().put("occurrence", i.getInt("occurrence"))); show() } }
            }
        }
    }
}

@Composable
fun LegalScreen(ui: UiCtx) {
    val f = rememberForm("legal-jurisdiction" to "auto", "lawyer-select" to "paris-1", "lawyer-date" to today(), "booking-duration" to "30")
    val cons = rememberList(ui, "/legal/consultations")
    val lawyers = rememberList(ui, "/legal/lawyers")
    var reload by remember { mutableStateOf(0) }
    val bookings = rememberList(ui, "/legal/bookings", reload)
    val slots = remember { mutableStateListOf<String>() }
    val slot: MutableState<String> = remember { mutableStateOf("") }
    val tz = lawyers.firstOrNull { it.getString("id") == f["lawyer-select"] }?.optString("timezone") ?: "UTC"
    F(f, "legal-question")
    Picker("legal-jurisdiction", listOf("auto", "ru", "fr").map { it to it }, f["legal-jurisdiction"]) { f.values["legal-jurisdiction"] = it }
    Btn("legal-ask", "Ask") {
        ui.run {
            val j = f["legal-jurisdiction"]
            cons.add(ui.call("POST", "/legal/consultations", JSONObject().put("question", f["legal-question"]).put("jurisdiction", if (j == "auto") JSONObject.NULL else j)) as JSONObject)
        }
    }
    cons.forEach { c ->
        Column(Modifier.testTag("legal-consultation")) {
            Text(c.optString("status"), Modifier.testTag("legal-status"))
            Text(if (c.isNull("answer")) "" else c.optString("answer"), Modifier.testTag("legal-answer"))
            c.optJSONArray("citations")?.let { arr -> (0 until arr.length()).forEach { Text(arr.getString(it), Modifier.testTag("legal-citation")) } }
            Text(if (c.isNull("disclaimer")) "" else c.optString("disclaimer"), Modifier.testTag("legal-disclaimer"))
        }
    }
    Picker("lawyer-select", lawyers.map { it.getString("id") to it.optString("name") }, f["lawyer-select"]) { f.values["lawyer-select"] = it }
    F(f, "lawyer-date")
    Btn("lawyer-slots-show", "Slots") { ui.run { slots.clear(); slots.addAll((ui.call("GET", "/legal/lawyers/${f["lawyer-select"]}/slots?date=${f["lawyer-date"]}") as JSONArray).let { a -> (0 until a.length()).map { a.getString(it) } }) } }
    val fmt = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of(tz))
    slots.forEach { s -> Text(fmt.format(Instant.parse(s)), Modifier.testTag("lawyer-slot").clickable { slot.value = s }.padding(6.dp)) }
    F(f, "booking-duration")
    Btn("booking-create", "Book") {
        ui.run {
            ui.call("POST", "/legal/bookings", JSONObject().put("lawyerId", f["lawyer-select"]).put("start", slot.value.ifEmpty { slots.firstOrNull() ?: "" }).put("durationMinutes", f["booking-duration"].toIntOrNull() ?: 30))
            reload++
        }
    }
    bookings.forEach { b ->
        Column(Modifier.testTag("booking-row")) {
            Text(b.optString("localStart"), Modifier.testTag("booking-local"))
            Text("${Money.fmt(b.optLong("price"))} ${b.optString("currency")}", Modifier.testTag("booking-price"))
            Text(b.optString("status"), Modifier.testTag("booking-status"))
            if (b.optString("status") == "booked") Btn("booking-cancel", "Cancel") { ui.run { ui.call("POST", "/legal/bookings/${b.getString("id")}/cancel"); reload++ } }
            if (!b.isNull("cancellationFee")) Text(Money.fmt(b.optLong("cancellationFee")), Modifier.testTag("booking-fee"))
        }
    }
}
