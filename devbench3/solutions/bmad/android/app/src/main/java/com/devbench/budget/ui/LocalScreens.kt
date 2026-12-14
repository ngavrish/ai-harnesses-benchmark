package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.devbench.budget.AppState
import com.devbench.budget.core.LocalView
import com.devbench.budget.core.Money
import com.devbench.budget.core.Queue
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

private val CURRENCY = Regex("^[A-Z]{3}$")
private val MONTH = Regex("^\\d{4}-(0[1-9]|1[0-2])$")

fun validDate(s: String): Boolean = Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s) && try {
    LocalDate.parse(s)
    true
} catch (_: Exception) {
    false
}

// ---------------------------------------------------------------------------------- accounts
@Composable
fun AccountsScreen(state: AppState) {
    val v = state.view
    var name by remember { mutableStateOf("") }
    var currency by remember(state.hid, v.baseCurrency) { mutableStateOf(v.baseCurrency) }
    var opening by remember { mutableStateOf("") }
    Title("Accounts")
    if (!state.isViewer) {
        Field("account-name", "Name", name, { name = it })
        Field("account-currency", "Currency", currency, { currency = it.uppercase() })
        Field("account-opening", "Opening balance", opening, { opening = it })
        Btn("account-add", "Add account") {
            val ok = state.mutate { d, view ->
                val n = name.trim()
                val c = currency.trim().uppercase()
                val ob = if (opening.isBlank()) 0L else Money.parse(opening, allowNegative = true)
                when {
                    n.isEmpty() || n.length > 50 -> "VALIDATION: name must be 1-50 characters"
                    !CURRENCY.matches(c) -> "VALIDATION: currency must be 3 uppercase letters"
                    ob == null -> "VALIDATION: opening balance must be a decimal with at most 2 fraction digits"
                    view.accounts.any { it.optString("name").trim().equals(n, ignoreCase = true) } -> "DUPLICATE_NAME: account '$n' already exists"
                    else -> {
                        Queue.create(d, "account", UUID.randomUUID().toString(), JSONObject().put("name", n).put("currency", c).put("openingBalance", ob))
                        null
                    }
                }
            }
            if (ok) {
                name = ""
                opening = ""
            }
        }
    }
    for (a in v.accounts) {
        val id = a.getString("id")
        TagRow("account-row") {
            Text(a.optString("name"), style = MaterialTheme.typography.bodyLarge)
            HRow {
                TagText("account-balance", Money.format(v.balances[id] ?: 0L))
                Text(a.optString("currency"))
                if (!state.isViewer) {
                    SmallBtn("account-delete", "Delete") {
                        state.mutate { d, view ->
                            val used = view.transactions.any { t -> t.optString("accountId") == id || (!t.isNull("toAccountId") && t.optString("toAccountId") == id) }
                            if (used) {
                                "IN_USE: account is referenced by transactions"
                            } else {
                                Queue.delete(d, "account", id)
                                null
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------- categories
@Composable
fun CategoriesScreen(state: AppState) {
    val v = state.view
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("expense") }
    Title("Categories")
    if (!state.isViewer) {
        Field("category-name", "Name", name, { name = it })
        EnumDropdown("category-kind", "Kind", listOf("income", "expense"), kind, { kind = it })
        Btn("category-add", "Add category") {
            val ok = state.mutate { d, view ->
                val n = name.trim()
                when {
                    n.isEmpty() || n.length > 50 -> "VALIDATION: name must be 1-50 characters"
                    view.categories.any { it.optString("kind") == kind && it.optString("name").trim().equals(n, ignoreCase = true) } ->
                        "DUPLICATE_NAME: category '$n' already exists"
                    else -> {
                        Queue.create(d, "category", UUID.randomUUID().toString(), JSONObject().put("name", n).put("kind", kind))
                        null
                    }
                }
            }
            if (ok) name = ""
        }
    }
    for (c in v.categories) {
        val id = c.getString("id")
        TagRow("category-row") {
            Text(c.optString("name"), style = MaterialTheme.typography.bodyLarge)
            HRow {
                Text(c.optString("kind"))
                if (!state.isViewer) {
                    SmallBtn("category-delete", "Delete") {
                        state.mutate { d, view ->
                            if (view.transactions.any { t -> LocalView.splits(t).any { it.optString("categoryId") == id } }) {
                                "IN_USE: category is referenced by transactions"
                            } else {
                                Queue.delete(d, "category", id)
                                null
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------- transactions
private class SplitRow(category: String?, amount: String) {
    var category by mutableStateOf(category)
    var amount by mutableStateOf(amount)
}

@Composable
fun TransactionsScreen(state: AppState) {
    val v = state.view
    var type by remember { mutableStateOf("expense") }
    var account by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    var amount by remember { mutableStateOf("") }
    var payee by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var toAccount by remember { mutableStateOf<String?>(null) }
    var toAmount by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf<String?>(null) }
    val splits = remember { mutableStateListOf(SplitRow(null, "")) }

    val accountOptions = v.accounts.map { it.getString("id") to it.optString("name") }
    val catOptions = v.categories.filter { it.optString("kind") == type }.map { it.getString("id") to it.optString("name") }
    val effAccount = account?.takeIf { id -> accountOptions.any { it.first == id } } ?: accountOptions.firstOrNull()?.first

    fun reset() {
        editing = null
        amount = ""
        payee = ""
        note = ""
        toAmount = ""
        toAccount = null
        splits.clear()
        splits.add(SplitRow(null, ""))
    }

    fun buildData(view: com.devbench.budget.core.ViewData): Pair<JSONObject?, String?> {
        val acc = effAccount ?: return null to "VALIDATION: account is required"
        if (!validDate(date.trim())) return null to "VALIDATION: date must be YYYY-MM-DD"
        val amt = Money.parse(amount) ?: return null to "VALIDATION: amount must be a positive decimal with at most 2 fraction digits"
        if (amt <= 0) return null to "VALIDATION: amount must be > 0"
        if (payee.length > 100) return null to "VALIDATION: payee too long"
        if (note.length > 200) return null to "VALIDATION: note too long"
        val data = JSONObject().put("type", type).put("date", date.trim()).put("accountId", acc).put("amount", amt)
            .put("payee", payee).put("note", note)
        if (type == "transfer") {
            val to = toAccount?.takeIf { id -> accountOptions.any { it.first == id } } ?: return null to "VALIDATION: destination account is required"
            if (to == acc) return null to "VALIDATION: destination account must differ"
            val sameCur = view.accountById[acc]?.optString("currency") == view.accountById[to]?.optString("currency")
            val ta = if (toAmount.isBlank()) {
                if (!sameCur) return null to "VALIDATION: toAmount is required for different currencies"
                amt
            } else {
                Money.parse(toAmount)?.takeIf { it > 0 } ?: return null to "VALIDATION: invalid toAmount"
            }
            data.put("splits", JSONArray()).put("toAccountId", to).put("toAmount", ta)
        } else {
            val arr = JSONArray()
            val seen = HashSet<String>()
            var sum = 0L
            for (s in splits) {
                val cat = s.category?.takeIf { id -> catOptions.any { it.first == id } } ?: catOptions.firstOrNull()?.first
                    ?: return null to "VALIDATION: split category is required"
                if (!seen.add(cat)) return null to "VALIDATION: duplicate split category"
                val sa = if (splits.size == 1 && s.amount.isBlank()) amt else (Money.parse(s.amount)?.takeIf { it > 0 } ?: return null to "VALIDATION: invalid split amount")
                sum += sa
                arr.put(JSONObject().put("categoryId", cat).put("amount", sa))
            }
            if (sum != amt) return null to "VALIDATION: splits must sum to amount"
            data.put("splits", arr).put("toAccountId", JSONObject.NULL).put("toAmount", JSONObject.NULL)
        }
        return data to null
    }

    Title("Transactions")
    if (!state.isViewer) {
        HRow {
            for (t in listOf("expense", "income", "transfer")) {
                SmallBtn("tx-type-$t", if (type == t) "[$t]" else t, enabled = editing == null) {
                    type = t
                    splits.forEach { it.category = null }
                }
            }
        }
        Dropdown("tx-account", "Account", accountOptions, effAccount, { account = it })
        Field("tx-date", "Date (YYYY-MM-DD)", date, { date = it })
        Field("tx-amount", "Amount", amount, { amount = it })
        Field("tx-payee", "Payee", payee, { payee = it })
        Field("tx-note", "Note", note, { note = it })
        if (type == "transfer") {
            Dropdown("tx-to-account", "To account", accountOptions, toAccount, { toAccount = it })
            Field("tx-to-amount", "To amount (empty = amount)", toAmount, { toAmount = it })
        } else {
            for ((i, s) in splits.withIndex()) {
                Column(Modifier.padding(start = 8.dp)) {
                    Text("Split ${i + 1}", style = MaterialTheme.typography.labelSmall)
                    val eff = s.category?.takeIf { id -> catOptions.any { it.first == id } } ?: catOptions.firstOrNull()?.first
                    Dropdown("tx-split-category", "Category", catOptions, eff, { s.category = it })
                    Field("tx-split-amount", "Split amount", s.amount, { s.amount = it })
                }
            }
            SmallBtn("tx-split-add", "Add split") { splits.add(SplitRow(null, "")) }
        }
        HRow {
            Btn("tx-save", if (editing == null) "Save" else "Save changes") {
                val editId = editing
                val ok = state.mutate { d, view ->
                    val (data, err) = buildData(view)
                    if (err != null || data == null) return@mutate err
                    if (editId == null) {
                        Queue.create(d, "transaction", UUID.randomUUID().toString(), data)
                    } else {
                        val cur = view.transactions.firstOrNull { it.optString("id") == editId } ?: return@mutate "NOT_FOUND: transaction no longer exists"
                        data.remove("type")
                        val patch = JSONObject()
                        for (k in data.keys()) {
                            val nv = data.get(k)
                            val ov = if (cur.has(k)) cur.get(k) else JSONObject.NULL
                            if (nv.toString() != ov.toString()) patch.put(k, nv)
                        }
                        Queue.update(d, "transaction", editId, patch)
                    }
                    null
                }
                if (ok) reset()
            }
            if (editing != null) SmallBtn("tx-cancel-edit", "Cancel") { reset() }
        }
    }
    for (t in v.transactions) {
        val id = t.getString("id")
        TagRow("tx-row") {
            HRow {
                Text(t.optString("date"))
                Text(Money.format(t.optLong("amount")), style = MaterialTheme.typography.bodyLarge)
                Text(t.optString("type"))
            }
            val accName = v.accountById[t.optString("accountId")]?.optString("name") ?: ""
            val toName = if (t.optString("type") == "transfer") " → " + (v.accountById[t.optString("toAccountId")]?.optString("name") ?: "") else ""
            Text(accName + toName, style = MaterialTheme.typography.bodySmall)
            if (t.optString("payee").isNotEmpty()) Text(t.optString("payee"))
            if (t.optString("note").isNotEmpty()) Text(t.optString("note"), style = MaterialTheme.typography.bodySmall)
            if (!state.isViewer) {
                HRow {
                    SmallBtn("tx-edit", "Edit") {
                        editing = id
                        type = t.optString("type")
                        account = t.optString("accountId")
                        date = t.optString("date")
                        amount = Money.format(t.optLong("amount"))
                        payee = t.optString("payee")
                        note = t.optString("note")
                        toAccount = if (t.isNull("toAccountId")) null else t.optString("toAccountId")
                        toAmount = if (t.isNull("toAmount")) "" else Money.format(t.optLong("toAmount"))
                        splits.clear()
                        val ss = LocalView.splits(t)
                        if (ss.isEmpty()) {
                            splits.add(SplitRow(null, ""))
                        } else {
                            ss.forEach { splits.add(SplitRow(it.optString("categoryId"), Money.format(it.optLong("amount")))) }
                        }
                        state.clearError()
                    }
                    SmallBtn("tx-delete", "Delete") {
                        state.mutate { d, _ ->
                            Queue.delete(d, "transaction", id)
                            null
                        }
                        if (editing == id) reset()
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------- budgets
@Composable
fun BudgetsScreen(state: AppState) {
    val v = state.view
    var month by remember { mutableStateOf(YearMonth.now().toString()) }
    var category by remember { mutableStateOf<String?>(null) }
    var limit by remember { mutableStateOf("") }
    var rollover by remember { mutableStateOf(false) }
    val catOptions = v.categories.filter { it.optString("kind") == "expense" }.map { it.getString("id") to it.optString("name") }
    val effCat = category?.takeIf { id -> catOptions.any { it.first == id } } ?: catOptions.firstOrNull()?.first
    val validMonth = MONTH.matches(month.trim())

    LaunchedEffect(state.hid, month, v.pending == 0) {
        val m = month.trim()
        if (MONTH.matches(m) && state.hid.isNotEmpty()) {
            state.request({ api -> api.getArr("${state.h}/budgets?month=$m") }, clearError = false, silent = true) { arr ->
                state.rememberServerBudgets(arr)
            }
        }
    }

    Title("Budgets")
    Field("budget-month", "Month (YYYY-MM)", month, { month = it })
    if (!state.isViewer) {
        Dropdown("budget-category", "Category", catOptions, effCat, { category = it })
        Field("budget-limit", "Limit", limit, { limit = it })
        SwitchRow("budget-rollover", "Rollover", rollover, { rollover = it })
        Btn("budget-save", "Save budget") {
            val ok = state.mutate { d, view ->
                val m = month.trim()
                val lim = Money.parse(limit)
                when {
                    !MONTH.matches(m) -> "VALIDATION: month must be YYYY-MM"
                    effCat == null -> "VALIDATION: expense category is required"
                    lim == null || lim <= 0 -> "VALIDATION: limit must be a positive decimal"
                    else -> {
                        val id = "$m:$effCat"
                        if (view.budgets.containsKey(id)) {
                            Queue.update(d, "budget", id, JSONObject().put("limit", lim).put("rollover", rollover))
                        } else {
                            Queue.create(d, "budget", id, JSONObject().put("month", m).put("categoryId", effCat).put("limit", lim).put("rollover", rollover))
                        }
                        null
                    }
                }
            }
            if (ok) limit = ""
        }
    }
    if (validMonth) {
        for (b in v.budgetsFor(month.trim())) {
            TagRow("budget-row") {
                Text(b.categoryName, style = MaterialTheme.typography.bodyLarge)
                HRow {
                    Text("limit ${Money.format(b.limit)}" + if (b.rollover) " (rollover)" else "")
                }
                HRow {
                    Text("spent")
                    TagText("budget-spent", Money.format(b.spent))
                    Text("remaining")
                    TagText("budget-remaining", Money.format(b.remaining))
                    TagText("budget-status", if (b.remaining >= 0) "OK" else "OVER", bold = true)
                }
            }
        }
    }
}
