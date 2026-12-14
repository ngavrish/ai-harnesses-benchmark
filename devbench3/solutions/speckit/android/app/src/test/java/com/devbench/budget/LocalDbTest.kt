package com.devbench.budget

import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.core.LocalDb
import com.devbench.budget.core.Rate
import com.devbench.budget.core.jsonArray
import com.devbench.budget.core.jsonOf
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.math.BigDecimal

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class LocalDbTest {
    private fun tx(id: String, type: String, date: String, acc: String, amount: Long, cat: String? = null, to: String? = null) =
        jsonOf(
            "type" to type, "date" to date, "accountId" to acc, "amount" to amount,
            "splits" to jsonArray(if (cat != null) listOf(jsonOf("categoryId" to cat, "amount" to amount)) else emptyList()),
            "toAccountId" to to, "toAmount" to (if (to != null) amount else null), "payee" to "p$id", "note" to "",
        )

    @Test
    fun balancesFromLocalOps() {
        val db = LocalDb("h")
        db.enqueue("account", "create", "a1", jsonOf("name" to "Cash", "currency" to "USD", "openingBalance" to 10000))
        db.enqueue("account", "create", "a2", jsonOf("name" to "Bank", "currency" to "USD", "openingBalance" to 0))
        db.enqueue("category", "create", "c1", jsonOf("name" to "Food", "kind" to "expense"))
        db.enqueue("transaction", "create", "t1", tx("1", "expense", "2026-03-05", "a1", 1500, "c1"))
        db.enqueue("transaction", "create", "t2", tx("2", "transfer", "2026-03-06", "a1", 2000, to = "a2"))
        val v = db.view("USD")
        assertEquals(listOf("Cash", "Bank"), v.accounts.map { it.name })
        assertEquals(6500L, v.accounts[0].balance)
        assertEquals(2000L, v.accounts[1].balance)
        assertEquals(listOf("t2", "t1"), v.transactions.map { it.id })
    }

    @Test
    fun coalescesUnsentOpsAndDropsCreateDelete() {
        val db = LocalDb("h")
        db.enqueue("account", "create", "a1", jsonOf("name" to "Cash", "currency" to "USD", "openingBalance" to 0))
        db.enqueue("account", "update", "a1", jsonOf("name" to "Wallet"))
        assertEquals(1, db.queue.size)
        assertEquals("Wallet", db.queue[0].data!!.getString("name"))
        db.enqueue("account", "delete", "a1", null)
        assertEquals(0, db.queue.size)

        // server entity: update + update coalesce, delete keeps a single delete op
        db.putServer("account", "a2", jsonOf("id" to "a2", "name" to "Bank", "currency" to "USD", "openingBalance" to 0, "version" to 3))
        db.enqueue("account", "update", "a2", jsonOf("name" to "B1"))
        assertEquals(3L, db.queue[0].baseVersion)
        db.queue[0].sent = true
        db.enqueue("account", "update", "a2", jsonOf("name" to "B2"))
        assertEquals(2, db.queue.size)
        assertEquals(4L, db.queue[1].baseVersion)
        assertEquals("B2", db.view("USD").accounts.single().name)
    }

    @Test
    fun budgetsWithRolloverAndRates() {
        val db = LocalDb("h")
        db.putServer("account", "a1", jsonOf("id" to "a1", "name" to "Cash", "currency" to "USD", "openingBalance" to 0, "version" to 1))
        db.putServer("account", "e1", jsonOf("id" to "e1", "name" to "Euro", "currency" to "EUR", "openingBalance" to 0, "version" to 1))
        db.putServer("category", "c1", jsonOf("id" to "c1", "name" to "Food", "kind" to "expense", "version" to 1))
        db.enqueue("budget", "create", "2026-02:c1", jsonOf("month" to "2026-02", "categoryId" to "c1", "limit" to 10000, "rollover" to true))
        db.enqueue("budget", "create", "2026-03:c1", jsonOf("month" to "2026-03", "categoryId" to "c1", "limit" to 5000, "rollover" to false))
        db.enqueue("transaction", "create", "t1", tx("1", "expense", "2026-02-10", "a1", 4000, "c1"))
        db.enqueue("transaction", "create", "t2", tx("2", "expense", "2026-03-10", "a1", 1000, "c1"))
        var rows = db.view("USD").budgetRows("2026-03")
        assertEquals(1000L, rows.single().spent)
        assertEquals(10000L, rows.single().remaining) // 5000 + carry 6000 - 1000

        db.enqueue("transaction", "create", "t3", tx("3", "expense", "2026-03-11", "e1", 1000, "c1"))
        rows = db.view("USD").budgetRows("2026-03")
        assertNull(rows.single().spent) // no EUR rate locally and no server value
        db.rates = listOf(Rate("EUR", "2026-01-01", BigDecimal("1.5")))
        rows = db.view("USD").budgetRows("2026-03")
        assertEquals(2500L, rows.single().spent)
        assertEquals(8500L, rows.single().remaining)
    }

    @Test
    fun persistsAndAppliesChanges() {
        val db = LocalDb("h")
        db.enqueue("category", "create", "c1", jsonOf("name" to "Food", "kind" to "expense"))
        db.applyChange(JSONObject("""{"seq":1,"entity":"account","id":"a1","deleted":false,"data":{"id":"a1","name":"Cash","currency":"USD","openingBalance":5,"version":1}}"""))
        db.applyChange(JSONObject("""{"seq":2,"entity":"rule","id":"r1","deleted":false,"data":{"id":"r1"}}"""))
        db.cursor = 2
        val copy = LocalDb.fromJson("h", JSONObject(db.toJson().toString()))
        assertEquals(2L, copy.cursor)
        assertEquals(1, copy.queue.size)
        assertEquals(db.clientId, copy.clientId)
        val v = copy.view("USD")
        assertEquals("Cash", v.accounts.single().name)
        assertEquals("Food", v.categories.single().name)
        copy.applyChange(JSONObject("""{"seq":3,"entity":"account","id":"a1","deleted":true,"data":null}"""))
        assertEquals(0, copy.view("USD").accounts.size)
    }
}
