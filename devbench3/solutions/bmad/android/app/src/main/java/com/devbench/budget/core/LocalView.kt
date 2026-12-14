package com.devbench.budget.core

import org.json.JSONArray
import org.json.JSONObject
import java.time.YearMonth

class BudgetRow(
    val id: String,
    val month: String,
    val categoryId: String,
    val categoryName: String,
    val limit: Long,
    val rollover: Boolean,
    val spent: Long,
    val carryIn: Long,
    val remaining: Long,
) {
    val available: Long get() = limit + carryIn
    val over: Boolean get() = remaining < 0
}

/** Immutable snapshot of the local view (server state + queued ops). */
class ViewData(
    val accounts: List<JSONObject>,
    val categories: List<JSONObject>,
    val transactions: List<JSONObject>,
    val budgets: Map<String, JSONObject>,
    val balances: Map<String, Long>,
    val baseCurrency: String,
    val role: String,
    val pending: Int,
    private val rates: List<Rate>,
    private val serverBudgets: Map<String, JSONObject>,
) {
    val accountById: Map<String, JSONObject> = accounts.associateBy { it.getString("id") }
    val categoryById: Map<String, JSONObject> = categories.associateBy { it.getString("id") }

    fun budgetsFor(month: String): List<BudgetRow> =
        LocalView.budgetsForMonth(month, budgets, transactions, accountById, categoryById, rates, baseCurrency, serverBudgets)

    companion object {
        val EMPTY = ViewData(emptyList(), emptyList(), emptyList(), emptyMap(), emptyMap(), "USD", "owner", 0, emptyList(), emptyMap())
    }
}

/** Offline computations (SPEC §5) over the local view. */
object LocalView {
    private fun copy(o: JSONObject) = JSONObject(o.toString())

    /** Server maps with the queued ops applied in order. Caller holds the data lock. */
    fun applyQueue(data: HouseholdData): Map<String, LinkedHashMap<String, JSONObject>> {
        val out = HashMap<String, LinkedHashMap<String, JSONObject>>()
        for (e in SYNC_ENTITIES) {
            val m = LinkedHashMap<String, JSONObject>()
            for ((k, v) in data.map(e)) m[k] = copy(v)
            out[e] = m
        }
        for (op in data.queue) {
            val m = out.getOrPut(op.entity) { LinkedHashMap() }
            when (op.action) {
                "create" -> {
                    val o = copy(op.data ?: JSONObject())
                    o.put("id", op.id)
                    o.put("version", 1)
                    if (op.entity == "transaction") {
                        if (!o.has("payee")) o.put("payee", "")
                        if (!o.has("note")) o.put("note", "")
                        if (!o.has("splits")) o.put("splits", JSONArray())
                    }
                    if (op.entity == "account" && !o.has("openingBalance")) o.put("openingBalance", 0)
                    if (op.entity == "budget" && !o.has("rollover")) o.put("rollover", false)
                    m[op.id] = o
                }
                "update" -> {
                    val cur = m[op.id] ?: continue
                    val d = op.data ?: continue
                    for (k in d.keys()) cur.put(k, d.get(k))
                }
                "delete" -> m.remove(op.id)
            }
        }
        return out
    }

    fun build(data: HouseholdData): ViewData {
        val maps = applyQueue(data)
        fun ordered(e: String) = maps[e]!!.values.sortedWith(compareBy({ data.order[it.getString("id")] ?: Long.MAX_VALUE }, { it.getString("id") }))
        val accounts = ordered("account")
        val categories = ordered("category")
        val txs = sortTransactions(maps["transaction"]!!.values.toList(), data.order)
        val balances = balances(accounts, txs)
        return ViewData(
            accounts, categories, txs, maps["budget"]!!, balances, data.baseCurrency, data.role,
            data.queue.size, data.rates, HashMap(data.serverBudgets),
        )
    }

    /** Date desc, then later created first. */
    fun sortTransactions(txs: List<JSONObject>, order: Map<String, Long>): List<JSONObject> =
        txs.sortedWith(
            compareByDescending<JSONObject> { it.optString("date") }
                .thenByDescending { order[it.optString("id")] ?: Long.MAX_VALUE }
                .thenByDescending { it.optString("id") },
        )

    fun balances(accounts: List<JSONObject>, txs: List<JSONObject>): Map<String, Long> {
        val bal = HashMap<String, Long>()
        for (a in accounts) bal[a.getString("id")] = a.optLong("openingBalance", 0)
        for (t in txs) {
            val acc = t.optString("accountId")
            val amount = t.optLong("amount", 0)
            when (t.optString("type")) {
                "income" -> bal[acc]?.let { bal[acc] = it + amount }
                "expense" -> bal[acc]?.let { bal[acc] = it - amount }
                "transfer" -> {
                    bal[acc]?.let { bal[acc] = it - amount }
                    val to = t.optString("toAccountId")
                    val toAmount = if (t.isNull("toAmount")) amount else t.optLong("toAmount", amount)
                    bal[to]?.let { bal[to] = it + toAmount }
                }
            }
        }
        return bal
    }

    /** Transaction list filters (SPEC §5). */
    fun filter(txs: List<JSONObject>, accountId: String? = null, from: String? = null, to: String? = null, categoryId: String? = null): List<JSONObject> =
        txs.filter { t ->
            (accountId == null || t.optString("accountId") == accountId || (!t.isNull("toAccountId") && t.optString("toAccountId") == accountId)) &&
                (from == null || t.optString("date") >= from) &&
                (to == null || t.optString("date") <= to) &&
                (categoryId == null || splits(t).any { it.optString("categoryId") == categoryId })
        }

    fun splits(t: JSONObject): List<JSONObject> {
        val a = t.optJSONArray("splits") ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    }

    /** Rate with the greatest date ≤ [date]; "1" for the base currency; null if missing. */
    fun rateOn(rates: List<Rate>, baseCurrency: String, currency: String, date: String): String? {
        if (currency == baseCurrency) return "1"
        var best: Rate? = null
        for (r in rates) {
            if (r.currency == currency && r.date <= date && (best == null || r.date > best.date)) best = r
        }
        return best?.rate
    }

    fun prevMonth(month: String): String? = try {
        YearMonth.parse(month).minusMonths(1).toString()
    } catch (_: Exception) {
        null
    }

    fun budgetsForMonth(
        month: String,
        budgets: Map<String, JSONObject>,
        txs: List<JSONObject>,
        accounts: Map<String, JSONObject>,
        categories: Map<String, JSONObject>,
        rates: List<Rate>,
        baseCurrency: String,
        serverBudgets: Map<String, JSONObject>,
    ): List<BudgetRow> {
        val spentMemo = HashMap<String, Long>()
        fun spent(m: String, categoryId: String): Long {
            val key = "$m:$categoryId"
            spentMemo[key]?.let { return it }
            var sum = 0L
            var missing = false
            for (t in txs) {
                if (t.optString("type") != "expense" || !t.optString("date").startsWith("$m-")) continue
                val cur = accounts[t.optString("accountId")]?.optString("currency") ?: baseCurrency
                for (s in splits(t)) {
                    if (s.optString("categoryId") != categoryId) continue
                    val rate = rateOn(rates, baseCurrency, cur, t.optString("date"))
                    if (rate == null) missing = true else sum += Money.convert(s.optLong("amount"), rate)
                }
            }
            if (missing) serverBudgets[key]?.let { if (it.has("spent")) sum = it.optLong("spent") }
            spentMemo[key] = sum
            return sum
        }

        val remMemo = HashMap<String, Long>()

        // remaining(M) = limit + carryIn(M) - spent(M); carryIn(M) = remaining(M-1) when that budget rolls over.
        fun carryIn(m: String, categoryId: String): Long {
            val chain = ArrayList<Pair<String, JSONObject>>()
            var cur = m
            while (chain.size < 1200) {
                val pm = prevMonth(cur) ?: break
                val prev = budgets["$pm:$categoryId"] ?: break
                if (!prev.optBoolean("rollover", false)) break
                chain.add(pm to prev)
                if (remMemo.containsKey("$pm:$categoryId")) break
                cur = pm
            }
            var carry = 0L
            for ((pm, prev) in chain.asReversed()) {
                val key = "$pm:$categoryId"
                val r = remMemo[key] ?: (prev.optLong("limit") + carry - spent(pm, categoryId)).also { remMemo[key] = it }
                carry = r
            }
            return carry
        }

        val rows = ArrayList<BudgetRow>()
        for (b in budgets.values) {
            if (b.optString("month") != month) continue
            val cid = b.optString("categoryId")
            val cat = categories[cid] ?: continue
            val ci = carryIn(month, cid)
            val sp = spent(month, cid)
            rows.add(
                BudgetRow(
                    b.optString("id", "$month:$cid"), month, cid, cat.optString("name"), b.optLong("limit"),
                    b.optBoolean("rollover", false), sp, ci, b.optLong("limit") + ci - sp,
                ),
            )
        }
        rows.sortWith(compareBy<BudgetRow>({ it.categoryName.lowercase() }, { it.id }))
        return rows
    }
}
