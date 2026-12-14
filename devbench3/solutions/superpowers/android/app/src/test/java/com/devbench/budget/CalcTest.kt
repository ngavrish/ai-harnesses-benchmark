package com.devbench.budget

import com.devbench.budget.data.Calc
import com.devbench.budget.data.Rate
import com.devbench.budget.data.jobj
import com.devbench.budget.data.str
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CalcTest {
    private val usd = jobj("id" to "a", "currency" to "USD", "openingBalance" to 1000)
    private val eur = jobj("id" to "b", "currency" to "EUR", "openingBalance" to 0)

    private fun tx(id: String, type: String, date: String, acc: String, amount: Long, cat: String? = null, to: String? = null, toAmount: Long? = null) =
        jobj(
            "id" to id, "type" to type, "date" to date, "accountId" to acc, "amount" to amount,
            "splits" to (if (cat != null) listOf(mapOf("categoryId" to cat, "amount" to amount)) else emptyList()),
            "toAccountId" to to, "toAmount" to toAmount,
        )

    @Test
    fun balanceCountsAllKinds() {
        val txs = listOf(
            tx("1", "income", "2026-01-01", "a", 500, "inc"),
            tx("2", "expense", "2026-01-02", "a", 200, "food"),
            tx("3", "transfer", "2026-01-03", "a", 100, to = "b", toAmount = 90),
        )
        assertEquals(1200L, Calc.balance(usd, txs))
        assertEquals(90L, Calc.balance(eur, txs))
        assertEquals(1500L, Calc.balance(usd, txs, "2026-01-01"))
    }

    @Test
    fun sortsByDateDescThenNewestFirst() {
        val txs = listOf(tx("x", "expense", "2026-01-01", "a", 1), tx("y", "expense", "2026-01-02", "a", 1), tx("z", "expense", "2026-01-01", "a", 1))
        val ord = mapOf("x" to 1L, "y" to 2L, "z" to 3L)
        assertEquals(listOf("y", "z", "x"), Calc.sortTransactions(txs) { ord[it]!! }.map { it.str("id") })
    }

    @Test
    fun budgetsWithRolloverAndRates() {
        val cats = listOf(jobj("id" to "food", "name" to "Food", "kind" to "expense"))
        val budgets = listOf(
            jobj("id" to "2026-01:food", "month" to "2026-01", "categoryId" to "food", "limit" to 1000, "rollover" to true),
            jobj("id" to "2026-02:food", "month" to "2026-02", "categoryId" to "food", "limit" to 1000, "rollover" to false),
        )
        val txs = listOf(
            tx("1", "expense", "2026-01-10", "a", 1500, "food"),
            tx("2", "expense", "2026-02-10", "b", 100, "food"),
        )
        val rates = listOf(Rate("EUR", "2026-01-01", "1.500000"))
        val rows = Calc.budgets("2026-02", budgets, cats, txs, listOf(usd, eur), rates, "USD")
        assertEquals(1, rows.size)
        assertEquals(150L, rows[0].spent)
        assertEquals(-500L, rows[0].carryIn)
        assertEquals(350L, rows[0].remaining)
        val noRate = Calc.budgets("2026-02", budgets, cats, txs, listOf(usd, eur), emptyList(), "USD")
        assertNull(noRate[0].remaining)
    }
}
