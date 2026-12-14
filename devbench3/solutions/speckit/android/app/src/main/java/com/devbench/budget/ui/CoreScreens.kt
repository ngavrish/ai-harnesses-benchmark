package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppModel
import com.devbench.budget.core.Money
import com.devbench.budget.core.Tx
import com.devbench.budget.core.jsonArray
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.lng
import com.devbench.budget.core.objects
import org.json.JSONObject

@Composable
fun AccountsScreen(model: AppModel) {
    val v = model.view
    var name by remember { mutableStateOf("") }
    var currency by remember(model.current?.id) { mutableStateOf(model.current?.baseCurrency ?: "") }
    var opening by remember { mutableStateOf("") }
    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) {
            Section("New account") {
                Field("account-name", name, { name = it }, "Name")
                Field("account-currency", currency, { currency = it }, "Currency")
                Field("account-opening", opening, { opening = it }, "Opening balance", number = true)
                Btn("account-add", "Add account") {
                    if (model.addAccount(name, currency, opening)) {
                        name = ""; opening = ""
                    }
                }
            }
        }
        Section("Accounts") {
            for (a in v.accounts) {
                RowBox("account-row") {
                    HRow {
                        Text(a.name)
                        Text(a.currency, fontSize = 12.sp, color = Color.Gray)
                        TagText("account-balance", Money.format(a.balance), bold = true)
                    }
                    if (!model.isViewer) SmallBtn("account-delete", "Delete") { model.deleteEntity("account", a.id) }
                }
            }
        }
    }
}

@Composable
fun CategoriesScreen(model: AppModel) {
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("expense") }
    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) {
            Section("New category") {
                Field("category-name", name, { name = it }, "Name")
                Dropdown("category-kind", opts("income", "expense"), kind, { kind = it }, "Kind")
                Btn("category-add", "Add category") {
                    if (model.addCategory(name, kind)) name = ""
                }
            }
        }
        Section("Categories") {
            for (c in model.view.categories) {
                RowBox("category-row") {
                    HRow {
                        Text(c.name)
                        Text(c.kind, fontSize = 12.sp, color = Color.Gray)
                        if (!model.isViewer) SmallBtn("category-delete", "Delete") { model.deleteEntity("category", c.id) }
                    }
                }
            }
        }
    }
}

class SplitRow(cat: String?, amount: String) {
    var categoryId by mutableStateOf(cat)
    var amount by mutableStateOf(amount)
}

@Composable
fun TransactionsScreen(model: AppModel) {
    val v = model.view
    var editId by remember { mutableStateOf<String?>(null) }
    var type by remember { mutableStateOf("expense") }
    var accountId by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf(today()) }
    var amount by remember { mutableStateOf("") }
    var payee by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var toAccountId by remember { mutableStateOf<String?>(null) }
    var toAmount by remember { mutableStateOf("") }
    val splits = remember { mutableStateListOf(SplitRow(null, "")) }

    fun reset() {
        editId = null; amount = ""; payee = ""; note = ""; toAmount = ""; toAccountId = null
        splits.clear(); splits.add(SplitRow(null, ""))
    }

    fun load(t: Tx) {
        editId = t.id; type = t.type; accountId = t.accountId; date = t.date
        amount = Money.format(t.amount); payee = t.payee; note = t.note
        toAccountId = t.toAccountId; toAmount = t.toAmount?.let { Money.format(it) } ?: ""
        splits.clear()
        if (t.splits.isEmpty()) splits.add(SplitRow(null, ""))
        else t.splits.forEach { splits.add(SplitRow(it.categoryId, Money.format(it.amount))) }
    }

    fun save() {
        val acc = accountId ?: v.accounts.firstOrNull()?.id
        if (acc == null) { model.formError = "VALIDATION: account required"; return }
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(date.trim())) { model.formError = "VALIDATION: date must be YYYY-MM-DD"; return }
        val amt = Money.parse(amount)
        if (amt == null || amt <= 0) { model.formError = "VALIDATION: invalid amount"; return }
        val data = jsonOf("type" to type, "date" to date.trim(), "accountId" to acc, "amount" to amt, "payee" to payee, "note" to note)
        if (type == "transfer") {
            val to = toAccountId ?: run { model.formError = "VALIDATION: destination account required"; return }
            val ta = if (toAmount.isBlank()) amt else Money.parse(toAmount)
            if (ta == null || ta <= 0) { model.formError = "VALIDATION: invalid amount"; return }
            data.put("splits", jsonArray(emptyList())); data.put("toAccountId", to); data.put("toAmount", ta)
        } else {
            val kindCats = v.categories.filter { it.kind == type }
            val list = mutableListOf<JSONObject>()
            for ((i, s) in splits.withIndex()) {
                val cat = s.categoryId ?: (if (i == 0) kindCats.firstOrNull()?.id else null)
                    ?: run { model.formError = "VALIDATION: category required"; return }
                val sa = if (splits.size == 1 && s.amount.isBlank()) amt else Money.parse(s.amount)
                if (sa == null || sa <= 0) { model.formError = "VALIDATION: invalid split amount"; return }
                list.add(jsonOf("categoryId" to cat, "amount" to sa))
            }
            if (list.sumOf { it.lng("amount") ?: 0 } != amt) { model.formError = "VALIDATION: splits must sum to amount"; return }
            data.put("splits", jsonArray(list)); data.put("toAccountId", JSONObject.NULL); data.put("toAmount", JSONObject.NULL)
        }
        if (model.saveTransaction(editId, data)) reset()
    }

    val accOpts = v.accounts.map { Opt(it.id, it.name) }
    Column(Modifier.padding(4.dp)) {
        if (!model.isViewer) {
            Section(if (editId == null) "New transaction" else "Edit transaction") {
                HRow {
                    for (t in listOf("expense", "income", "transfer")) {
                        val sel = type == t
                        SmallBtn("tx-type-$t", if (sel) "[$t]" else t, enabled = editId == null || sel) { type = t }
                    }
                }
                Dropdown("tx-account", accOpts, accountId ?: v.accounts.firstOrNull()?.id, { accountId = it }, "Account")
                Field("tx-date", date, { date = it }, "Date")
                Field("tx-amount", amount, { amount = it }, "Amount", number = true)
                Field("tx-payee", payee, { payee = it }, "Payee")
                Field("tx-note", note, { note = it }, "Note")
                if (type == "transfer") {
                    Dropdown("tx-to-account", accOpts, toAccountId, { toAccountId = it }, "To account")
                    Field("tx-to-amount", toAmount, { toAmount = it }, "To amount", number = true)
                } else {
                    val catOpts = v.categories.filter { it.kind == type }.map { Opt(it.id, it.name) }
                    splits.forEachIndexed { i, s ->
                        HRow {
                            Column(Modifier.weight(1f)) {
                                Dropdown("tx-split-category", catOpts, s.categoryId, { s.categoryId = it }, "Category", key = "split-$i")
                            }
                            Column(Modifier.weight(1f)) {
                                Field("tx-split-amount", s.amount, { s.amount = it }, "Split amount", number = true)
                            }
                        }
                    }
                    SmallBtn("tx-split-add", "Add split") { splits.add(SplitRow(null, "")) }
                }
                HRow {
                    Btn("tx-save", if (editId == null) "Save" else "Save changes") { save() }
                    if (editId != null) SmallBtn("tx-cancel-edit", "Cancel") { reset() }
                }
            }
        }
        Section("Transactions") {
            for (t in v.transactions) {
                RowBox("tx-row") {
                    HRow {
                        Text(t.date, fontSize = 12.sp)
                        Text(t.type, fontSize = 12.sp, color = Color.Gray)
                        Text(Money.format(t.amount))
                    }
                    HRow {
                        Text(t.payee)
                        Text(t.note, color = Color.Gray)
                    }
                    val acc = v.account(t.accountId)?.name ?: ""
                    val info = if (t.type == "transfer") "$acc → ${v.account(t.toAccountId)?.name ?: ""}"
                    else acc + " · " + t.splits.joinToString(", ") { (v.category(it.categoryId)?.name ?: "?") + " " + Money.format(it.amount) }
                    Text(info, fontSize = 11.sp, color = Color.Gray)
                    if (!model.isViewer) HRow {
                        SmallBtn("tx-edit", "Edit") { load(t) }
                        SmallBtn("tx-delete", "Delete") {
                            if (editId == t.id) reset()
                            model.deleteEntity("transaction", t.id)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun BudgetsScreen(model: AppModel) {
    val v = model.view
    var month by remember { mutableStateOf(model.budgetMonth) }
    var categoryId by remember { mutableStateOf<String?>(null) }
    var limit by remember { mutableStateOf("") }
    var rollover by remember { mutableStateOf(false) }
    val expense = v.categories.filter { it.kind == "expense" }
    Column(Modifier.padding(4.dp)) {
        Field("budget-month", month, {
            month = it
            if (Regex("^\\d{4}-\\d{2}$").matches(it.trim())) { model.budgetMonth = it.trim(); model.requestSync() }
        }, "Month (YYYY-MM)")
        if (!model.isViewer) {
            Section("Set budget") {
                Dropdown("budget-category", expense.map { Opt(it.id, it.name) }, categoryId, { categoryId = it }, "Category")
                Field("budget-limit", limit, { limit = it }, "Limit", number = true)
                CheckField("budget-rollover", rollover, { rollover = it }, "Rollover")
                Btn("budget-save", "Save budget") {
                    if (model.saveBudget(month, categoryId ?: expense.firstOrNull()?.id, limit, rollover)) limit = ""
                }
            }
        }
        Section("Budgets for ${month.trim()}") {
            for (r in v.budgetRows(month.trim())) {
                RowBox("budget-row") {
                    HRow {
                        Text(r.categoryName)
                        Text("limit ${Money.format(r.budget.limit)}", fontSize = 12.sp, color = Color.Gray)
                        if (r.budget.rollover) Text("rollover", fontSize = 12.sp, color = Color.Gray)
                    }
                    HRow {
                        Text("spent", fontSize = 12.sp)
                        TagText("budget-spent", r.spent?.let { Money.format(it) } ?: "—")
                        Text("remaining", fontSize = 12.sp)
                        TagText("budget-remaining", r.remaining?.let { Money.format(it) } ?: "—")
                        TagText("budget-status", if ((r.remaining ?: 0) >= 0) "OK" else "OVER", bold = true)
                    }
                    if (!model.isViewer) SmallBtn("budget-delete", "Delete") { model.deleteEntity("budget", r.budget.id) }
                }
            }
        }
    }
}

@Composable
fun ReportsScreen(model: AppModel) {
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var currency by remember { mutableStateOf("") }
    Column(Modifier.padding(4.dp)) {
        Field("report-from", from, { from = it }, "From (YYYY-MM, default this month)")
        Field("report-to", to, { to = it }, "To (YYYY-MM, default this month)")
        Btn("report-show", "Show") {
            model.online(block = { a -> a.obj("GET", "${model.hPath}/reports/cashflow?from=${from.or(thisMonth())}&to=${to.or(thisMonth())}") }) { r ->
                currency = r.optString("baseCurrency")
                rows = r.optJSONArray("months").objects()
            }
        }
        if (rows.isNotEmpty()) Label("Cashflow ($currency)")
        for (r in rows) {
            RowBox("cashflow-row") {
                HRow {
                    Text(r.optString("month"))
                    Text("in", fontSize = 11.sp); TagText("cashflow-income", Money.format(r.lng("income") ?: 0))
                    Text("out", fontSize = 11.sp); TagText("cashflow-expense", Money.format(r.lng("expense") ?: 0))
                    Text("net", fontSize = 11.sp); TagText("cashflow-net", Money.format(r.lng("net") ?: 0))
                }
            }
        }
    }
}

@Composable
fun ImportScreen(model: AppModel) {
    val v = model.view
    var accountId by remember { mutableStateOf<String?>(null) }
    var incomeCat by remember { mutableStateOf<String?>(null) }
    var expenseCat by remember { mutableStateOf<String?>(null) }
    var csv by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<String?>(null) }
    var errors by remember { mutableStateOf<List<String>>(emptyList()) }
    Column(Modifier.padding(4.dp)) {
        Dropdown("import-account", v.accounts.map { Opt(it.id, it.name) }, accountId, { accountId = it }, "Account")
        Dropdown("import-income-category", v.categories.filter { it.kind == "income" }.map { Opt(it.id, it.name) }, incomeCat, { incomeCat = it }, "Income category")
        Dropdown("import-expense-category", v.categories.filter { it.kind == "expense" }.map { Opt(it.id, it.name) }, expenseCat, { expenseCat = it }, "Expense category")
        Field("import-csv", csv, { csv = it }, "CSV (date,amount,payee,note)", singleLine = false)
        Btn("import-run", "Import", enabled = !model.isViewer) {
            val acc = accountId ?: v.accounts.firstOrNull()?.id
            if (acc == null) { model.formError = "VALIDATION: account required"; return@Btn }
            val inc = incomeCat ?: v.categories.firstOrNull { it.kind == "income" }?.id
            val exp = expenseCat ?: v.categories.firstOrNull { it.kind == "expense" }?.id
            model.online(block = { a ->
                a.obj("POST", "${model.hPath}/accounts/$acc/import", jsonOf("csv" to csv, "incomeCategoryId" to inc, "expenseCategoryId" to exp))
            }) { r ->
                val errs = r.optJSONArray("errors").objects()
                result = "imported ${r.optLong("imported")}, duplicates ${r.optLong("duplicates")}, errors ${errs.size}"
                errors = errs.map { "line ${it.optLong("line")}: ${it.optString("message")}" }
                model.requestSync()
            }
        }
        result?.let { TagText("import-result", it, bold = true) }
        errors.forEach { Text(it, fontSize = 12.sp, color = Color.Gray) }
    }
}
