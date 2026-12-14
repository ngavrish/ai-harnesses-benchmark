package com.devbench.budget

import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.core.HouseholdData
import com.devbench.budget.core.LocalView
import com.devbench.budget.core.Queue
import com.devbench.budget.core.Rate
import com.devbench.budget.core.Store
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.nio.file.Files

@RunWith(AndroidJUnit4::class)
class CoreTest {
    private fun acc(id: String, cur: String = "USD", opening: Long = 0) =
        JSONObject().put("id", id).put("name", id).put("currency", cur).put("openingBalance", opening).put("version", 1)

    private fun cat(id: String, name: String, kind: String = "expense") =
        JSONObject().put("id", id).put("name", name).put("kind", kind).put("version", 1)

    private fun tx(id: String, type: String, date: String, acc: String, amount: Long, cat: String? = null, to: String? = null, toAmount: Long? = null) =
        JSONObject().put("id", id).put("type", type).put("date", date).put("accountId", acc).put("amount", amount)
            .put("splits", if (cat == null) JSONArray() else JSONArray().put(JSONObject().put("categoryId", cat).put("amount", amount)))
            .put("toAccountId", to ?: JSONObject.NULL).put("toAmount", toAmount ?: JSONObject.NULL)
            .put("payee", "").put("note", "").put("version", 1)

    private fun budget(month: String, cat: String, limit: Long, rollover: Boolean) =
        JSONObject().put("id", "$month:$cat").put("month", month).put("categoryId", cat).put("limit", limit).put("rollover", rollover).put("version", 1)

    private fun data(): HouseholdData {
        val d = HouseholdData("h")
        d.baseCurrency = "USD"
        fun add(e: String, o: JSONObject) {
            d.map(e)[o.getString("id")] = o
            d.touchOrder(o.getString("id"))
        }
        add("account", acc("a1", opening = 10000))
        add("account", acc("a2", "EUR", 0))
        add("category", cat("food", "Food"))
        add("category", cat("salary", "Salary", "income"))
        add("category", cat("auto", "auto"))
        add("transaction", tx("t1", "income", "2026-03-01", "a1", 5000, "salary"))
        add("transaction", tx("t2", "expense", "2026-03-05", "a1", 2000, "food"))
        add("transaction", tx("t3", "transfer", "2026-03-05", "a1", 1000, to = "a2", toAmount = 900))
        add("transaction", tx("t4", "expense", "2026-03-10", "a2", 1000, "food"))
        return d
    }

    @Test
    fun balancesAndOrdering() {
        val v = LocalView.build(data())
        assertEquals(10000L + 5000 - 2000 - 1000, v.balances["a1"])
        assertEquals(900L - 1000, v.balances["a2"])
        assertEquals(listOf("t4", "t3", "t2", "t1"), v.transactions.map { it.getString("id") })
        assertEquals(listOf("t3"), LocalView.filter(v.transactions, accountId = "a2", to = "2026-03-05").map { it.getString("id") })
        assertEquals(listOf("t4", "t2"), LocalView.filter(v.transactions, categoryId = "food").map { it.getString("id") })
    }

    @Test
    fun budgetsWithRatesAndRollover() {
        val d = data()
        d.rates = listOf(Rate("EUR", "2026-01-01", "1.100000"), Rate("EUR", "2026-03-08", "1.200000"))
        d.map("budget")["2026-02:food"] = budget("2026-02", "food", 1000, true)
        d.map("budget")["2026-03:food"] = budget("2026-03", "food", 5000, false)
        d.map("budget")["2026-03:auto"] = budget("2026-03", "auto", 100, false)
        val rows = LocalView.build(d).budgetsFor("2026-03")
        assertEquals(listOf("auto", "Food"), rows.map { it.categoryName })
        val food = rows[1]
        assertEquals(2000L + 1200, food.spent)
        assertEquals(1000L, food.carryIn)
        assertEquals(5000L + 1000 - 3200, food.remaining)
        assertFalse(food.over)
    }

    @Test
    fun missingRateFallsBackToServerValue() {
        val d = data()
        d.map("budget")["2026-03:food"] = budget("2026-03", "food", 1000, false)
        d.serverBudgets["2026-03:food"] = JSONObject().put("spent", 3100)
        val food = LocalView.build(d).budgetsFor("2026-03").single()
        assertEquals(3100L, food.spent)
        assertTrue(food.over)
    }

    @Test
    fun queueAppliesAndCoalesces() {
        val d = data()
        Queue.create(d, "account", "n1", JSONObject().put("name", "New").put("currency", "USD").put("openingBalance", 500))
        Queue.update(d, "account", "n1", JSONObject().put("name", "Newer"))
        assertEquals(1, d.queue.size)
        assertEquals("Newer", d.queue[0].data!!.getString("name"))

        Queue.update(d, "transaction", "t2", JSONObject().put("payee", "A"))
        Queue.update(d, "transaction", "t2", JSONObject().put("note", "B"))
        assertEquals(2, d.queue.size)
        assertEquals(1, d.queue[1].baseVersion)
        assertEquals("A", d.queue[1].data!!.getString("payee"))
        assertEquals("B", d.queue[1].data!!.getString("note"))

        val v = LocalView.build(d)
        assertEquals("Newer", v.accountById["n1"]!!.getString("name"))
        assertEquals(500L, v.balances["n1"])
        assertEquals("A", v.transactions.first { it.getString("id") == "t2" }.getString("payee"))

        Queue.delete(d, "account", "n1")
        assertEquals(1, d.queue.size)
        Queue.delete(d, "transaction", "t2")
        assertEquals(1, d.queue.size)
        assertEquals("delete", d.queue[0].action)
        assertFalse(LocalView.build(d).transactions.any { it.getString("id") == "t2" })

        // in-flight ops are never merged into
        d.queue[0].inFlight = true
        Queue.create(d, "category", "c9", JSONObject().put("name", "X").put("kind", "expense"))
        d.queue[1].inFlight = true
        Queue.update(d, "category", "c9", JSONObject().put("name", "Y"))
        assertEquals(3, d.queue.size)
    }

    @Test
    fun updateBehindInFlightOpResolvesBaseAtPush() {
        val d = data()
        Queue.update(d, "account", "a1", JSONObject().put("name", "First"))
        d.queue[0].inFlight = true
        Queue.update(d, "account", "a1", JSONObject().put("name", "Second"))
        Queue.delete(d, "transaction", "t1")
        assertEquals(null, d.queue[1].baseVersion)
        assertEquals(1, d.queue[2].baseVersion)
        // first push lands: server version becomes 2, then the queued update is resolved against it
        d.map("account")["a1"] = acc("a1", opening = 10000).put("name", "First").put("version", 2)
        d.queue.removeAt(0)
        Queue.resolveBaseVersions(d, d.queue)
        assertEquals(2, d.queue[0].baseVersion)
        assertEquals(1, d.queue[1].baseVersion)
    }

    @Test
    fun compactAfterFailedPushMergesUpdates() {
        val d = data()
        Queue.update(d, "account", "a1", JSONObject().put("name", "First"))
        d.queue[0].inFlight = true
        Queue.update(d, "account", "a1", JSONObject().put("openingBalance", 5))
        Queue.create(d, "category", "c9", JSONObject().put("name", "X").put("kind", "expense"))
        d.queue[2].inFlight = true
        Queue.update(d, "category", "c9", JSONObject().put("name", "Y"))
        assertEquals(4, d.queue.size)
        // push failed: in-flight flags are reset and the queue compacted
        d.queue.forEach { it.inFlight = false }
        Queue.compact(d)
        assertEquals(2, d.queue.size)
        val acc = d.queue[0]
        assertEquals("update", acc.action)
        assertEquals(1, acc.baseVersion)
        assertEquals("First", acc.data!!.getString("name"))
        assertEquals(5, acc.data!!.getInt("openingBalance"))
        assertEquals("create", d.queue[1].action)
        assertEquals("Y", d.queue[1].data!!.getString("name"))
    }

    @Test
    fun persistsRoundTrip() {
        val dir = Files.createTempDirectory("store").toFile()
        val store = Store(dir)
        val d = data()
        d.cursor = 42
        Queue.create(d, "category", "c1", JSONObject().put("name", "X").put("kind", "expense"))
        store.save(d)
        val back = store.load("h")
        assertEquals(42L, back.cursor)
        assertEquals(1, back.queue.size)
        assertEquals(4, back.map("transaction").size)
        assertEquals(LocalView.build(d).balances, LocalView.build(back).balances)
    }
}
