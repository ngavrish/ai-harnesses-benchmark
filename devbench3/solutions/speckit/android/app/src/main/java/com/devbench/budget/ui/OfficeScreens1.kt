package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppModel
import com.devbench.budget.core.Api
import com.devbench.budget.core.Money
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.lng
import com.devbench.budget.core.objects
import com.devbench.budget.core.str
import org.json.JSONObject
import java.math.BigDecimal
import java.math.RoundingMode

val ENTITY_TYPES = listOf("individual", "trust", "llc", "partnership", "foundation", "other")

fun requireMoney(model: AppModel, s: String, allowZero: Boolean = false): Long? {
    val v = Money.parse(s)
    if (v == null || (!allowZero && v <= 0)) { model.formError = "VALIDATION: invalid amount '$s'"; return null }
    return v
}

fun requireInt(model: AppModel, s: String, name: String): Long? {
    val v = s.trim().toLongOrNull()
    if (v == null) { model.formError = "VALIDATION: invalid $name"; return null }
    return v
}

fun nullStr(s: String): Any? = s.trim().ifEmpty { null }

/** Effective ownership percent of [root] in every entity, computed from the structure's direct owners (exact). */
fun effectivePercents(root: String, entities: List<JSONObject>): Map<String, BigDecimal> {
    val owners = entities.associate { e ->
        e.optString("id") to e.optJSONArray("owners").objects().map { it.optString("ownerId") to (it.str("percent")?.toBigDecimalOrNull() ?: BigDecimal.ZERO) }
    }
    val memo = HashMap<String, BigDecimal>()
    fun eff(x: String, depth: Int): BigDecimal {
        if (x == root) return BigDecimal(100)
        memo[x]?.let { return it }
        if (depth > 50) return BigDecimal.ZERO
        var sum = BigDecimal.ZERO
        for ((o, p) in owners[x] ?: emptyList()) {
            val e = eff(o, depth + 1)
            if (e.signum() != 0) sum += p.multiply(e).divide(BigDecimal(100))
        }
        memo[x] = sum
        return sum
    }
    return entities.associate { it.optString("id") to eff(it.optString("id"), 0) }
}

fun pct6(b: BigDecimal): String = b.setScale(6, RoundingMode.HALF_UP).toPlainString()

// ---------------------------------------------------------------------------------------------- 13 Entities

@Composable
fun EntitiesScreen(model: AppModel) {
    val h = model.hPath
    val entities = model.entities
    var ownerships by remember { mutableStateOf(listOf<JSONObject>()) }
    var name by remember { mutableStateOf("") }
    var type by remember { mutableStateOf("llc") }
    var taxId by remember { mutableStateOf("") }
    var owner by remember { mutableStateOf<String?>(null) }
    var owned by remember { mutableStateOf<String?>(null) }
    var percent by remember { mutableStateOf("") }
    var from by remember { mutableStateOf("") }
    var structDate by remember { mutableStateOf("") }
    var structure by remember { mutableStateOf<List<JSONObject>?>(null) }
    var selected by remember { mutableStateOf<String?>(null) }
    var networth by remember { mutableStateOf<JSONObject?>(null) }

    fun reload() {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/entities").objects() to a.arr("GET", "$h/ownerships").objects() }) {
            model.entities = it.first; ownerships = it.second
        }
    }

    fun loadNetworth(id: String) {
        model.online(flush = false, block = { a -> a.obj("GET", "$h/entities/$id/networth?asOf=${structDate.or(today())}") }) { networth = it }
    }
    LaunchedEffect(model.current?.id) { reload() }
    val nameOf = { id: String? -> entities.firstOrNull { it.optString("id") == id }?.optString("name") ?: (id ?: "") }
    val entOpts = entities.map { Opt(it.optString("id"), it.optString("name")) }

    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) Section("New entity") {
            Field("entity-name", name, { name = it }, "Name")
            Dropdown("entity-type", opts(*ENTITY_TYPES.toTypedArray()), type, { type = it }, "Type")
            Field("entity-taxid", taxId, { taxId = it }, "Tax id")
            Btn("entity-add", "Add entity") {
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/entities", jsonOf("name" to name.trim(), "type" to type, "taxId" to nullStr(taxId)))
                }) { name = ""; taxId = ""; reload() }
            }
        }
        Section("Entities") {
            for (e in entities) {
                val id = e.optString("id")
                RowBox("entity-row", onClick = { selected = id; networth = null; loadNetworth(id) }, selected = id == selected) {
                    HRow {
                        Text(e.optString("name"))
                        Text(e.optString("type"), fontSize = 12.sp, color = Color.Gray)
                        e.str("taxId")?.let { Text(it, fontSize = 12.sp, color = Color.Gray) }
                    }
                    if (id == selected) networth?.let { nw ->
                        HRow {
                            Text("Net worth:", fontSize = 12.sp)
                            TagText("entity-networth", Money.formatAny(nw.opt("total")), bold = true)
                            Text("direct ${Money.formatAny(nw.opt("direct"))}", fontSize = 12.sp, color = Color.Gray)
                        }
                    }
                }
            }
        }
        if (!model.isViewer) Section("Ownership") {
            Dropdown("own-owner", entOpts, owner, { owner = it }, "Owner")
            Dropdown("own-owned", entOpts, owned, { owned = it }, "Owned")
            Field("own-percent", percent, { percent = it }, "Percent")
            Field("own-from", from, { from = it }, "From (YYYY-MM-DD)")
            Btn("own-add", "Add ownership") {
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/ownerships", jsonOf("ownerId" to owner, "ownedId" to owned, "percent" to percent.trim(), "from" to from.or(today()), "to" to null))
                }) { percent = ""; reload() }
            }
        }
        for (o in ownerships) {
            RowBox("ownership-row") {
                Text("${nameOf(o.str("ownerId"))} → ${nameOf(o.str("ownedId"))}: ${o.optString("percent")}% from ${o.optString("from")}" +
                    (o.str("to")?.let { " to $it" } ?: ""), fontSize = 12.sp)
            }
        }
        Section("Structure") {
            Field("structure-date", structDate, { structDate = it }, "As of (YYYY-MM-DD)")
            Btn("structure-show", "Show structure") {
                model.online(flush = false, block = { a -> a.obj("GET", "$h/structure?asOf=${structDate.or(today())}") }) {
                    structure = it.optJSONArray("entities").objects()
                }
                selected?.let { loadNetworth(it) }
            }
            structure?.let { list ->
                val root = selected
                val eff = if (root != null) effectivePercents(root, list) else emptyMap()
                if (root != null) Label("Effective share of ${nameOf(root)}") else Label("Direct ownership (sum of owners' shares)")
                for (e in list) {
                    RowBox("structure-row") {
                        HRow {
                            Text(e.optString("name"))
                            val pct = if (root != null) pct6(eff[e.optString("id")] ?: BigDecimal.ZERO)
                            else e.optJSONArray("owners").objects().fold(BigDecimal.ZERO) { acc, o -> acc + (o.str("percent")?.toBigDecimalOrNull() ?: BigDecimal.ZERO) }.stripTrailingZeros().toPlainString()
                            TagText("structure-percent", pct, bold = true)
                        }
                        val ow = e.optJSONArray("owners").objects()
                        if (ow.isNotEmpty()) Text("owners: " + ow.joinToString(", ") { "${nameOf(it.str("ownerId"))} ${it.optString("percent")}%" }, fontSize = 11.sp, color = Color.Gray)
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 14 Assets

val ASSET_KINDS = listOf("real_estate", "private_fund", "art", "vehicle", "other")

fun dec4(v: Any?): String = if (v == null || v == JSONObject.NULL) "—" else v.toString()

@Composable
fun AssetsScreen(model: AppModel) {
    val h = model.hPath
    var assets by remember { mutableStateOf(listOf<JSONObject>()) }
    val values = remember { mutableStateMapOf<String, JSONObject>() }
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("real_estate") }
    var currency by remember { mutableStateOf("") }
    var acquired by remember { mutableStateOf("") }
    var cost by remember { mutableStateOf("") }
    var commitment by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<String?>(null) }
    var valuations by remember { mutableStateOf(listOf<JSONObject>()) }
    var flows by remember { mutableStateOf(listOf<JSONObject>()) }
    var metrics by remember { mutableStateOf<JSONObject?>(null) }
    var valDate by remember { mutableStateOf("") }
    var valValue by remember { mutableStateOf("") }
    var ffDate by remember { mutableStateOf("") }
    var ffType by remember { mutableStateOf("call") }
    var ffAmount by remember { mutableStateOf("") }

    fun reload() {
        model.online(flush = false, block = { a ->
            val list = a.arr("GET", "$h/assets").objects()
            val vals = HashMap<String, JSONObject>()
            for (x in list) {
                val id = x.optString("id")
                try { vals[id] = a.obj("GET", "$h/assets/$id/value") } catch (e: com.devbench.budget.core.ApiException) { /* shown as — */ }
            }
            list to vals
        }) { (list, vals) -> assets = list; values.clear(); values.putAll(vals) }
    }

    fun loadSelected(id: String) {
        val asset = assets.firstOrNull { it.optString("id") == id }
        val fund = asset?.optString("kind") == "private_fund"
        model.online(flush = false, block = { a ->
            Triple(
                a.arr("GET", "$h/valuations?assetId=$id").objects(),
                if (fund) a.arr("GET", "$h/fundflows?assetId=$id").objects() else emptyList(),
                if (fund) a.obj("GET", "$h/assets/$id/fund") else null,
            )
        }) { (v, f, m) -> valuations = v; flows = f; metrics = m }
    }
    LaunchedEffect(model.current?.id) { reload() }

    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) Section("New asset") {
            Field("asset-name", name, { name = it }, "Name")
            Dropdown("asset-kind", opts(*ASSET_KINDS.toTypedArray()), kind, { kind = it }, "Kind")
            Field("asset-currency", currency, { currency = it }, "Currency")
            Field("asset-acquired", acquired, { acquired = it }, "Acquired (YYYY-MM-DD)")
            Field("asset-cost", cost, { cost = it }, "Acquisition cost", number = true)
            Field("asset-commitment", commitment, { commitment = it }, "Commitment (private fund)", number = true)
            Btn("asset-add", "Add asset") {
                val c = (if (cost.isBlank()) 0L else requireMoney(model, cost, allowZero = true)) ?: return@Btn
                val cm: Long? = if (kind == "private_fund") requireMoney(model, commitment) ?: return@Btn else null
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/assets", jsonOf(
                        "name" to name.trim(), "kind" to kind, "entityId" to null, "currency" to currency.or(model.current?.baseCurrency ?: "USD").uppercase(),
                        "acquiredDate" to acquired.or(today()), "acquisitionCost" to c, "disposedDate" to null, "disposalProceeds" to null, "commitment" to cm,
                    ))
                }) { name = ""; cost = ""; commitment = ""; reload() }
            }
        }
        Section("Assets") {
            for (x in assets) {
                val id = x.optString("id")
                RowBox("asset-row", onClick = { selected = id; metrics = null; loadSelected(id) }, selected = id == selected) {
                    HRow {
                        Text(x.optString("name"))
                        Text("${x.optString("kind")} ${x.optString("currency")}", fontSize = 12.sp, color = Color.Gray)
                        TagText("asset-value", values[id]?.let { Money.formatAny(it.opt("value")) } ?: "—", bold = true)
                    }
                    values[id]?.let { v ->
                        val gain = v.opt("gain").takeIf { it != JSONObject.NULL }
                        val realized = v.opt("realized").takeIf { it != null && it != JSONObject.NULL }
                        Text(
                            (if (gain != null) "gain ${Money.formatAny(gain)}" else "") + (if (realized != null) " realized ${Money.formatAny(realized)}" else ""),
                            fontSize = 11.sp, color = Color.Gray,
                        )
                    }
                }
            }
        }
        val sel = assets.firstOrNull { it.optString("id") == selected }
        if (sel != null) Section("Selected: ${sel.optString("name")}") {
            for (v in valuations) Text("valuation ${v.optString("date")}: ${Money.formatAny(v.opt("value"))}", fontSize = 12.sp)
            if (!model.isViewer) {
                Field("valuation-date", valDate, { valDate = it }, "Valuation date")
                Field("valuation-value", valValue, { valValue = it }, "Valuation value", number = true)
                Btn("valuation-add", "Add valuation") {
                    val vv = requireMoney(model, valValue, allowZero = true) ?: return@Btn
                    val id = sel.optString("id")
                    model.online(flush = false, block = { a ->
                        a.obj("POST", "$h/valuations", jsonOf("assetId" to id, "date" to valDate.or(today()), "value" to vv))
                    }) { valValue = ""; reload(); loadSelected(id) }
                }
            }
            if (sel.optString("kind") == "private_fund") {
                for (f in flows) Text("${f.optString("date")} ${f.optString("type")} ${Money.formatAny(f.opt("amount"))}", fontSize = 12.sp)
                if (!model.isViewer) {
                    Field("fundflow-date", ffDate, { ffDate = it }, "Flow date")
                    Dropdown("fundflow-type", opts("call", "distribution", "fee"), ffType, { ffType = it }, "Flow type")
                    Field("fundflow-amount", ffAmount, { ffAmount = it }, "Flow amount", number = true)
                    Btn("fundflow-add", "Add flow") {
                        val amt = requireMoney(model, ffAmount) ?: return@Btn
                        val id = sel.optString("id")
                        model.online(flush = false, block = { a ->
                            a.obj("POST", "$h/fundflows", jsonOf("assetId" to id, "date" to ffDate.or(today()), "type" to ffType, "amount" to amt))
                        }) { ffAmount = ""; reload(); loadSelected(id) }
                    }
                }
                metrics?.let { m ->
                    TagText(
                        "fund-metrics",
                        "DPI ${dec4(m.opt("dpi"))}, RVPI ${dec4(m.opt("rvpi"))}, TVPI ${dec4(m.opt("tvpi"))}, IRR ${dec4(m.opt("irr"))}; " +
                            "called ${Money.formatAny(m.opt("called"))}, paid-in ${Money.formatAny(m.opt("paidIn"))}, distributed ${Money.formatAny(m.opt("distributed"))}, " +
                            "unfunded ${Money.formatAny(m.opt("unfunded"))}, NAV ${Money.formatAny(m.opt("nav"))}",
                    )
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 15 Performance

@Composable
fun PerformanceScreen(model: AppModel) {
    var accountId by remember { mutableStateOf<String?>(null) }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    val accs = model.view.accounts
    Column(Modifier.padding(4.dp)) {
        Dropdown("perf-account", accs.map { Opt(it.id, it.name) }, accountId, { accountId = it }, "Account")
        Field("perf-from", from, { from = it }, "From (YYYY-MM)")
        Field("perf-to", to, { to = it }, "To (YYYY-MM)")
        Btn("perf-show", "Show") {
            val id = accountId ?: accs.firstOrNull()?.id ?: run { model.formError = "VALIDATION: account required"; return@Btn }
            model.online(block = { a -> a.obj("GET", "${model.hPath}/accounts/$id/performance?from=${from.or(thisMonth())}&to=${to.or(thisMonth())}") }) { result = it }
        }
        result?.let { r ->
            for (m in r.optJSONArray("months").objects()) {
                RowBox("perf-row") {
                    HRow {
                        TagText("perf-month", m.optString("month"))
                        TagText("perf-return", m.str("return") ?: "—", bold = true)
                    }
                    Text("BMV ${Money.formatAny(m.opt("bmv"))} EMV ${Money.formatAny(m.opt("emv"))} flows ${Money.formatAny(m.opt("flows"))}", fontSize = 11.sp, color = Color.Gray)
                }
            }
            HRow { Text("TWR"); TagText("perf-twr", r.str("twr") ?: "—", bold = true) }
            HRow { Text("IRR"); TagText("perf-irr", r.str("irr") ?: "—", bold = true) }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 17 Forecast

@Composable
fun ForecastScreen(model: AppModel) {
    var accountId by remember { mutableStateOf<String?>(null) }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    val accs = model.view.accounts
    Column(Modifier.padding(4.dp)) {
        Dropdown("fc-account", accs.map { Opt(it.id, it.name) }, accountId, { accountId = it }, "Account")
        Field("fc-from", from, { from = it }, "From (YYYY-MM-DD)")
        Field("fc-to", to, { to = it }, "To (YYYY-MM-DD)")
        Btn("fc-show", "Show forecast") {
            val id = accountId ?: accs.firstOrNull()?.id ?: run { model.formError = "VALIDATION: account required"; return@Btn }
            model.online(block = { a -> a.obj("GET", "${model.hPath}/accounts/$id/forecast?from=${from.or(today())}&to=${to.or(plusDays(30))}") }) { result = it }
        }
        result?.let { r ->
            HRow { Text("Opening"); TagText("fc-opening", Money.formatAny(r.opt("opening")), bold = true) }
            HRow { Text("Closing"); TagText("fc-closing", Money.formatAny(r.opt("closing")), bold = true) }
            val min = r.optJSONObject("min")
            HRow {
                Text("Min")
                TagText("fc-min", if (min != null) Money.formatAny(min.opt("balance")) else "—", bold = true)
                TagText("fc-min-date", min?.optString("date") ?: "")
            }
            HRow { Text("First negative"); TagText("fc-first-negative", r.str("firstNegative") ?: "—", bold = true) }
            for (p in r.optJSONArray("points").objects()) {
                RowBox("fc-point") {
                    HRow {
                        Text(p.optString("date"))
                        TagText("fc-balance", Money.formatAny(p.opt("balance")), bold = true)
                    }
                    Text(p.optJSONArray("events").objects().joinToString(", ") { "${it.optString("source")} ${Money.formatAny(it.opt("amount"))}" }, fontSize = 11.sp, color = Color.Gray)
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 18 Tax

@Composable
fun TaxScreen(model: AppModel) {
    var tab by remember { mutableStateOf("ndfl") }
    var ndflYear by remember { mutableStateOf("") }
    var irYear by remember { mutableStateOf("") }
    var ifiYear by remember { mutableStateOf("") }
    var main by remember { mutableStateOf("") }
    var investment by remember { mutableStateOf("") }
    var resident by remember { mutableStateOf(true) }
    var income by remember { mutableStateOf("") }
    var situation by remember { mutableStateOf("single") }
    var parts by remember { mutableStateOf("") }
    var assetValue by remember { mutableStateOf("") }
    var assetMain by remember { mutableStateOf(false) }
    var ifiAssets by remember { mutableStateOf(listOf<Pair<Long, Boolean>>()) }
    var debts by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    var basis by remember { mutableStateOf<List<String>>(emptyList()) }
    var details by remember { mutableStateOf("") }

    Column(Modifier.padding(4.dp)) {
        HRow {
            SmallBtn("tax-tab-ndfl", if (tab == "ndfl") "[НДФЛ]" else "НДФЛ") { tab = "ndfl"; result = null; basis = emptyList() }
            SmallBtn("tax-tab-ir", if (tab == "ir") "[IR]" else "IR") { tab = "ir"; result = null; basis = emptyList() }
            SmallBtn("tax-tab-ifi", if (tab == "ifi") "[IFI]" else "IFI") { tab = "ifi"; result = null; basis = emptyList() }
        }
        when (tab) {
            "ndfl" -> {
                Field("tax-year", ndflYear, { ndflYear = it }, "Year")
                Field("tax-ndfl-main", main, { main = it }, "Main base (RUB)", number = true)
                Field("tax-ndfl-investment", investment, { investment = it }, "Investment base (RUB)", number = true)
                CheckField("tax-ndfl-resident", resident, { resident = it }, "Resident")
            }
            "ir" -> {
                Field("tax-year", irYear, { irYear = it }, "Year")
                Field("tax-ir-income", income, { income = it }, "Revenu net imposable (EUR)", number = true)
                Dropdown("tax-ir-situation", opts("single", "couple"), situation, { situation = it }, "Situation")
                Field("tax-ir-parts", parts, { parts = it }, "Parts")
            }
            "ifi" -> {
                Field("tax-year", ifiYear, { ifiYear = it }, "Year")
                for ((v, m) in ifiAssets) Text("asset $v EUR" + if (m) " (main residence)" else "", fontSize = 12.sp)
                Field("tax-ifi-asset-value", assetValue, { assetValue = it }, "Asset value (EUR)", number = true)
                CheckField("tax-ifi-asset-main", assetMain, { assetMain = it }, "Main residence")
                SmallBtn("tax-ifi-asset-add", "Add asset") {
                    val v = requireInt(model, assetValue, "asset value") ?: return@SmallBtn
                    ifiAssets = ifiAssets + (v to assetMain)
                    assetValue = ""; assetMain = false
                }
                Field("tax-ifi-debts", debts, { debts = it }, "Debts (EUR)", number = true)
            }
        }
        Btn("tax-calc", "Calculate") {
            val h = model.hPath
            when (tab) {
                "ndfl" -> {
                    val y = requireInt(model, ndflYear.or("2026"), "year") ?: return@Btn
                    val m = (if (main.isBlank()) 0L else requireMoney(model, main, true)) ?: return@Btn
                    val inv = (if (investment.isBlank()) 0L else requireMoney(model, investment, true)) ?: return@Btn
                    model.online(flush = false, block = { a ->
                        a.obj("POST", "$h/tax/ru/ndfl", jsonOf("year" to y, "resident" to resident, "main" to m, "investment" to inv))
                    }) { r ->
                        result = Money.formatAny(r.opt("total"))
                        details = "main tax ${Money.formatAny(r.optJSONObject("main")?.opt("tax"))}, investment tax ${Money.formatAny(r.optJSONObject("investment")?.opt("tax"))}"
                        basis = (0 until (r.optJSONArray("basis")?.length() ?: 0)).map { r.getJSONArray("basis").getString(it) }
                    }
                }
                "ir" -> {
                    val y = requireInt(model, irYear.or("2025"), "year") ?: return@Btn
                    val inc = requireInt(model, income.trim().substringBefore('.'), "income") ?: return@Btn
                    model.online(flush = false, block = { a ->
                        a.obj("POST", "$h/tax/fr/ir", jsonOf("year" to y, "income" to inc, "situation" to situation, "parts" to parts.or(if (situation == "couple") "2" else "1")))
                    }) { r ->
                        result = r.opt("net").toString()
                        details = "gross ${r.opt("gross")}, décote ${r.opt("decote")}, cap applied ${r.opt("capApplied")}"
                        basis = (0 until (r.optJSONArray("basis")?.length() ?: 0)).map { r.getJSONArray("basis").getString(it) }
                    }
                }
                "ifi" -> {
                    val y = requireInt(model, ifiYear.or("2026"), "year") ?: return@Btn
                    val list = ifiAssets.toMutableList()
                    if (assetValue.isNotBlank()) list.add((requireInt(model, assetValue, "asset value") ?: return@Btn) to assetMain)
                    val d = (if (debts.isBlank()) 0L else requireInt(model, debts, "debts")) ?: return@Btn
                    val arr = org.json.JSONArray()
                    list.forEach { (v, m) -> arr.put(jsonOf("value" to v, "mainResidence" to m)) }
                    model.online(flush = false, block = { a ->
                        a.obj("POST", "$h/tax/fr/ifi", jsonOf("year" to y, "assets" to arr, "debts" to d))
                    }) { r ->
                        result = r.opt("tax").toString()
                        details = "net taxable ${r.opt("netTaxable")}, gross ${r.opt("gross")}, décote ${r.opt("decote")}"
                        basis = (0 until (r.optJSONArray("basis")?.length() ?: 0)).map { r.getJSONArray("basis").getString(it) }
                    }
                }
            }
        }
        result?.let {
            HRow { Text("Result:"); TagText("tax-result", it, bold = true) }
            Text(details, fontSize = 12.sp, color = Color.Gray)
            TagText("tax-basis", basis.joinToString("\n"))
        }
    }
}

fun base64(bytes: ByteArray): String = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)

fun Api.bytes(path: String): ByteArray = raw("GET", path).use { it.body?.bytes() ?: ByteArray(0) }
