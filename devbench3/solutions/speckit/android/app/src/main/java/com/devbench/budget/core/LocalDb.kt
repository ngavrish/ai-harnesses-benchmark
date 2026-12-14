package com.devbench.budget.core

import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal
import java.util.UUID

data class Op(
    val opId: String,
    val entity: String,
    val action: String,
    val id: String,
    val baseVersion: Long?,
    var data: JSONObject?,
    var sent: Boolean = false,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("opId", opId); put("entity", entity); put("action", action); put("id", id)
        put("baseVersion", baseVersion ?: JSONObject.NULL)
        put("data", data ?: JSONObject.NULL)
    }

    fun toStoreJson(): JSONObject = toJson().put("sent", sent)

    companion object {
        fun fromJson(o: JSONObject) = Op(
            o.getString("opId"), o.getString("entity"), o.getString("action"), o.getString("id"),
            o.lng("baseVersion"), o.optJSONObject("data"), o.optBoolean("sent", false),
        )
    }
}

data class Account(val id: String, val name: String, val currency: String, val openingBalance: Long, val version: Long, val balance: Long)
data class Category(val id: String, val name: String, val kind: String, val version: Long)
data class Split(val categoryId: String, val amount: Long)
data class Tx(
    val id: String, val type: String, val date: String, val accountId: String, val amount: Long,
    val splits: List<Split>, val toAccountId: String?, val toAmount: Long?, val payee: String, val note: String,
    val version: Long,
)
data class Budget(val id: String, val month: String, val categoryId: String, val limit: Long, val rollover: Boolean, val version: Long)
data class BudgetRow(val budget: Budget, val categoryName: String, val spent: Long?, val remaining: Long?)
data class Rate(val currency: String, val date: String, val rate: BigDecimal)

/** Immutable snapshot of the local state = server state + re-applied pending ops. */
data class View(
    val accounts: List<Account> = emptyList(),
    val categories: List<Category> = emptyList(),
    val transactions: List<Tx> = emptyList(),
    val budgets: List<Budget> = emptyList(),
    val baseCurrency: String = "USD",
    val rates: List<Rate> = emptyList(),
    val serverBudgets: Map<String, JSONObject> = emptyMap(),
) {
    fun account(id: String?) = accounts.firstOrNull { it.id == id }
    fun category(id: String?) = categories.firstOrNull { it.id == id }

    fun rateOn(currency: String, date: String): BigDecimal? {
        if (currency == baseCurrency) return BigDecimal.ONE
        return rates.filter { it.currency == currency && it.date <= date }.maxByOrNull { it.date }?.rate
    }

    private fun spent(month: String, categoryId: String): Long? {
        var total = 0L
        for (t in transactions) {
            if (t.type != "expense" || !t.date.startsWith("$month-")) continue
            val cur = account(t.accountId)?.currency ?: baseCurrency
            for (s in t.splits) {
                if (s.categoryId != categoryId) continue
                val r = rateOn(cur, t.date) ?: return null
                total += Money.convert(s.amount, r)
            }
        }
        return total
    }

    private fun remaining(month: String, categoryId: String, depth: Int = 0): Long? {
        val b = budgets.firstOrNull { it.month == month && it.categoryId == categoryId } ?: return null
        val sp = spent(month, categoryId) ?: return serverBudgets[b.id]?.lng("remaining")
        var carry = 0L
        val prevMonth = prevMonth(month)
        val prev = budgets.firstOrNull { it.month == prevMonth && it.categoryId == categoryId }
        if (prev != null && prev.rollover && depth < 600) {
            carry = remaining(prevMonth, categoryId, depth + 1) ?: return serverBudgets[b.id]?.lng("remaining")
        }
        return b.limit + carry - sp
    }

    fun budgetRows(month: String): List<BudgetRow> =
        budgets.filter { it.month == month }.map { b ->
            val name = category(b.categoryId)?.name ?: ""
            val sp = spent(month, b.categoryId) ?: serverBudgets[b.id]?.lng("spent")
            BudgetRow(b, name, sp, remaining(month, b.categoryId))
        }.sortedWith(compareBy<BudgetRow>({ it.categoryName.lowercase() }, { it.budget.id }))

    companion object {
        fun prevMonth(month: String): String {
            val y = month.substring(0, 4).toInt()
            val m = month.substring(5, 7).toInt()
            return if (m == 1) "%04d-12".format(y - 1) else "%04d-%02d".format(y, m - 1)
        }
    }
}

/** Persistent per-household offline store with an operation queue (SPEC §8). Not thread-safe; callers lock. */
class LocalDb(val householdId: String) {
    val server: MutableMap<String, LinkedHashMap<String, JSONObject>> = linkedMapOf()
    val queue: MutableList<Op> = mutableListOf()
    var cursor: Long = 0
    val order: MutableMap<String, Long> = mutableMapOf()
    var orderCounter: Long = 0
    var clientId: String = UUID.randomUUID().toString()
    var rates: List<Rate> = emptyList()
    val serverBudgets: MutableMap<String, JSONObject> = mutableMapOf()

    private fun map(entity: String) = server.getOrPut(entity) { linkedMapOf() }

    fun rank(id: String): Long = order.getOrPut(id) { ++orderCounter }

    fun resetServer() {
        server.clear()
        cursor = 0
        serverBudgets.clear()
    }

    fun putServer(entity: String, id: String, data: JSONObject) {
        if (entity !in SYNCED) return
        map(entity)[id] = data
        rank(id)
    }

    fun removeServer(entity: String, id: String) {
        server[entity]?.remove(id)
    }

    /** Applies one change record from `GET H/changes`. */
    fun applyChange(c: JSONObject) {
        val entity = c.optString("entity")
        val id = c.optString("id")
        if (entity !in SYNCED) return
        val data = c.optJSONObject("data")
        if (c.optBoolean("deleted", false) || data == null) removeServer(entity, id) else putServer(entity, id, data)
    }

    /** Re-ranks entities to match the server's creation order (ids listed oldest-created first). */
    fun reRank(idsOldestFirst: List<String>) {
        for (id in idsOldestFirst) order[id] = ++orderCounter
        for (op in queue) if (op.action == "create") order[op.id] = ++orderCounter
    }

    // ---------------------------------------------------------------- local state

    /** Local entity maps: server state with pending operations re-applied. */
    fun localMaps(): Map<String, LinkedHashMap<String, JSONObject>> {
        val out = linkedMapOf<String, LinkedHashMap<String, JSONObject>>()
        for (e in SYNCED) out[e] = LinkedHashMap(server[e] ?: linkedMapOf())
        for (op in queue) {
            val m = out.getOrPut(op.entity) { linkedMapOf() }
            when (op.action) {
                "create" -> if (!m.containsKey(op.id)) {
                    val o = (op.data ?: JSONObject()).copy()
                    o.put("id", op.id); o.put("version", 1)
                    m[op.id] = o
                }
                "update" -> m[op.id]?.let { cur ->
                    val o = cur.copy()
                    op.data?.let { d -> d.keys().forEach { k -> o.put(k, d.get(k)) } }
                    o.put("version", (cur.lng("version") ?: 0) + 1)
                    if (op.entity == "transaction") fixTransfer(o, op.data)
                    m[op.id] = o
                }
                "delete" -> m.remove(op.id)
            }
        }
        return out
    }

    private fun fixTransfer(o: JSONObject, patch: JSONObject?) {
        if (o.optString("type") == "transfer" && patch != null && patch.has("amount") && !patch.has("toAmount")) {
            // same-currency transfer follows amount; approximate locally
            o.put("toAmount", patch.get("amount"))
        }
    }

    fun localEntity(entity: String, id: String): JSONObject? = localMaps()[entity]?.get(id)

    fun newOpId(): String = UUID.randomUUID().toString()

    /** Adds a local change to the queue, coalescing with not-yet-sent operations on the same entity. */
    fun enqueue(entity: String, action: String, id: String, data: JSONObject?) {
        when (action) {
            "create" -> {
                queue.add(Op(newOpId(), entity, "create", id, null, data))
                order[id] = ++orderCounter
            }
            "update" -> {
                val last = queue.lastOrNull { it.entity == entity && it.id == id }
                if (last != null && !last.sent && (last.action == "create" || last.action == "update")) {
                    val d = (last.data ?: JSONObject()).copy()
                    data?.keys()?.forEach { k -> d.put(k, data.get(k)) }
                    last.data = d
                } else {
                    val base = localEntity(entity, id)?.lng("version")
                    queue.add(Op(newOpId(), entity, "update", id, base, data))
                }
            }
            "delete" -> {
                val ops = queue.filter { it.entity == entity && it.id == id }
                if (ops.isNotEmpty() && ops.none { it.sent } && ops.first().action == "create") {
                    queue.removeAll { it.entity == entity && it.id == id }
                    return
                }
                val base = localEntity(entity, id)?.lng("version")
                queue.removeAll { it.entity == entity && it.id == id && !it.sent && it.action == "update" }
                queue.add(Op(newOpId(), entity, "delete", id, base, null))
            }
        }
    }

    fun view(baseCurrency: String): View {
        val maps = localMaps()
        val txs = maps["transaction"]!!.values.map { parseTx(it) }
        val balances = HashMap<String, Long>()
        for (t in txs) {
            when (t.type) {
                "income" -> balances.merge(t.accountId, t.amount, Long::plus)
                "expense" -> balances.merge(t.accountId, -t.amount, Long::plus)
                "transfer" -> {
                    balances.merge(t.accountId, -t.amount, Long::plus)
                    t.toAccountId?.let { balances.merge(it, t.toAmount ?: t.amount, Long::plus) }
                }
            }
        }
        val accounts = maps["account"]!!.values.map {
            val id = it.optString("id")
            val ob = it.lng("openingBalance") ?: 0
            Account(id, it.optString("name"), it.optString("currency"), ob, it.lng("version") ?: 1, ob + (balances[id] ?: 0))
        }.sortedBy { order[it.id] ?: Long.MAX_VALUE }
        val categories = maps["category"]!!.values.map {
            Category(it.optString("id"), it.optString("name"), it.optString("kind"), it.lng("version") ?: 1)
        }.sortedBy { order[it.id] ?: Long.MAX_VALUE }
        val budgets = maps["budget"]!!.values.map {
            val id = it.optString("id")
            Budget(
                id, it.str("month") ?: id.substringBefore(':'), it.str("categoryId") ?: id.substringAfter(':'),
                it.lng("limit") ?: 0, it.optBoolean("rollover", false), it.lng("version") ?: 1,
            )
        }
        val sortedTx = txs.sortedWith(compareByDescending<Tx> { it.date }.thenByDescending { order[it.id] ?: 0L })
        return View(accounts, categories, sortedTx, budgets, baseCurrency, rates, HashMap(serverBudgets))
    }

    // ---------------------------------------------------------------- persistence

    fun toJson(): JSONObject {
        val o = JSONObject()
        val srv = JSONObject()
        for ((e, m) in server) {
            val em = JSONObject()
            for ((id, v) in m) em.put(id, v)
            srv.put(e, em)
        }
        o.put("server", srv)
        o.put("queue", JSONArray().also { a -> queue.forEach { a.put(it.toStoreJson()) } })
        o.put("cursor", cursor)
        o.put("order", JSONObject().also { oo -> order.forEach { (k, v) -> oo.put(k, v) } })
        o.put("orderCounter", orderCounter)
        o.put("clientId", clientId)
        o.put("rates", JSONArray().also { a ->
            rates.forEach { a.put(jsonOf("currency" to it.currency, "date" to it.date, "rate" to it.rate.toPlainString())) }
        })
        o.put("serverBudgets", JSONObject().also { sb -> serverBudgets.forEach { (k, v) -> sb.put(k, v) } })
        return o
    }

    companion object {
        val SYNCED = listOf("account", "category", "transaction", "budget")

        fun parseTx(o: JSONObject): Tx = Tx(
            o.optString("id"), o.optString("type"), o.optString("date"), o.optString("accountId"),
            o.lng("amount") ?: 0,
            o.optJSONArray("splits").objects().map { Split(it.optString("categoryId"), it.lng("amount") ?: 0) },
            o.str("toAccountId"), o.lng("toAmount"), o.str("payee") ?: "", o.str("note") ?: "", o.lng("version") ?: 1,
        )

        fun parseRates(a: JSONArray?): List<Rate> = a.objects().mapNotNull {
            val r = it.str("rate")?.toBigDecimalOrNull() ?: return@mapNotNull null
            Rate(it.optString("currency"), it.optString("date"), r)
        }

        fun fromJson(householdId: String, o: JSONObject): LocalDb {
            val db = LocalDb(householdId)
            o.optJSONObject("server")?.let { srv ->
                srv.keys().forEach { e ->
                    val em = srv.getJSONObject(e)
                    val m = linkedMapOf<String, JSONObject>()
                    em.keys().forEach { id -> m[id] = em.getJSONObject(id) }
                    db.server[e] = m
                }
            }
            db.queue.addAll(o.optJSONArray("queue").objects().map { Op.fromJson(it) })
            db.cursor = o.optLong("cursor", 0)
            o.optJSONObject("order")?.let { oo -> oo.keys().forEach { db.order[it] = oo.getLong(it) } }
            db.orderCounter = o.optLong("orderCounter", 0)
            db.clientId = o.optString("clientId", db.clientId)
            db.rates = parseRates(o.optJSONArray("rates"))
            o.optJSONObject("serverBudgets")?.let { sb -> sb.keys().forEach { db.serverBudgets[it] = sb.getJSONObject(it) } }
            return db
        }
    }
}
