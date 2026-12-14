package com.devbench.budget.acceptance

import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class UiAcceptanceTest : UiBase() {
    @get:Rule override val rule = createAndroidComposeRule<MainActivity>()

    private fun txs(s: Seed) = s.c("GET", "/transactions").body.l()
    private fun loggedIn(): Seed { val s = Seed.create(); login(s.email); openHousehold(s.hname); return s }

    @Test fun K01_register_and_create_household() {
        val email = Seed.uniq() + "@k.dev"
        waitTag("auth-email"); type("server-url", API); type("auth-email", email); type("auth-password", "password123"); tag("auth-register").tap()
        waitTag("household-name"); type("household-name", "Family"); type("household-currency", "EUR"); tag("household-create").tap()
        waitTag("nav-accounts"); waitFor { textOfTag("sync-status") == "online" }
        val tok = http(null, "POST", "/api/auth/login", mapOf("email" to email, "password" to "password123")).body.m()["token"] as String
        val hh = http(tok, "GET", "/api/me", null).body.m()["households"].l()
        assertEquals(listOf("Family" to "EUR"), hh.map { it["name"] to it["baseCurrency"] })
    }

    @Test fun K02_existing_data_shown() {
        val s = Seed.create()
        val a = s.c("POST", "/accounts", mapOf("name" to "Savings", "currency" to "USD", "openingBalance" to 123450)).body.m()
        val f = s.c("POST", "/categories", mapOf("name" to "Food", "kind" to "expense")).body.m()
        s.c("POST", "/transactions", mapOf("type" to "expense", "accountId" to a["id"], "amount" to 450, "date" to "2026-01-10", "payee" to "Bakery",
            "splits" to listOf(mapOf("categoryId" to f["id"], "amount" to 450))))
        login(s.email); openHousehold(s.hname)
        waitFor { rowCount("account-row", "Savings") == 1 }
        waitText({ inRow("account-row", "Savings", "account-balance") }, "1230.00")
        nav("transactions"); waitFor { rowCount("tx-row", "Bakery") == 1 }
        assertEquals(1, rowCount("tx-row", "4.50"))
    }

    @Test fun K03_expense_end_to_end() {
        val s = loggedIn()
        addAccount("Cash", "100"); addCategory("Food")
        saveTx("Cash", "12.5", payee = "Shop", note = "milk", date = "2026-02-03", splits = listOf("Food" to ""))
        waitFor { rowCount("tx-row", "Shop") == 1 }
        nav("accounts"); waitText({ inRow("account-row", "Cash", "account-balance") }, "87.50")
        assertEquals("87.50", textOf(inRow("account-row", "Cash", "account-balance")))
        waitSynced()
        val t = txs(s); assertEquals(1, t.size)
        assertEquals(listOf("expense", 1250L, "2026-02-03", "Shop", "milk"), listOf(t[0]["type"], t[0]["amount"], t[0]["date"], t[0]["payee"], t[0]["note"]))
    }

    @Test fun K04_split_two_categories() {
        val s = loggedIn()
        addAccount("Card"); addCategory("Food"); addCategory("Home")
        saveTx("Card", "30", payee = "Mart", splits = listOf("Food" to "20", "Home" to "10"))
        waitFor { rowCount("tx-row", "Mart") == 1 }
        waitSynced()
        val cats = s.c("GET", "/categories").body.l().associate { it["id"] to it["name"] }
        val sp = txs(s)[0]["splits"].l().map { cats[it["categoryId"]] to it["amount"] }
        assertEquals(listOf("Food" to 2000L, "Home" to 1000L), sp)
    }

    @Test fun K05_cross_currency_transfer() {
        val s = loggedIn()
        addAccount("Dollars", "100"); addAccount("Euros", "", "EUR")
        saveTx("Dollars", "50", type = "transfer", to = "Euros", toAmount = "46")
        nav("accounts")
        waitText({ inRow("account-row", "Dollars", "account-balance") }, "50.00")
        assertEquals("46.00", textOf(inRow("account-row", "Euros", "account-balance")))
        waitSynced()
        assertEquals(listOf(5000L to 4600L), txs(s).map { it["amount"] to it["toAmount"] })
    }

    @Test fun K06_edit_and_delete() {
        val s = loggedIn()
        addAccount("Cash"); addCategory("Food")
        saveTx("Cash", "10", payee = "Old", splits = listOf("Food" to ""))
        waitFor { rowCount("tx-row", "Old") == 1 }
        inRow("tx-row", "Old", "tx-edit").tap(); type("tx-payee", "New"); type("tx-note", "edited"); tag("tx-save").tap()
        waitFor { rowCount("tx-row", "New") == 1 && count("tx-row") == 1 }
        waitSynced()
        assertEquals(listOf("New" to "edited"), txs(s).map { it["payee"] to it["note"] })
        inRow("tx-row", "New", "tx-delete").tap()
        waitFor { count("tx-row") == 0 }
        waitSynced()
        assertEquals(0, txs(s).size)
    }

    @Test fun K07_invalid_amount_error() {
        val s = loggedIn()
        addAccount("Cash"); addCategory("Food")
        saveTx("Cash", "1.234", payee = "X", splits = listOf("Food" to ""))
        assertTrue(errorShown()); assertEquals(0, count("tx-row"))
        waitSynced(); assertEquals(0, txs(s).size)
    }

    @Test fun K08_budget_rollover_over() {
        val s = Seed.create()
        val a = s.c("POST", "/accounts", mapOf("name" to "Cash", "currency" to "USD")).body.m()
        val f = s.c("POST", "/categories", mapOf("name" to "Food", "kind" to "expense")).body.m()
        s.c("PUT", "/budgets/2026-01/${f["id"]}", mapOf("limit" to 10000, "rollover" to true))
        for ((amt, d) in listOf(4000 to "2026-01-10", 17000 to "2026-02-10"))
            s.c("POST", "/transactions", mapOf("type" to "expense", "accountId" to a["id"], "amount" to amt, "date" to d, "splits" to listOf(mapOf("categoryId" to f["id"], "amount" to amt))))
        login(s.email); openHousehold(s.hname); waitSynced()
        nav("budgets"); type("budget-month", "2026-02"); choose("budget-category", "Food"); type("budget-limit", "100"); tag("budget-save").tap()
        waitText({ inRow("budget-row", "Food", "budget-spent") }, "170.00")
        assertEquals("-10.00", textOf(inRow("budget-row", "Food", "budget-remaining")))
        assertEquals("OVER", textOf(inRow("budget-row", "Food", "budget-status")))
        waitSynced()
        val b = s.c("GET", "/budgets?month=2026-02").body.l()[0]
        assertEquals(listOf(10000L, 6000L, -1000L), listOf(b["limit"], b["carryIn"], b["remaining"]))
    }

    @Test fun K09_cashflow_report() {
        val s = Seed.create()
        val a = s.c("POST", "/accounts", mapOf("name" to "Cash", "currency" to "USD")).body.m()
        val f = s.c("POST", "/categories", mapOf("name" to "Food", "kind" to "expense")).body.m()
        val i = s.c("POST", "/categories", mapOf("name" to "Pay", "kind" to "income")).body.m()
        s.c("POST", "/transactions", mapOf("type" to "income", "accountId" to a["id"], "amount" to 100000, "date" to "2026-03-01", "splits" to listOf(mapOf("categoryId" to i["id"], "amount" to 100000))))
        s.c("POST", "/transactions", mapOf("type" to "expense", "accountId" to a["id"], "amount" to 2550, "date" to "2026-03-20", "splits" to listOf(mapOf("categoryId" to f["id"], "amount" to 2550))))
        login(s.email); openHousehold(s.hname)
        nav("reports"); type("report-from", "2026-02"); type("report-to", "2026-03"); tag("report-show").tap()
        waitFor { count("cashflow-row") == 2 }
        assertEquals("1000.00", textOf(inRow("cashflow-row", "2026-03", "cashflow-income")))
        assertEquals("25.50", textOf(inRow("cashflow-row", "2026-03", "cashflow-expense")))
        assertEquals("974.50", textOf(inRow("cashflow-row", "2026-03", "cashflow-net")))
        assertEquals("0.00", textOf(inRow("cashflow-row", "2026-02", "cashflow-net")))
    }

    @Test fun K10_import_csv() {
        val s = loggedIn()
        addAccount("Bank"); addCategory("Salary", "income"); addCategory("Misc"); waitSynced()
        nav("import"); choose("import-account", "Bank"); choose("import-income-category", "Salary"); choose("import-expense-category", "Misc")
        type("import-csv", "date,amount,payee,note\n2026-01-01,-5,Coffee,\n2026-01-01,-5,coffee,\n2026-01-02,1000,Job,\n2026-13-01,1,Bad,\n")
        tag("import-run").tap()
        waitFor { textOfTag("import-result").contains("imported 3, duplicates 0, errors 1") }
        tag("import-run").tap()
        waitFor { textOfTag("import-result").contains("imported 0, duplicates 3, errors 1") }
        assertEquals(3, txs(s).size)
    }

    @Test fun K11_viewer_cannot_change() {
        val owner = Seed.create(); val viewer = Seed.create()
        owner.c("POST", "/members", mapOf("email" to viewer.email, "role" to "viewer"))
        owner.c("POST", "/accounts", mapOf("name" to "Owners", "currency" to "USD", "openingBalance" to 100))
        login(viewer.email); openHousehold(owner.hname)
        waitFor { rowCount("account-row", "Owners") == 1 }
        if (exists("account-add")) { runCatching { type("account-name", "Nope") }; runCatching { tag("account-add").tap() } }
        assertEquals("0", textOfTag("sync-pending"))
        assertEquals(listOf("Owners"), owner.c("GET", "/accounts").body.l().map { it["name"] })
    }
}
