package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppState
import com.devbench.budget.data.Calc
import com.devbench.budget.data.Money
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.objs
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonObject
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

private val CURRENCY_RE = Regex("^[A-Z]{3}$")
private val MONTH_RE = Regex("^\\d{4}-(0[1-9]|1[0-2])$")

fun isDate(s: String): Boolean = runCatching { LocalDate.parse(s); Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s) }.getOrDefault(false)

@Composable
fun ViewerNote(s: AppState) {
    if (!s.canEdit) Text("Read-only access (viewer)", color = Color.Gray, fontSize = 12.sp)
}

// ---------------- Accounts ----------------

@Composable
fun AccountsScreen(s: AppState) {
    var name by rememberSaveable { mutableStateOf("") }
    var currency by rememberSaveable(s.hid) { mutableStateOf(s.baseCurrency) }
    var opening by rememberSaveable { mutableStateOf("") }
    val accounts = s.list("account")
    val txs = s.list("transaction")
    Title("Accounts")
    ViewerNote(s)
    if (s.canEdit) {
        Field("account-name", "Account name", name, { name = it })
        Field("account-currency", "Currency", currency, { currency = it })
        Field("account-opening", "Opening balance", opening, { opening = it })
        Btn("account-add", "Add account") {
            val n = name.trim()
            val cur = currency.trim().uppercase()
            val ob = if (opening.isBlank()) 0L else Money.parse(opening, allowNegative = true)
            when {
                n.isEmpty() || n.length > 50 -> s.formError = "VALIDATION: account name must be 1–50 characters"
                !CURRENCY_RE.matches(cur) -> s.formError = "VALIDATION: currency must be 3 uppercase letters"
                ob == null -> s.formError = "VALIDATION: invalid opening balance"
                accounts.any { (it.str("name") ?: "").trim().equals(n, ignoreCase = true) } -> s.formError = "DUPLICATE_NAME: account name already exists"
                else -> if (s.mutate { it.create("account", UUID.randomUUID().toString(), jobj("name" to n, "currency" to cur, "openingBalance" to ob)) }) {
                    name = ""; opening = ""
                }
            }
        }
    }
    accounts.forEach { a ->
        ItemRow("account-row") {
            Line {
                Text(a.str("name") ?: "", modifier = Modifier.weight(1f))
                Text(a.str("currency") ?: "", fontSize = 12.sp, color = Color.Gray)
                Tagged("account-balance", Money.format(Calc.balance(a, txs)))
                if (s.canEdit) SmallBtn("account-delete", "Delete") {
                    val id = a.str("id") ?: ""
                    if (txs.any { it.str("accountId") == id || it.str("toAccountId") == id }) s.formError = "IN_USE: account has transactions"
                    else s.mutate { it.delete("account", id) }
                }
            }
        }
    }
}

// ---------------- Categories ----------------

@Composable
fun CategoriesScreen(s: AppState) {
    var name by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf("expense") }
    val cats = s.list("category")
    Title("Categories")
    ViewerNote(s)
    if (s.canEdit) {
        Field("category-name", "Category name", name, { name = it })
        Dropdown("category-kind", "Kind", listOf("income" to "income", "expense" to "expense"), kind, { kind = it })
        Btn("category-add", "Add category") {
            val n = name.trim()
            when {
                n.isEmpty() || n.length > 50 -> s.formError = "VALIDATION: category name must be 1–50 characters"
                cats.any { it.str("kind") == kind && (it.str("name") ?: "").trim().equals(n, ignoreCase = true) } -> s.formError = "DUPLICATE_NAME: category already exists"
                else -> if (s.mutate { it.create("category", UUID.randomUUID().toString(), jobj("name" to n, "kind" to kind)) }) name = ""
            }
        }
    }
    cats.forEach { c ->
        ItemRow("category-row") {
            Line {
                Text(c.str("name") ?: "", modifier = Modifier.weight(1f))
                Text("(${c.str("kind") ?: ""})", fontSize = 12.sp, color = Color.Gray)
                if (s.canEdit) SmallBtn("category-delete", "Delete") {
                    val id = c.str("id") ?: ""
                    if (s.list("transaction").any { t -> t.objs("splits").any { it.str("categoryId") == id } }) s.formError = "IN_USE: category has transactions"
                    else s.mutate { e ->
                        s.list("budget").filter { it.str("categoryId") == id }.forEach { b -> e.delete("budget", b.str("id") ?: "") }
                        e.delete("category", id)
                    }
                }
            }
        }
    }
}

// ---------------- Transactions ----------------

class SplitRow(cat: String?, amount: String) {
    var category by mutableStateOf(cat)
    var amount by mutableStateOf(amount)
}

class TxForm {
    var editingId by mutableStateOf<String?>(null)
    var type by mutableStateOf("expense")
    var account by mutableStateOf<String?>(null)
    var date by mutableStateOf(LocalDate.now().toString())
    var amount by mutableStateOf("")
    var payee by mutableStateOf("")
    var note by mutableStateOf("")
    var toAccount by mutableStateOf<String?>(null)
    var toAmount by mutableStateOf("")
    val splits = mutableStateListOf(SplitRow(null, ""))

    fun reset(keepContext: Boolean = true) {
        editingId = null
        amount = ""; payee = ""; note = ""; toAmount = ""
        splits.clear(); splits.add(SplitRow(null, ""))
        if (!keepContext) { type = "expense"; account = null; toAccount = null; date = LocalDate.now().toString() }
    }
}

@Composable
fun TransactionsScreen(s: AppState) {
    val f = remember(s.hid) { TxForm() }
    val accounts = s.list("account")
    val cats = s.list("category")
    val txs = s.list("transaction")
    val accOptions = accounts.map { (it.str("id") ?: "") to (it.str("name") ?: "") }
    Title("Transactions")
    ViewerNote(s)
    if (s.canEdit) {
        Line {
            listOf("expense", "income", "transfer").forEach { t ->
                SmallBtn("tx-type-$t", if (f.type == t) "[$t]" else t, enabled = f.editingId == null) {
                    if (f.type != t) { f.type = t; f.splits.forEach { it.category = null } }
                }
            }
        }
        if (f.editingId != null) Text("Editing transaction", color = Color.Gray, fontSize = 12.sp)
        Dropdown("tx-account", "Account", accOptions, f.account ?: accOptions.firstOrNull()?.first, { f.account = it })
        Field("tx-date", "Date (YYYY-MM-DD)", f.date, { f.date = it })
        Field("tx-amount", "Amount", f.amount, { f.amount = it })
        Field("tx-payee", "Payee", f.payee, { f.payee = it })
        Field("tx-note", "Note", f.note, { f.note = it })
        if (f.type == "transfer") {
            Dropdown("tx-to-account", "To account", accOptions, f.toAccount, { f.toAccount = it })
            Field("tx-to-amount", "To amount", f.toAmount, { f.toAmount = it })
        } else {
            val catOptions = cats.filter { it.str("kind") == f.type }.map { (it.str("id") ?: "") to (it.str("name") ?: "") }
            f.splits.forEachIndexed { i, row ->
                Column(Modifier.padding(start = 8.dp)) {
                    Text("Split ${i + 1}", fontSize = 12.sp, color = Color.Gray)
                    Dropdown("tx-split-category", "Category", catOptions, row.category, { row.category = it })
                    Field("tx-split-amount", "Split amount", row.amount, { row.amount = it })
                }
            }
            SmallBtn("tx-split-add", "Add split") { f.splits.add(SplitRow(null, "")) }
        }
        Line {
            Btn("tx-save", if (f.editingId == null) "Save" else "Save changes") { saveTx(s, f, accounts, cats) }
            if (f.editingId != null) SmallBtn("tx-cancel-edit", "Cancel") { f.reset() }
        }
    }
    Calc.sortTransactions(txs) { id -> s.engine?.ordOf("transaction", id) ?: 0 }.forEach { t ->
        ItemRow("tx-row") {
            Line {
                Text(Money.format(t.long("amount") ?: 0))
                Text(t.str("payee") ?: "", modifier = Modifier.weight(1f))
                Text(t.str("date") ?: "", fontSize = 12.sp, color = Color.Gray)
            }
            val note = t.str("note") ?: ""
            if (note.isNotEmpty()) Text(note, fontSize = 13.sp)
            if (s.canEdit) Line {
                SmallBtn("tx-edit", "Edit") { loadTx(f, t) }
                SmallBtn("tx-delete", "Delete") {
                    val id = t.str("id") ?: ""
                    s.mutate { it.delete("transaction", id) }
                    if (f.editingId == id) f.reset()
                }
            }
        }
    }
}

private fun loadTx(f: TxForm, t: JsonObject) {
    f.editingId = t.str("id")
    f.type = t.str("type") ?: "expense"
    f.account = t.str("accountId")
    f.date = t.str("date") ?: ""
    f.amount = Money.format(t.long("amount") ?: 0)
    f.payee = t.str("payee") ?: ""
    f.note = t.str("note") ?: ""
    f.toAccount = t.str("toAccountId")
    f.toAmount = t.long("toAmount")?.let { Money.format(it) } ?: ""
    f.splits.clear()
    val sp = t.objs("splits")
    if (sp.isEmpty()) f.splits.add(SplitRow(null, ""))
    else if (sp.size == 1) f.splits.add(SplitRow(sp[0].str("categoryId"), ""))
    else sp.forEach { f.splits.add(SplitRow(it.str("categoryId"), Money.format(it.long("amount") ?: 0))) }
}

private fun saveTx(s: AppState, f: TxForm, accounts: List<JsonObject>, cats: List<JsonObject>) {
    fun err(m: String) { s.formError = "VALIDATION: $m" }
    val accId = f.account ?: accounts.firstOrNull()?.str("id")
    val acc = accounts.firstOrNull { it.str("id") == accId } ?: return err("account is required")
    if (!isDate(f.date.trim())) return err("date must be YYYY-MM-DD")
    val amount = Money.parse(f.amount) ?: return err("invalid amount")
    if (amount <= 0) return err("amount must be > 0")
    if (f.payee.length > 100) return err("payee too long")
    if (f.note.length > 200) return err("note too long")
    val data = LinkedHashMap<String, Any?>()
    data["type"] = f.type
    data["date"] = f.date.trim()
    data["accountId"] = accId
    data["amount"] = amount
    data["payee"] = f.payee
    data["note"] = f.note
    if (f.type == "transfer") {
        val to = accounts.firstOrNull { it.str("id") == f.toAccount } ?: return err("target account is required")
        if (to.str("id") == accId) return err("target account must differ")
        val toAmount = if (f.toAmount.isBlank()) {
            if (to.str("currency") != acc.str("currency")) return err("toAmount required for different currencies")
            amount
        } else Money.parse(f.toAmount) ?: return err("invalid to amount")
        if (toAmount <= 0) return err("to amount must be > 0")
        data["splits"] = emptyList<Any>()
        data["toAccountId"] = to.str("id")
        data["toAmount"] = toAmount
    } else {
        val splits = ArrayList<Map<String, Any?>>()
        for ((i, row) in f.splits.withIndex()) {
            val catId = row.category ?: cats.firstOrNull { it.str("kind") == f.type }?.str("id").takeIf { f.splits.size == 1 && i == 0 }
                ?: return err("category is required in split ${i + 1}")
            val cat = cats.firstOrNull { it.str("id") == catId } ?: return err("unknown category")
            if (cat.str("kind") != f.type) return err("category kind must match type")
            val a = if (row.amount.isBlank() && f.splits.size == 1) amount else Money.parse(row.amount) ?: return err("invalid split amount")
            if (a <= 0) return err("split amount must be > 0")
            splits.add(mapOf("categoryId" to catId, "amount" to a))
        }
        if (splits.map { it["categoryId"] }.toSet().size != splits.size) return err("duplicate category in splits")
        if (splits.sumOf { it["amount"] as Long } != amount) return err("splits must sum to amount")
        if (splits.size > 20) return err("too many splits")
        data["splits"] = splits
        data["toAccountId"] = null
        data["toAmount"] = null
    }
    val editing = f.editingId
    if (editing == null) {
        if (s.mutate { it.create("transaction", UUID.randomUUID().toString(), jobj(*data.map { it.key to it.value }.toTypedArray())) }) f.reset()
    } else {
        val cur = s.engine?.get("transaction", editing) ?: return err("transaction no longer exists")
        val patch = LinkedHashMap<String, Any?>()
        val full = jobj(*data.map { it.key to it.value }.toTypedArray())
        for ((k, v) in full) {
            if (k == "type") continue
            if (cur[k]?.toString() != v.toString()) patch[k] = v
        }
        if (patch.isEmpty()) { f.reset(); return }
        if (s.mutate { it.update("transaction", editing, jobj(*patch.map { it.key to it.value }.toTypedArray())) }) f.reset()
    }
}

// ---------------- Budgets ----------------

@Composable
fun BudgetsScreen(s: AppState) {
    var month by rememberSaveable { mutableStateOf(YearMonth.now().toString()) }
    var category by rememberSaveable { mutableStateOf<String?>(null) }
    var limit by rememberSaveable { mutableStateOf("") }
    var rollover by rememberSaveable { mutableStateOf(false) }
    var serverRows by remember { mutableStateOf<Map<String, JsonObject>>(emptyMap()) }
    val cats = s.list("category")
    val expense = cats.filter { it.str("kind") == "expense" }
    val m = month.trim()
    val validMonth = MONTH_RE.matches(m)
    LaunchedEffect(m, s.hid, s.dataVersion) {
        val id = s.hid
        if (validMonth && id != null && s.online) {
            s.bgQuiet({ s.api.call("GET", "/api/households/$id/budgets?month=$m") }) { r ->
                serverRows = (r as? kotlinx.serialization.json.JsonArray)?.mapNotNull { it as? JsonObject }?.associateBy { it.str("id") ?: "" } ?: emptyMap()
            }
        }
    }
    Title("Budgets")
    ViewerNote(s)
    Field("budget-month", "Month (YYYY-MM)", month, { month = it })
    if (s.canEdit) {
        Dropdown("budget-category", "Category", expense.map { (it.str("id") ?: "") to (it.str("name") ?: "") }, category, { category = it })
        Field("budget-limit", "Limit", limit, { limit = it })
        Toggle("budget-rollover", "Rollover", rollover, { rollover = it })
        Btn("budget-save", "Save budget") {
            val lim = Money.parse(limit)
            val cat = category
            when {
                !validMonth -> s.formError = "VALIDATION: month must be YYYY-MM"
                cat == null || expense.none { it.str("id") == cat } -> s.formError = "VALIDATION: expense category is required"
                lim == null || lim <= 0 -> s.formError = "VALIDATION: limit must be > 0"
                else -> {
                    val id = "$m:$cat"
                    val ok = s.mutate { e ->
                        if (e.get("budget", id) != null) e.update("budget", id, jobj("limit" to lim, "rollover" to rollover))
                        else e.create("budget", id, jobj("month" to m, "categoryId" to cat, "limit" to lim, "rollover" to rollover))
                    }
                    if (ok) limit = ""
                }
            }
        }
    }
    if (validMonth) {
        val rows = Calc.budgets(m, s.list("budget"), cats, s.list("transaction"), s.list("account"), s.rates, s.baseCurrency)
        rows.forEach { b ->
            val srv = serverRows[b.id]
            val spent = b.spent ?: srv?.long("spent")
            val remaining = b.remaining ?: srv?.long("remaining")
            ItemRow("budget-row") {
                Line {
                    Text(b.categoryName, modifier = Modifier.weight(1f))
                    Text("limit ${Money.format(b.limit)}", fontSize = 12.sp, color = Color.Gray)
                }
                Line {
                    Text("spent", fontSize = 12.sp)
                    Tagged("budget-spent", spent?.let { Money.format(it) } ?: "—")
                    Text("remaining", fontSize = 12.sp)
                    Tagged("budget-remaining", remaining?.let { Money.format(it) } ?: "—")
                    Tagged("budget-status", if ((remaining ?: 0) >= 0) "OK" else "OVER", bold = true)
                }
            }
        }
    }
}

// ---------------- Reports ----------------

@Composable
fun ReportsScreen(s: AppState) {
    var from by rememberSaveable { mutableStateOf("") }
    var to by rememberSaveable { mutableStateOf("") }
    val thisMonth = YearMonth.now().toString()
    var rows by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    Title("Reports — cashflow")
    Field("report-from", "From (YYYY-MM)", from, { from = it }, placeholder = thisMonth)
    Field("report-to", "To (YYYY-MM)", to, { to = it }, placeholder = thisMonth)
    Btn("report-show", "Show") {
        val id = s.hid ?: return@Btn
        s.bg({ s.api.call("GET", "/api/households/$id/reports/cashflow?from=${from.trim().ifEmpty { thisMonth }}&to=${to.trim().ifEmpty { thisMonth }}") as JsonObject }, onError = { rows = emptyList() }) { r ->
            rows = r.objs("months")
        }
    }
    rows.forEach { r ->
        ItemRow("cashflow-row") {
            Text(r.str("month") ?: "")
            Line {
                Text("income", fontSize = 12.sp); Tagged("cashflow-income", Money.format(r.long("income") ?: 0))
                Text("expense", fontSize = 12.sp); Tagged("cashflow-expense", Money.format(r.long("expense") ?: 0))
                Text("net", fontSize = 12.sp); Tagged("cashflow-net", Money.format(r.long("net") ?: 0))
            }
        }
    }
}

// ---------------- Import ----------------

@Composable
fun ImportScreen(s: AppState) {
    var account by rememberSaveable { mutableStateOf<String?>(null) }
    var inc by rememberSaveable { mutableStateOf<String?>(null) }
    var exp by rememberSaveable { mutableStateOf<String?>(null) }
    var csv by rememberSaveable { mutableStateOf("") }
    var result by rememberSaveable { mutableStateOf<String?>(null) }
    val accounts = s.list("account")
    val cats = s.list("category")
    Title("Import CSV")
    ViewerNote(s)
    Dropdown("import-account", "Account", accounts.map { (it.str("id") ?: "") to (it.str("name") ?: "") }, account, { account = it })
    Dropdown("import-income-category", "Income category", cats.filter { it.str("kind") == "income" }.map { (it.str("id") ?: "") to (it.str("name") ?: "") }, inc, { inc = it })
    Dropdown("import-expense-category", "Expense category", cats.filter { it.str("kind") == "expense" }.map { (it.str("id") ?: "") to (it.str("name") ?: "") }, exp, { exp = it })
    Field("import-csv", "CSV (date,amount,payee,note)", csv, { csv = it }, singleLine = false, minLines = 4)
    Btn("import-run", "Import", enabled = s.canEdit) {
        val id = s.hid ?: return@Btn
        val acc = account ?: accounts.firstOrNull()?.str("id")
        if (acc == null) { s.formError = "VALIDATION: account is required"; return@Btn }
        result = null
        s.bg({
            s.syncBlocking()
            val r = s.api.call("POST", "/api/households/$id/accounts/$acc/import", jobj(
                    "csv" to csv,
                    "incomeCategoryId" to (inc ?: cats.firstOrNull { it.str("kind") == "income" }?.str("id")),
                    "expenseCategoryId" to (exp ?: cats.firstOrNull { it.str("kind") == "expense" }?.str("id")),
                )) as JsonObject
            r
        }) { r ->
            result = "imported ${r.long("imported") ?: 0}, duplicates ${r.long("duplicates") ?: 0}, errors ${r.objs("errors").size}"
            s.requestSync()
        }
    }
    result?.let { Tagged("import-result", it) }
}
