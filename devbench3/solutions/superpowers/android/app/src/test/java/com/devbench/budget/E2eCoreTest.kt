package com.devbench.budget

import android.content.Intent
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assert
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.LocalDate
import java.time.YearMonth

/** Real-server E2E: FB_SERVER_URL=http://127.0.0.1:PORT [FB_MOCK_URL=http://127.0.0.1:MOCK] ./gradlew testDebugUnitTest --tests '*E2e*' */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w360dp-h800dp-xxhdpi")
class E2eCoreTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()
    private lateinit var e: E2e
    private var proxy: Proxy? = null

    @Before
    fun setUp() {
        assumeTrue(System.getenv("FB_SERVER_URL") != null)
        e = E2e(rule)
    }

    @After
    fun tearDown() { proxy?.close() }

    @Test
    fun coreFlow_accountsCategoriesTransactionsBudgetsReportsImport() = with(e) {
        registerUi()
        assertTrue(exists("auth-logout"))
        createHouseholdUi("Core", "USD")
        assertEquals("online", text("sync-status"))
        // accounts
        assertEquals("USD", text("account-currency"))
        type("account-name", "Cash"); type("account-opening", "100.50"); click("account-add")
        type("account-name", "Bank"); type("account-opening", "-20"); click("account-add")
        waitRow("account-row", "Bank")
        // duplicate -> form-error
        type("account-name", "cash"); click("account-add")
        waitTag("form-error")
        // categories
        nav("categories")
        type("category-name", "Food"); click("category-add")
        type("category-name", "Fun"); click("category-add")
        type("category-name", "Salary"); choose("category-kind", "income"); click("category-add")
        waitRow("category-row", "Salary")
        assertFalse(exists("form-error"))
        // transactions: expense single split
        nav("transactions")
        choose("tx-account", "Cash")
        type("tx-amount", "25")
        type("tx-payee", "Shop")
        type("tx-note", "weekly")
        choose("tx-split-category", "Food", "tx-split-category-option")
        click("tx-save")
        waitRow("tx-row", "Shop")
        // two splits
        type("tx-amount", "30"); type("tx-payee", "Mall")
        choose("tx-split-category", "Food", "tx-split-category-option")
        rule.onAllNodesWithTag("tx-split-amount", true)[0].performScrollTo()
        type("tx-split-amount", "10")
        click("tx-split-add")
        rule.onAllNodesWithTag("tx-split-category", true)[1].performScrollTo().performClick()
        rule.onAllNodesWithTag("tx-split-category-option", true).filter(hasText("Fun")).onFirst().performScrollTo().performClick()
        val amounts = rule.onAllNodesWithTag("tx-split-amount", true)
        amounts[1].performScrollTo(); amounts[1].performClick()
        amounts[1].performTextInput("20")
        click("tx-save")
        waitRow("tx-row", "Mall")
        // income
        click("tx-type-income")
        type("tx-amount", "1000"); type("tx-payee", "Employer")
        choose("tx-split-category", "Salary", "tx-split-category-option")
        click("tx-save")
        waitRow("tx-row", "Employer")
        // transfer
        click("tx-type-transfer")
        choose("tx-account", "Cash"); choose("tx-to-account", "Bank")
        type("tx-amount", "50"); click("tx-save")
        waitSynced()
        assertEquals(4, count("tx-row"))
        nav("accounts")
        // Cash: 100.50 - 25 - 30 + 1000 - 50 = 995.50 ; Bank: -20 + 50 = 30
        assertTrue(texts("account-balance").toString(), texts("account-balance").containsAll(listOf("995.50", "30.00")))
        // edit transaction payee
        nav("transactions")
        rule.onAllNodesWithTag("tx-row", true).filter(hasAnyDescendant(hasText("Shop"))).onFirst().performScrollTo()
        rule.onAllNodesWithTag("tx-edit", true).fetchSemanticsNodes() // ensure exists
        // the "Shop" row is 4th (oldest) of today's — find its edit button by index
        val idx = rule.onAllNodesWithTag("tx-row", true).fetchSemanticsNodes().indexOfFirst { n ->
            n.config.toString().contains("Shop") || n.children.any { c -> c.config.toString().contains("Shop") }
        }
        rule.onAllNodesWithTag("tx-edit", true)[if (idx >= 0) idx else 3].performScrollTo().performClick()
        type("tx-payee", "Shop2")
        click("tx-save")
        waitRow("tx-row", "Shop2")
        // budgets
        nav("budgets")
        assertEquals(YearMonth.now().toString(), text("budget-month"))
        choose("budget-category", "Food")
        type("budget-limit", "40")
        click("budget-rollover")
        click("budget-save")
        waitRow("budget-row", "Food")
        waitText("budget-spent", "35.00")
        assertEquals("5.00", text("budget-remaining"))
        assertEquals("OK", text("budget-status"))
        // next month: carryIn 5.00 from rollover
        type("budget-month", YearMonth.now().plusMonths(1).toString())
        choose("budget-category", "Food"); type("budget-limit", "40"); click("budget-save")
        waitText("budget-remaining", "45.00")
        waitSynced()
        click("budget-rollover"); click("budget-save") // toggled off then save — state persisted
        waitSynced()
        type("budget-month", YearMonth.now().toString())
        waitText("budget-spent", "35.00")
        // reports
        nav("reports")
        click("report-show")
        waitTag("cashflow-row")
        assertEquals("1000.00", text("cashflow-income"))
        assertEquals("55.00", text("cashflow-expense"))
        assertEquals("945.00", text("cashflow-net"))
        // import
        nav("import")
        choose("import-account", "Cash")
        choose("import-income-category", "Salary")
        choose("import-expense-category", "Food")
        type("import-csv", "date,amount,payee,note\n${LocalDate.now()},-5.25,Cafe,x\nbad,1,a,b\n")
        click("import-run")
        waitText("import-result", "imported 1, duplicates 0, errors 1")
        waitSynced()
        nav("transactions")
        waitRow("tx-row", "Cafe")
    }


    @Test
    fun offline_queue_then_sync_and_conflict() = with(e) {
        val target = java.net.URI(url).port
        val p = Proxy(target).also { proxy = it }
        registerUi("http://127.0.0.1:${p.port}")
        createHouseholdUi("Off", "EUR")
        type("account-name", "Wallet"); click("account-add")
        nav("categories"); type("category-name", "Food"); click("category-add")
        nav("transactions"); type("tx-amount", "10"); type("tx-payee", "P1")
        choose("tx-split-category", "Food", "tx-split-category-option"); click("tx-save")
        waitSynced()
        p.down()
        // offline changes
        nav("accounts"); type("account-name", "Offline acc"); type("account-opening", "5"); click("account-add")
        waitRow("account-row", "Offline acc", 3_000)
        nav("transactions"); type("tx-amount", "7"); type("tx-payee", "P2")
        choose("tx-split-category", "Food", "tx-split-category-option"); click("tx-save")
        waitRow("tx-row", "P2", 3_000)
        rule.waitUntil(10_000) { text("sync-status") == "offline" }
        rule.waitUntil(5_000) { text("sync-pending") == "2" }
        // edit P1 offline while another client edits it too -> merged conflict
        val api = apiFor(email)
        val hid = hidOf(api)
        val t1 = list(api, hid, "/transactions").first { it.str("payee") == "P1" }
        api.call("PATCH", "/api/households/$hid/transactions/${t1.str("id")}", jobj("payee" to "Remote", "baseVersion" to t1.long("version")))
        val i = rule.onAllNodesWithTag("tx-row", true).fetchSemanticsNodes().size - 1
        rule.onAllNodesWithTag("tx-edit", true)[i].performScrollTo().performClick()
        type("tx-payee", "Local"); click("tx-save")
        rule.waitUntil(5_000) { text("sync-pending") == "3" }
        // reports are online-only
        nav("reports"); click("report-show"); waitTag("form-error")
        p.upAgain()
        nav("transactions")
        rule.waitUntil(20_000) { text("sync-pending") == "0" && text("sync-status") == "online" }
        waitTag("sync-conflict")
        assertTrue(text("sync-conflict").isNotBlank())
        click("sync-conflict-dismiss")
        rule.waitUntil(3_000) { !exists("sync-conflict") }
        waitRow("tx-row", "Remote")
        val srv = list(api, hid, "/accounts").map { it.str("name") }
        assertTrue(srv.toString(), srv.contains("Offline acc"))
    }

    @Test
    fun live_update_from_second_user_and_viewer() = with(e) {
        registerUi()
        createHouseholdUi("Live", "USD")
        val owner = apiFor(email)
        val hid = hidOf(owner)
        // another member (editor) changes data via REST
        val other = "o${email}"
        val oapi = register(other)
        owner.call("POST", "/api/households/$hid/members", jobj("email" to other, "role" to "editor"))
        oapi.call("POST", "/api/households/$hid/accounts", jobj("name" to "FromOther", "currency" to "USD", "openingBalance" to 1234))
        waitRow("account-row", "FromOther", 5_000)
        waitText("account-balance", "12.34", 2_000)
        // viewer
        // ordering: A then B created the same day, then A edited -> B (newer) must stay first
        val accId = list(oapi, hid, "/accounts").first().str("id")
        val catId = (oapi.call("POST", "/api/households/$hid/categories", jobj("name" to "Misc", "kind" to "expense")) as JsonObject).str("id")
        fun tx(p: String) = oapi.call("POST", "/api/households/$hid/transactions", jobj("type" to "expense", "date" to "2026-01-10", "accountId" to accId,
            "amount" to 100, "payee" to p, "note" to "", "splits" to listOf(mapOf("categoryId" to catId, "amount" to 100)))) as JsonObject
        val ta = tx("PayeeA"); tx("PayeeB")
        oapi.call("PATCH", "/api/households/$hid/transactions/${ta.str("id")}", jobj("note" to "edited", "baseVersion" to ta.long("version")))
        val viewer = other
        val uid = (owner.call("GET", "/api/households/$hid/members") as kotlinx.serialization.json.JsonArray).map { it as JsonObject }.first { it.str("email") == other }.str("userId")
        owner.call("PATCH", "/api/households/$hid/members/$uid", jobj("role" to "viewer"))
        click("nav-households")
        click("auth-logout")
        loginUi(url, viewer)
        rule.waitUntil(10_000) { exists("household-row") }
        rule.onAllNodesWithTag("household-row", true).onFirst().performScrollTo().performClick()
        waitTag("nav-accounts")
        waitRow("account-row", "FromOther")
        nav("transactions")
        waitRow("tx-row", "PayeeB")
        rule.waitUntil(5_000) { rule.onAllNodesWithTag("tx-row", true).fetchSemanticsNodes().size == 2 }
        val first = rule.onAllNodesWithTag("tx-row", true)[0]
        rule.waitUntil(5_000) { runCatching { first.assert(hasAnyDescendant(hasText("PayeeB"))) }.isSuccess }
        nav("accounts")
        assertFalse(exists("account-add") && runCatching { tag("account-add").assertIsEnabled() }.isSuccess)
        nav("transactions")
        assertFalse(exists("tx-save") && runCatching { tag("tx-save").assertIsEnabled() }.isSuccess)
        assertEquals("0", text("sync-pending"))
        nav("billing")
        waitText("billing-plan", "free")
        assertFalse(exists("billing-upgrade-plus"))
    }


    @Test
    fun billing_upgrade_intent_and_paywall() = with(e) {
        registerUi()
        createHouseholdUi("Bill", "USD")
        nav("billing")
        waitText("billing-plan", "free")
        assertEquals("none", text("billing-status"))
        waitContains("billing-usage", "accounts 0/5")
        assertTrue(text("billing-usage"), text("billing-usage").contains("assistant 0/0"))
        click("billing-upgrade-plus")
        val app = rule.activity.application
        var started: Intent? = null
        rule.waitUntil(10_000) { started = shadowOf(app).nextStartedActivity ?: shadowOf(rule.activity).nextStartedActivity; started != null }
        assertEquals(Intent.ACTION_VIEW, started!!.action)
        assertTrue(started!!.dataString!!.startsWith("https://paybill.test/checkout/"))
        // paywall on 6th account
        nav("accounts")
        for (n in 1..6) { type("account-name", "A$n"); click("account-add") }
        rule.waitUntil(20_000) { exists("paywall") }
        assertTrue(text("paywall"), text("paywall").contains("accounts"))
        // live billing update after webhook
        if (mockUrl != null) {
            nav("billing")
            waitText("billing-plan", "free")
            activate(hidOf(apiFor(email)))
            waitText("billing-plan", "plus", 5_000) // live billing notification, no navigation
            waitContains("billing-usage", "accounts 5/∞")
            assertEquals("active", text("billing-status"))
            click("billing-cancel")
            rule.waitUntil(10_000) { rule.onAllNodes(hasText("(cancels)", substring = true), true).fetchSemanticsNodes().isNotEmpty() }
            assertTrue(!exists("form-error"))
        }
    }

    @Test
    fun assistant_stream_and_confirm() = with(e) {
        assumeTrue(mockUrl != null)
        registerUi()
        createHouseholdUi("Ai", "USD")
        nav("assistant")
        click("assistant-new")
        waitTag("assistant-input")
        type("assistant-input", "hi there")
        click("assistant-send")
        waitTag("form-error")
        assertTrue(text("form-error"), text("form-error").contains("PLAN_REQUIRED"))
        waitTag("paywall")
        assertTrue(text("paywall").contains("assistant"))
        val api = apiFor(email); val hid = hidOf(api)
        activate(hid)
        type("account-name".let { "assistant-input" }, "hi again")
        click("assistant-send")
        waitRow("assistant-message", "Mock answer", 15_000)
        waitTag("assistant-tool")
        assertTrue(texts("assistant-tool").contains("list_accounts"))
        assertTrue(rowWith("assistant-message", "hi again"))
        rule.waitUntil(5_000) { !exists("assistant-pending") }
        // propose a transaction
        nav("accounts"); type("account-name", "Card"); click("account-add")
        nav("categories"); type("category-name", "Food"); click("category-add")
        waitSynced()
        val acc = list(api, hid, "/accounts").first().str("id")
        val cat = list(api, hid, "/categories").first().str("id")
        nav("assistant")
        rule.waitUntil(10_000) { exists("assistant-conversation") }
        rule.onAllNodesWithTag("assistant-conversation", true).onFirst().performScrollTo().performClick()
        waitRow("assistant-message", "Mock answer")
        type("assistant-input", "propose $acc $cat")
        click("assistant-send")
        waitTag("assistant-action", 15_000)
        click("assistant-confirm")
        waitRow("assistant-action", "done", 10_000)
        nav("transactions")
        waitRow("tx-row", "MockShop", 10_000)
    }
}
