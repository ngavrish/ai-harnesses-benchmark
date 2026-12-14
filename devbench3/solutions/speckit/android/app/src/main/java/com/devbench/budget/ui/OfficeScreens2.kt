package com.devbench.budget.ui

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppModel
import com.devbench.budget.core.Money
import com.devbench.budget.core.jsonArray
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.lng
import com.devbench.budget.core.objects
import com.devbench.budget.core.str
import com.devbench.budget.core.strings
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

// ---------------------------------------------------------------------------------------------- 16 Payables

@Composable
fun PayablesScreen(model: AppModel) {
    val h = model.hPath
    val v = model.view
    var vendors by remember { mutableStateOf(listOf<JSONObject>()) }
    var bills by remember { mutableStateOf(listOf<JSONObject>()) }
    var overdue by remember { mutableStateOf(false) }
    var vName by remember { mutableStateOf("") }
    var vCountry by remember { mutableStateOf("") }
    var vIban by remember { mutableStateOf("") }
    var bVendor by remember { mutableStateOf<String?>(null) }
    var bAccount by remember { mutableStateOf<String?>(null) }
    var bCategory by remember { mutableStateOf<String?>(null) }
    var bNumber by remember { mutableStateOf("") }
    var bIssue by remember { mutableStateOf("") }
    var bDue by remember { mutableStateOf("") }
    var bAmount by remember { mutableStateOf("") }
    val rejectReasons = remember { mutableStateMapOf<String, String>() }
    val payDates = remember { mutableStateMapOf<String, String>() }
    val rules = remember { mutableStateListOf<Pair<Long, Long>>() }
    var pMin by remember { mutableStateOf("") }
    var pApprovals by remember { mutableStateOf("") }

    fun reloadBills(od: Boolean = overdue) {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/bills" + if (od) "?overdue=true" else "").objects() }) { bills = it }
    }

    fun reload() {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/vendors").objects() }) { vendors = it }
        reloadBills()
        model.online(flush = false, block = { a -> a.obj("GET", "$h/approval-policy") }) { p ->
            rules.clear()
            p.optJSONArray("rules").objects().forEach { rules.add((it.lng("minAmount") ?: 0) to (it.lng("approvals") ?: 1)) }
        }
    }
    LaunchedEffect(model.current?.id) { reload() }

    fun act(id: String, action: String, body: JSONObject? = null) {
        model.online(block = { a -> a.obj("POST", "$h/bills/$id/$action", body ?: JSONObject()) }) {
            reloadBills()
            if (action == "pay") model.requestSync()
        }
    }

    val vendorName = { id: String? -> vendors.firstOrNull { it.optString("id") == id }?.optString("name") ?: "" }
    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) Section("New vendor") {
            Field("vendor-name", vName, { vName = it }, "Name")
            Field("vendor-country", vCountry, { vCountry = it }, "Country (XX)")
            Field("vendor-iban", vIban, { vIban = it }, "IBAN")
            Btn("vendor-add", "Add vendor") {
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/vendors", jsonOf("name" to vName.trim(), "country" to vCountry.trim().uppercase(), "iban" to nullStr(vIban), "defaultCategoryId" to null))
                }) { vName = ""; vCountry = ""; vIban = ""; reload() }
            }
        }
        Section("Vendors") {
            for (x in vendors) RowBox("vendor-row") {
                HRow {
                    Text(x.optString("name"))
                    Text(x.optString("country") + " " + (x.str("iban") ?: ""), fontSize = 12.sp, color = Color.Gray)
                }
            }
        }
        if (!model.isViewer) Section("New bill") {
            Dropdown("bill-vendor", vendors.map { Opt(it.optString("id"), it.optString("name")) }, bVendor, { bVendor = it }, "Vendor")
            Dropdown("bill-account", v.accounts.map { Opt(it.id, it.name) }, bAccount, { bAccount = it }, "Pay from account")
            val cats = v.categories.filter { it.kind == "expense" }
            Dropdown("bill-category", cats.map { Opt(it.id, it.name) }, bCategory, { bCategory = it }, "Expense category")
            Field("bill-number", bNumber, { bNumber = it }, "Number")
            Field("bill-issue", bIssue, { bIssue = it }, "Issue date")
            Field("bill-due", bDue, { bDue = it }, "Due date")
            Field("bill-amount", bAmount, { bAmount = it }, "Amount", number = true)
            Btn("bill-add", "Add bill") {
                val amt = requireMoney(model, bAmount) ?: return@Btn
                val vendor = bVendor ?: vendors.firstOrNull()?.optString("id")
                val acc = bAccount ?: v.accounts.firstOrNull()?.id
                val vendorDefault = vendors.firstOrNull { it.optString("id") == vendor }?.str("defaultCategoryId")
                val cat = bCategory ?: vendorDefault ?: cats.firstOrNull()?.id
                val body = jsonOf(
                    "vendorId" to vendor, "accountId" to acc, "entityId" to null, "number" to bNumber.trim(),
                    "issueDate" to bIssue.or(today()), "dueDate" to bDue.or(bIssue.or(today())), "amount" to amt,
                )
                if (cat != null) body.put("categoryId", cat)
                model.online(block = { a -> a.obj("POST", "$h/bills", body) }) { bNumber = ""; bAmount = ""; reloadBills() }
            }
        }
        Section("Bills") {
            CheckField("bill-filter-overdue", overdue, { overdue = it; reloadBills(it) }, "Overdue only")
            for (b in bills) {
                val id = b.optString("id")
                val status = b.optString("status")
                RowBox("bill-row") {
                    HRow {
                        Text(b.optString("number"))
                        Text(Money.formatAny(b.opt("amount")))
                        TagText("bill-status", status, bold = true)
                    }
                    Text("${vendorName(b.str("vendorId"))} · due ${b.optString("dueDate")} · approvals ${b.optJSONArray("approvals")?.length() ?: 0}/${b.optLong("requiredApprovals")}" +
                        (b.str("rejectReason")?.let { " · rejected: $it" } ?: ""), fontSize = 11.sp, color = Color.Gray)
                    if (!model.isViewer) {
                        HRow {
                            if (status == "draft") SmallBtn("bill-submit", "Submit") { act(id, "submit") }
                            if (status == "pending") SmallBtn("bill-approve", "Approve") { act(id, "approve") }
                            if (status == "draft" || status == "pending" || status == "approved") SmallBtn("bill-cancel", "Cancel") { act(id, "cancel") }
                        }
                        if (status == "pending") {
                            Field("bill-reject-reason", rejectReasons[id] ?: "", { rejectReasons[id] = it }, "Reject reason")
                            SmallBtn("bill-reject", "Reject") { act(id, "reject", jsonOf("reason" to (rejectReasons[id] ?: "").trim())) }
                        }
                        if (status == "approved") {
                            Field("bill-pay-date", payDates[id] ?: "", { payDates[id] = it }, "Pay date (default today)")
                            SmallBtn("bill-pay", "Pay") { act(id, "pay", jsonOf("date" to (payDates[id] ?: "").or(today()))) }
                        }
                    }
                }
            }
        }
        Section("Approval policy") {
            for ((m, n) in rules) RowBox("policy-rule") { Text("from ${Money.format(m)}: $n approval(s)", fontSize = 12.sp) }
            if (model.isOwner) {
                Field("policy-min", pMin, { pMin = it }, "Min amount", number = true)
                Field("policy-approvals", pApprovals, { pApprovals = it }, "Approvals")
                SmallBtn("policy-add-rule", "Add rule") {
                    val m = (if (pMin.isBlank()) 0L else requireMoney(model, pMin, allowZero = true)) ?: return@SmallBtn
                    val n = requireInt(model, pApprovals, "approvals") ?: return@SmallBtn
                    rules.removeAll { it.first == m }
                    rules.add(m to n)
                    pMin = ""; pApprovals = ""
                    model.formError = null
                }
                Btn("policy-save", "Save policy") {
                    val list = rules.toMutableList()
                    if (pMin.isNotBlank() || pApprovals.isNotBlank()) {
                        val m = (if (pMin.isBlank()) 0L else requireMoney(model, pMin, allowZero = true)) ?: return@Btn
                        val n = requireInt(model, pApprovals, "approvals") ?: return@Btn
                        list.removeAll { it.first == m }
                        list.add(m to n)
                    }
                    val arr = JSONArray()
                    list.sortedBy { it.first }.forEach { (m, n) -> arr.put(jsonOf("minAmount" to m, "approvals" to n)) }
                    model.online(flush = false, block = { a -> a.obj("PUT", "$h/approval-policy", jsonOf("rules" to arr)) }) { p ->
                        pMin = ""; pApprovals = ""
                        rules.clear()
                        p.optJSONArray("rules").objects().forEach { rules.add((it.lng("minAmount") ?: 0) to (it.lng("approvals") ?: 1)) }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 19 Accounting

class JeLine {
    var account by mutableStateOf("")
    var debit by mutableStateOf("")
    var credit by mutableStateOf("")
}

@Composable
fun AccountingScreen(model: AppModel) {
    val h = model.hPath
    val entities = model.entities
    var entityId by remember { mutableStateOf<String?>(null) }
    var books by remember { mutableStateOf<JSONObject?>(null) }
    var chart by remember { mutableStateOf(listOf<JSONObject>()) }
    var entries by remember { mutableStateOf(listOf<JSONObject>()) }
    var framework by remember { mutableStateOf("ru") }
    var currency by remember { mutableStateOf("") }
    var jeDate by remember { mutableStateOf("") }
    var jeJournal by remember { mutableStateOf("OD") }
    var jeLabel by remember { mutableStateOf("") }
    var jePiece by remember { mutableStateOf("") }
    val lines = remember { mutableStateListOf(JeLine(), JeLine()) }
    var tbFrom by remember { mutableStateOf("") }
    var tbTo by remember { mutableStateOf("") }
    var tb by remember { mutableStateOf<JSONObject?>(null) }
    var isYear by remember { mutableStateOf("") }
    var isResult by remember { mutableStateOf<String?>(null) }
    var isDetails by remember { mutableStateOf("") }
    var closeYear by remember { mutableStateOf("") }
    var vatNet by remember { mutableStateOf<String?>(null) }
    var fecResult by remember { mutableStateOf<String?>(null) }
    var consParent by remember { mutableStateOf<String?>(null) }
    var consYear by remember { mutableStateOf("") }
    var cons by remember { mutableStateOf<JSONObject?>(null) }
    val ctx = LocalContext.current

    LaunchedEffect(model.current?.id) {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/entities").objects() }) { model.entities = it }
    }

    fun loadEntity(id: String) {
        model.online(flush = false, block = { a ->
            val b = try { a.obj("GET", "$h/entities/$id/books") } catch (e: com.devbench.budget.core.ApiException) { if (e.status == 404) null else throw e }
            val c = if (b != null) a.arr("GET", "$h/entities/$id/chart").objects() else emptyList()
            val en = if (b != null) a.arr("GET", "$h/entities/$id/entries").objects() else emptyList()
            Triple(b, c, en)
        }) { (b, c, en) ->
            books = b; chart = c; entries = en
            b?.let { framework = it.optString("framework", framework) }
        }
    }

    val entOpts = entities.filter { it.optString("type") != "individual" }.map { Opt(it.optString("id"), it.optString("name")) }
    val leafCodes = chart.map { it.optString("code") }.let { codes -> codes.filter { c -> codes.none { o -> o != c && o.startsWith(c) && (o.length > c.length) && (o[c.length] == '.' || chart.firstOrNull { it.optString("code") == o }?.optBoolean("custom") == true) } } }

    Column(Modifier.padding(4.dp)) {
        Dropdown("acc-entity", entOpts, entityId, { entityId = it; tb = null; isResult = null; vatNet = null; loadEntity(it) }, "Entity")
        val eid = entityId
        if (eid != null) {
            Section("Books") {
                Text(books?.let { "Books: ${it.optString("framework")} ${it.optString("currency")}, closed: ${it.optJSONArray("closedYears")?.strings()?.joinToString(",") ?: ""}" } ?: "No books yet", fontSize = 12.sp)
                Dropdown("acc-framework", opts("ru", "fr"), framework, { framework = it }, "Framework")
                Field("acc-currency", currency, { currency = it }, "Currency")
                if (model.isOwner) Btn("acc-books-save", "Save books") {
                    model.online(flush = false, block = { a -> a.obj("PUT", "$h/entities/$eid/books", jsonOf("framework" to framework, "currency" to currency.or(if (framework == "fr") "EUR" else "RUB").uppercase())) }) { loadEntity(eid) }
                }
            }
            if (!model.isViewer) Section("Journal entry") {
                Field("je-date", jeDate, { jeDate = it }, "Date")
                Dropdown("je-journal", opts("AC", "VE", "BQ", "OD"), jeJournal, { jeJournal = it }, "Journal")
                Field("je-label", jeLabel, { jeLabel = it }, "Label")
                Field("je-piece", jePiece, { jePiece = it }, "Piece ref")
                lines.forEachIndexed { i, l ->
                    HRow {
                        Column(Modifier.weight(1.2f)) { ComboField("je-line-account", l.account, { l.account = it }, leafCodes, "Account", key = "je-$i") }
                        Column(Modifier.weight(1f)) { Field("je-line-debit", l.debit, { l.debit = it }, "Debit", number = true) }
                        Column(Modifier.weight(1f)) { Field("je-line-credit", l.credit, { l.credit = it }, "Credit", number = true) }
                    }
                }
                HRow {
                    SmallBtn("je-line-add", "Add line") { lines.add(JeLine()) }
                    Btn("je-post", "Post") {
                        val arr = JSONArray()
                        for (l in lines) {
                            if (l.account.isBlank() && l.debit.isBlank() && l.credit.isBlank()) continue
                            val d = (if (l.debit.isBlank()) 0L else requireMoney(model, l.debit, true)) ?: return@Btn
                            val c = (if (l.credit.isBlank()) 0L else requireMoney(model, l.credit, true)) ?: return@Btn
                            arr.put(jsonOf("account" to l.account.trim(), "debit" to d, "credit" to c, "partnerId" to null))
                        }
                        model.online(flush = false, block = { a ->
                            a.obj("POST", "$h/entities/$eid/entries", jsonOf("date" to jeDate.or(today()), "journal" to jeJournal, "label" to jeLabel.trim(), "pieceRef" to jePiece.trim(), "lines" to arr))
                        }) {
                            jeLabel = ""; jePiece = ""
                            lines.clear(); lines.add(JeLine()); lines.add(JeLine())
                            loadEntity(eid)
                        }
                    }
                }
            }
            Section("Entries") {
                for (e in entries) RowBox("je-row") {
                    HRow {
                        Text("#${e.optLong("number")}")
                        Text(e.optString("date"))
                        Text(e.optString("journal"), fontSize = 12.sp, color = Color.Gray)
                        Text(e.optString("label"))
                    }
                    Text(e.optJSONArray("lines").objects().joinToString("; ") { "${it.optString("account")} D ${Money.formatAny(it.opt("debit"))} C ${Money.formatAny(it.opt("credit"))}" }, fontSize = 11.sp, color = Color.Gray)
                    if (!model.isViewer && e.str("reversalOf") == null) SmallBtn("je-reverse", "Reverse") {
                        model.online(flush = false, block = { a -> a.obj("POST", "$h/entities/$eid/entries/${e.optString("id")}/reverse", jsonOf("date" to jeDate.or(today()))) }) { loadEntity(eid) }
                    }
                }
            }
            Section("Trial balance") {
                Field("tb-from", tbFrom, { tbFrom = it }, "From")
                Field("tb-to", tbTo, { tbTo = it }, "To")
                HRow {
                    Btn("tb-show", "Show") {
                        model.online(flush = false, block = { a -> a.obj("GET", "$h/entities/$eid/trial-balance?from=${tbFrom.or(thisYear() + "-01-01")}&to=${tbTo.or(today())}") }) { tb = it }
                    }
                    Btn("vat-show", "VAT") {
                        model.online(flush = false, block = { a -> a.obj("GET", "$h/entities/$eid/vat?from=${tbFrom.or(thisYear() + "-01-01")}&to=${tbTo.or(today())}") }) { r ->
                            vatNet = "${Money.formatAny(r.opt("net"))}"
                        }
                    }
                }
                vatNet?.let { HRow { Text("VAT net"); TagText("vat-net", it, bold = true) } }
                tb?.let { t ->
                    val cols = listOf("openingDebit", "openingCredit", "debit", "credit", "closingDebit", "closingCredit")
                    for (r in t.optJSONArray("rows").objects()) RowBox("tb-row") {
                        Text("${r.optString("code")} ${r.optString("name")}", fontSize = 12.sp)
                        Text(cols.joinToString(" ") { Money.formatAny(r.opt(it)) })
                    }
                    val tot = t.optJSONObject("totals") ?: JSONObject()
                    TagText("tb-totals", "Totals: " + cols.joinToString(" ") { Money.formatAny(tot.opt(it)) }, bold = true)
                }
            }
            Section("Income statement & closing") {
                Field("is-year", isYear, { isYear = it }, "Year")
                HRow {
                    Btn("is-show", "Show") {
                        model.online(flush = false, block = { a -> a.obj("GET", "$h/entities/$eid/income-statement?year=${isYear.or(thisYear())}") }) { r ->
                            isResult = Money.formatAny(r.opt("result"))
                            isDetails = "revenue ${Money.formatAny(r.opt("revenue"))}, expenses ${Money.formatAny(r.opt("expenses"))}"
                        }
                    }
                    if (books?.optString("framework") == "fr" || framework == "fr") Btn("fec-download", "FEC") {
                        model.online(flush = false, block = { a ->
                            val r = a.raw("GET", "$h/entities/$eid/fec?year=${isYear.or(thisYear())}")
                            r.use { resp ->
                                val cd = resp.header("Content-Disposition") ?: ""
                                val fname = Regex("filename=\"?([^\";]+)\"?").find(cd)?.groupValues?.get(1) ?: "FEC${isYear.or(thisYear())}.txt"
                                val bytes = resp.body?.bytes() ?: ByteArray(0)
                                val dir = File(ctx.filesDir, "downloads").apply { mkdirs() }
                                File(dir, fname).writeBytes(bytes)
                                "$fname (${bytes.size} bytes)"
                            }
                        }) { fecResult = it }
                    }
                }
                isResult?.let { HRow { Text("Result"); TagText("is-result", it, bold = true); Text(isDetails, fontSize = 11.sp, color = Color.Gray) } }
                fecResult?.let { TagText("fec-result", "Downloaded $it") }
                if (model.isOwner) {
                    Field("close-year", closeYear, { closeYear = it }, "Year to close")
                    Btn("close-year-run", "Close year") {
                        val y = requireInt(model, closeYear.or(thisYear()), "year") ?: return@Btn
                        model.online(flush = false, block = { a -> a.obj("POST", "$h/entities/$eid/close-year", jsonOf("year" to y)) }) { loadEntity(eid) }
                    }
                }
            }
        }
        Section("Consolidation") {
            Dropdown("cons-parent", entOpts, consParent, { consParent = it }, "Parent")
            Field("cons-year", consYear, { consYear = it }, "Year")
            Btn("cons-show", "Consolidate") {
                val p = consParent ?: entityId ?: entOpts.firstOrNull()?.id ?: run { model.formError = "VALIDATION: parent required"; return@Btn }
                model.online(flush = false, block = { a -> a.obj("GET", "$h/consolidation?parentId=$p&year=${consYear.or(thisYear())}") }) { cons = it }
            }
            cons?.let { c ->
                Text("Perimeter: " + c.optJSONArray("perimeter").objects().joinToString(", ") { p ->
                    (entities.firstOrNull { it.optString("id") == p.optString("entityId") }?.optString("name") ?: p.optString("entityId")) + " " + p.optString("interest")
                }, fontSize = 12.sp)
                for (r in c.optJSONArray("accounts").objects()) RowBox("cons-account-row") {
                    HRow { Text(r.optString("code")); Text(Money.formatAny(r.opt("balance"))) }
                }
                for (r in c.optJSONArray("intercompany").objects()) Text("intercompany ${r.optString("a")}/${r.optString("b")}: ${Money.formatAny(r.opt("difference"))}", fontSize = 11.sp)
                HRow { Text("Minority"); TagText("cons-minority", Money.formatAny(c.opt("totalMinority")), bold = true) }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 20 Documents

@Composable
fun DocumentsScreen(model: AppModel) {
    val h = model.hPath
    val ctx = LocalContext.current
    var folder by remember { mutableStateOf("") }
    var docs by remember { mutableStateOf(listOf<JSONObject>()) }
    val entities = model.entities
    var fileText by remember { mutableStateOf("") }
    var docName by remember { mutableStateOf("") }
    var picked by remember { mutableStateOf<Triple<String, String, ByteArray>?>(null) }
    var entityId by remember { mutableStateOf("none") }
    var selected by remember { mutableStateOf<String?>(null) }
    var versions by remember { mutableStateOf(listOf<JSONObject>()) }
    var downloaded by remember { mutableStateOf<String?>(null) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) model.scope.launch {
            try {
                val cr = ctx.contentResolver
                val bytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: ByteArray(0)
                var name = "document"
                cr.query(uri, null, null, null, null)?.use { c ->
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0 && c.moveToFirst()) name = c.getString(idx)
                }
                val mime = cr.getType(uri) ?: "application/octet-stream"
                picked = Triple(name, mime, bytes)
                if (docName.isBlank()) docName = name
            } catch (e: Exception) {
                model.handleError(e)
            }
        }
    }

    fun reload() {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/documents?folder=${com.devbench.budget.core.Api.enc(folder.trim().ifEmpty { "/" })}").objects() }) { docs = it }
    }

    fun loadVersions(id: String) {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/documents/$id/versions").objects() }) { versions = it }
    }

    fun content(): Pair<String, ByteArray>? {
        picked?.let { return it.second to it.third }
        if (fileText.isEmpty()) { model.formError = "VALIDATION: choose a file or enter content"; return null }
        val mime = if (docName.endsWith(".json")) "application/json" else "text/plain"
        return mime to fileText.toByteArray()
    }

    LaunchedEffect(model.current?.id) {
        reload()
        model.online(flush = false, block = { a -> a.arr("GET", "$h/entities").objects() }) { model.entities = it }
    }

    Column(Modifier.padding(4.dp)) {
        HRow {
            Column(Modifier.weight(1f)) { Field("doc-folder", folder, { folder = it }, "Folder") }
            SmallBtn("doc-folder-open", "Open") { reload() }
        }
        if (!model.isViewer) Section("Upload") {
            Field("doc-name", docName, { docName = it }, "File name")
            Field("doc-file", fileText, { fileText = it; picked = null }, "File content (or pick a file)", singleLine = false)
            HRow {
                SmallBtn("doc-file-pick", "Pick file…") { launcher.launch("*/*") }
                picked?.let { Text("${it.first} (${it.third.size} bytes)", fontSize = 12.sp) }
            }
            Dropdown("doc-entity", listOf(Opt("none", "(none)")) + entities.map { Opt(it.optString("id"), it.optString("name")) }, entityId, { entityId = it }, "Entity")
            Btn("doc-upload", "Upload") {
                val (mime, bytes) = content() ?: return@Btn
                val name = docName.trim().ifEmpty { picked?.first ?: "document.txt" }
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/documents", jsonOf(
                        "name" to name, "folder" to folder.trim().ifEmpty { "/" }, "entityId" to (if (entityId == "none") null else entityId),
                        "mime" to mime, "content" to base64(bytes), "legalHold" to false,
                    ))
                }) { fileText = ""; picked = null; docName = ""; reload() }
            }
        }
        Section("Documents") {
            for (d in docs) {
                val id = d.optString("id")
                RowBox("doc-row", onClick = { selected = id; loadVersions(id) }, selected = id == selected) {
                    HRow {
                        Text(d.optString("name"))
                        Text("v", fontSize = 12.sp)
                        TagText("doc-version", d.optLong("version").toString())
                        Text("${d.optLong("size")} B" + if (d.optBoolean("legalHold")) " · legal hold" else "", fontSize = 12.sp, color = Color.Gray)
                    }
                    HRow {
                        SmallBtn("doc-download", "Download") {
                            model.online(flush = false, block = { a ->
                                val bytes = a.bytes("$h/documents/$id/content")
                                val dir = File(ctx.filesDir, "downloads").apply { mkdirs() }
                                File(dir, d.optString("name")).writeBytes(bytes)
                                "${d.optString("name")} (${bytes.size} bytes)"
                            }) { downloaded = it }
                        }
                        if (!model.isViewer) {
                            SmallBtn("doc-new-version", "New version") {
                                val (mime, bytes) = content() ?: return@SmallBtn
                                model.online(flush = false, block = { a ->
                                    a.obj("PUT", "$h/documents/$id/content", jsonOf("content" to base64(bytes), "mime" to mime))
                                }) { fileText = ""; picked = null; reload(); if (selected == id) loadVersions(id) }
                            }
                            SmallBtn("doc-delete", "Delete") {
                                model.online(flush = false, block = { a -> a.call("DELETE", "$h/documents/$id") }) { if (selected == id) selected = null; reload() }
                            }
                        }
                        if (model.isOwner) SmallBtn("doc-hold", if (d.optBoolean("legalHold")) "Release hold" else "Legal hold") {
                            model.online(flush = false, block = { a -> a.obj("PATCH", "$h/documents/$id", jsonOf("legalHold" to !d.optBoolean("legalHold"))) }) { reload() }
                        }
                    }
                    if (id == selected) {
                        TagText("doc-versions", versions.joinToString("\n") { "v${it.optLong("version")}: ${it.optLong("size")} B ${it.optString("mime")} ${it.optString("createdAt")}" })
                    }
                }
            }
            downloaded?.let { TagText("doc-download-result", "Downloaded $it") }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 21 Calendar

@Composable
fun CalendarScreen(model: AppModel) {
    val h = model.hPath
    var title by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("meeting") }
    var start by remember { mutableStateOf("") }
    var tz by remember(model.current?.id) { mutableStateOf(model.current?.timezone ?: "UTC") }
    var duration by remember { mutableStateOf("") }
    var freq by remember { mutableStateOf("none") }
    var interval by remember { mutableStateOf("") }
    var count by remember { mutableStateOf("") }
    var reminders by remember { mutableStateOf("") }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<JSONObject>?>(null) }

    fun show() {
        model.online(flush = false, block = { a ->
            a.arr("GET", "$h/calendar?from=${from.or(today())}T00:00:00.000Z&to=${to.or(plusDays(30))}T00:00:00.000Z").objects()
        }) { items = it }
    }

    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) Section("New event") {
            Field("event-title", title, { title = it }, "Title")
            Dropdown("event-kind", opts("deadline", "meeting", "task"), kind, { kind = it }, "Kind")
            Field("event-start", start, { start = it }, "Start (YYYY-MM-DDTHH:MM, local)")
            Field("event-timezone", tz, { tz = it }, "Time zone")
            Field("event-duration", duration, { duration = it }, "Duration (min, default 60; deadline 0)")
            Dropdown("event-freq", opts("none", "weekly", "monthly", "yearly"), freq, { freq = it }, "Repeat")
            Field("event-interval", interval, { interval = it }, "Interval")
            Field("event-count", count, { count = it }, "Count")
            Field("event-reminders", reminders, { reminders = it }, "Reminders (minutes, comma separated)")
            Btn("event-add", "Add event") {
                val dur = (if (duration.isBlank()) (if (kind == "deadline") 0L else 60L) else requireInt(model, duration, "duration")) ?: return@Btn
                val rem = reminders.split(',').map { it.trim() }.filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: run { model.formError = "VALIDATION: invalid reminders"; return@Btn } }
                val rec: Any? = if (freq == "none") null else jsonOf(
                    "freq" to freq, "interval" to ((if (interval.isBlank()) 1L else requireInt(model, interval, "interval")) ?: return@Btn),
                    "until" to null, "count" to (if (count.isBlank()) null else requireInt(model, count, "count") ?: return@Btn),
                )
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/events", jsonOf(
                        "title" to title.trim(), "kind" to kind, "start" to start.trim(), "timezone" to tz.trim(), "durationMinutes" to dur,
                        "entityId" to null, "recurrence" to rec, "reminders" to jsonArray(rem),
                    ))
                }) { title = ""; if (items != null) show() }
            }
        }
        Section("Calendar") {
            Field("cal-from", from, { from = it }, "From (date)")
            Field("cal-to", to, { to = it }, "To (date)")
            Btn("cal-show", "Show") { show() }
            items?.forEach { it0 ->
                RowBox("cal-item") {
                    HRow {
                        Text(it0.optString("title"))
                        Text(it0.optString("kind"), fontSize = 12.sp, color = Color.Gray)
                        if (it0.optBoolean("done")) Text("done", fontSize = 12.sp, color = Color(0xFF2E7D32))
                    }
                    TagText("cal-local", "${it0.optString("localStart")} ${it0.optString("timezone")}")
                    TagText("cal-utc", it0.optString("startUtc"))
                    if (it0.optString("source") == "event" && !model.isViewer) {
                        val id = it0.optString("id")
                        val occ = it0.optLong("occurrence")
                        if (it0.optBoolean("done")) SmallBtn("cal-reopen", "Reopen") {
                            model.online(flush = false, block = { a -> a.obj("POST", "$h/events/$id/reopen", jsonOf("occurrence" to occ)) }) { show() }
                        } else SmallBtn("cal-complete", "Complete") {
                            model.online(flush = false, block = { a -> a.obj("POST", "$h/events/$id/complete", jsonOf("occurrence" to occ)) }) { show() }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------- 22 Legal

fun localHm(iso: String, tz: String): String = try {
    val z = Instant.parse(iso).atZone(ZoneId.of(tz))
    "%02d:%02d".format(z.hour, z.minute)
} catch (e: Exception) { iso }

@Composable
fun LegalScreen(model: AppModel) {
    val h = model.hPath
    var question by remember { mutableStateOf("") }
    var jurisdiction by remember { mutableStateOf("auto") }
    var consultations by remember { mutableStateOf(listOf<JSONObject>()) }
    val norms = remember { mutableStateMapOf<String, String>() }
    val lawyers = model.lawyers
    var lawyerId by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf("") }
    var slots by remember { mutableStateOf<List<String>?>(null) }
    var slot by remember { mutableStateOf<String?>(null) }
    var duration by remember { mutableStateOf("") }
    var bookings by remember { mutableStateOf(listOf<JSONObject>()) }

    fun reloadBookings() {
        model.online(flush = false, block = { a -> a.arr("GET", "$h/legal/bookings").objects() }) { bookings = it }
    }
    LaunchedEffect(model.current?.id) {
        model.online(flush = false, block = { a ->
            val n = HashMap<String, String>()
            for (j in listOf("ru", "fr")) try {
                a.arr("GET", "$h/legal/norms?jurisdiction=$j").objects().forEach { n[it.optString("id")] = it.optString("title") }
            } catch (e: com.devbench.budget.core.ApiException) { /* titles optional */ }
            Triple(n, a.arr("GET", "$h/legal/consultations").objects(), a.arr("GET", "$h/legal/lawyers").objects())
        }) { (n, c, l) -> norms.putAll(n); consultations = c; model.lawyers = l }
        reloadBookings()
    }
    val lawyer = lawyers.firstOrNull { it.optString("id") == lawyerId } ?: lawyers.firstOrNull()

    Column(Modifier.padding(4.dp)) {
        Section("Ask a legal question") {
            Field("legal-question", question, { question = it }, "Question", singleLine = false)
            Dropdown("legal-jurisdiction", opts("auto", "ru", "fr"), jurisdiction, { jurisdiction = it }, "Jurisdiction")
            Btn("legal-ask", "Ask") {
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/legal/consultations", jsonOf("question" to question, "jurisdiction" to (if (jurisdiction == "auto") null else jurisdiction)))
                }) { c -> question = ""; consultations = consultations + c }
            }
        }
        for (c in consultations) {
            RowBox("legal-consultation") {
                Text(c.optString("question"), fontSize = 12.sp, color = Color.Gray)
                HRow { Text("Status:"); TagText("legal-status", c.optString("status"), bold = true); Text(c.str("jurisdiction") ?: "", fontSize = 12.sp) }
                c.str("answer")?.let { TagText("legal-answer", it) }
                for (id in c.optJSONArray("citations").strings()) TagText("legal-citation", "$id ${norms[id] ?: ""}".trimEnd())
                val invalid = c.optJSONArray("invalidCitations").strings()
                if (invalid.isNotEmpty()) Text("removed citations: ${invalid.joinToString(", ")}", fontSize = 11.sp, color = Color.Gray)
                c.str("disclaimer")?.let { TagText("legal-disclaimer", it, color = Color(0xFF6D4C41)) }
            }
        }
        Section("Book a lawyer") {
            Dropdown("lawyer-select", lawyers.map { Opt(it.optString("id"), it.optString("name")) }, lawyer?.optString("id"), { lawyerId = it; slots = null; slot = null }, "Lawyer")
            Field("lawyer-date", date, { date = it }, "Date (lawyer's local)")
            Btn("lawyer-slots-show", "Show slots") {
                val known = lawyer
                model.online(flush = false, block = { a ->
                    val l = known ?: a.arr("GET", "$h/legal/lawyers").objects().also { model.lawyers = it }.firstOrNull { it.optString("id") == lawyerId }
                        ?: lawyers.firstOrNull() ?: throw com.devbench.budget.core.ApiException(404, "NOT_FOUND", "no lawyers", null)
                    l to a.arr("GET", "$h/legal/lawyers/${l.optString("id")}/slots?date=${date.or(plusDays(7))}").strings()
                }) { (l, list) -> lawyerId = l.optString("id"); slots = list; slot = null }
            }
            slots?.let { list ->
                if (list.isEmpty()) Text("No free slots", fontSize = 12.sp)
                for (s in list) {
                    RowBox("lawyer-slot", onClick = { slot = s }, selected = s == slot) {
                        Text(localHm(s, lawyer?.optString("timezone") ?: "UTC"))
                    }
                }
            }
            Field("booking-duration", duration, { duration = it }, "Duration (min)")
            Btn("booking-create", "Book") {
                val l = lawyer ?: return@Btn
                val s = slot ?: slots?.firstOrNull() ?: run { model.formError = "VALIDATION: choose a slot"; return@Btn }
                val d = requireInt(model, duration.or("30"), "duration") ?: return@Btn
                model.online(flush = false, block = { a ->
                    a.obj("POST", "$h/legal/bookings", jsonOf("lawyerId" to l.optString("id"), "start" to s, "durationMinutes" to d, "consultationId" to null))
                }) { slot = null; slots = null; reloadBookings() }
            }
        }
        Section("Bookings") {
            for (b in bookings) {
                RowBox("booking-row") {
                    HRow {
                        Text(lawyers.firstOrNull { it.optString("id") == b.optString("lawyerId") }?.optString("name") ?: b.optString("lawyerId"), fontSize = 12.sp)
                        TagText("booking-local", "${b.optString("localStart")} ${b.optString("timezone")}")
                    }
                    HRow {
                        TagText("booking-price", Money.formatAny(b.opt("price")))
                        Text(b.optString("currency"), fontSize = 12.sp)
                        TagText("booking-status", b.optString("status"), bold = true)
                    }
                    if (b.optString("status") == "booked") SmallBtn("booking-cancel", "Cancel") {
                        model.online(flush = false, block = { a -> a.obj("POST", "$h/legal/bookings/${b.optString("id")}/cancel") }) { reloadBookings() }
                    }
                    if (b.optString("status") == "canceled") HRow { Text("fee", fontSize = 12.sp); TagText("booking-fee", Money.formatAny(b.opt("cancellationFee"))) }
                }
            }
        }
    }
}
