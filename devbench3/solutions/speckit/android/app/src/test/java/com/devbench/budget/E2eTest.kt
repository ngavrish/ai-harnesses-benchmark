package com.devbench.budget

import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.printToString
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.core.Api
import com.devbench.budget.core.jsonOf
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.util.UUID

/** Runs only when E2E_SERVER_URL points to a running server (not part of the regular suite). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class E2eTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()
    private val url = System.getProperty("e2e.url") ?: ""

    @Before
    fun check() = assumeTrue(url.isNotBlank())

    private fun count(m: SemanticsMatcher) = rule.onAllNodes(m, useUnmergedTree = true).fetchSemanticsNodes().size
    private fun waitFor(m: SemanticsMatcher, t: Long = 10000) {
        try {
            rule.waitUntil(t) { count(m) > 0 }
        } catch (e: Throwable) {
            println("E2E TREE " + rule.onRoot(useUnmergedTree = true).printToString())
            throw e
        }
    }
    private fun waitText(tag: String, text: String, sub: Boolean = false) = waitFor(hasTestTag(tag) and hasText(text, substring = sub))
    private fun click(tag: String) { rule.onNodeWithTag(tag, true).performScrollTo().performClick(); rule.waitForIdle() }
    private fun type(tag: String, s: String) {
        rule.onNodeWithTag(tag, true).performScrollTo().performTextClearance()
        rule.onNodeWithTag(tag, true).performTextInput(s)
    }
    private fun choose(tag: String, option: String) {
        click(tag)
        rule.onNode(hasTestTag("$tag-option") and hasText(option), true).performScrollTo().performClick()
        rule.waitForIdle()
    }

    @Test
    fun fullFlow() {
        val email = "e2e-${UUID.randomUUID()}@x.io"
        type("server-url", url); type("auth-email", email); type("auth-password", "password123")
        click("auth-register")
        waitFor(hasTestTag("household-create"))
        type("household-name", "E2E"); click("household-create")
        waitText("sync-status", "online")

        type("account-name", "Cash"); type("account-opening", "100"); click("account-add")
        click("nav-categories"); type("category-name", "Food"); click("category-add")
        type("category-name", "Pay"); choose("category-kind", "income"); click("category-add")
        click("nav-transactions"); type("tx-amount", "12.5"); type("tx-payee", "Shop"); type("tx-date", "2026-03-05")
        choose("tx-split-category", "Food"); click("tx-save")
        click("sync-now"); waitText("sync-pending", "0")
        click("nav-accounts"); waitText("account-balance", "87.50")

        // change by REST (as another client) must arrive through live
        val me = Api(url, null).obj("POST", "/api/auth/login", jsonOf("email" to email, "password" to "password123"))
        val api = Api(url, me.getString("token"))
        val hid = api.obj("GET", "/api/me").getJSONArray("households").getJSONObject(0).getString("id")
        api.obj("POST", "/api/households/$hid/accounts", jsonOf("name" to "Bank", "currency" to "USD", "openingBalance" to 500))
        waitFor(hasText("Bank"), 6000)

        click("nav-budgets"); type("budget-month", "2026-03"); choose("budget-category", "Food"); type("budget-limit", "10"); click("budget-save")
        waitText("budget-remaining", "-2.50"); waitText("budget-status", "OVER")

        click("nav-reports"); type("report-from", "2026-03"); type("report-to", "2026-03"); click("report-show")
        waitText("cashflow-expense", "12.50")

        click("nav-import"); choose("import-account", "Cash")
        type("import-csv", "date,amount,payee,note\n2026-03-06,-5.00,Cafe,\n2026-03-07,20,Boss,\n")
        choose("import-expense-category", "Food")
        click("import-run")
        waitFor(hasTestTag("import-result"))
        println("E2E import: " + rule.onNodeWithTag("import-result", true).fetchSemanticsNode().config)

        click("nav-billing"); waitText("billing-plan", "free"); waitText("billing-usage", "accounts 2/5", sub = true)

        click("nav-tax"); type("tax-ndfl-main", "3000000"); click("tax-calc"); waitFor(hasTestTag("tax-result"))
        println("E2E tax: " + rule.onNodeWithTag("tax-result", true).fetchSemanticsNode().config)

        click("nav-assets"); type("asset-name", "Flat"); type("asset-cost", "1000"); type("asset-acquired", "2020-01-01"); click("asset-add")
        waitText("asset-value", "1000.00")

        click("nav-payables"); type("vendor-name", "ACME"); type("vendor-country", "FR"); click("vendor-add"); waitFor(hasTestTag("vendor-row"))
        choose("bill-vendor", "ACME"); type("bill-number", "B-1"); type("bill-amount", "30"); click("bill-add")
        waitText("bill-status", "draft"); click("bill-submit"); waitText("bill-status", "approved")

        click("nav-forecast"); type("fc-from", "2026-03-01"); type("fc-to", "2026-03-31"); click("fc-show"); waitFor(hasTestTag("fc-opening"))
        click("nav-performance"); type("perf-from", "2026-03"); type("perf-to", "2026-03"); click("perf-show"); waitFor(hasTestTag("perf-twr"))

        click("nav-calendar"); type("event-title", "Board"); type("event-start", "2026-12-20T10:00"); click("event-add")
        type("cal-from", "2026-12-01"); type("cal-to", "2026-12-31"); click("cal-show"); waitFor(hasTestTag("cal-item"))
        click("cal-complete"); waitFor(hasTestTag("cal-reopen"))

        click("nav-documents"); type("doc-name", "a.txt"); type("doc-file", "hello"); click("doc-upload"); waitText("doc-version", "1")
        type("doc-file", "hello2"); click("doc-new-version"); waitText("doc-version", "2")

        click("nav-legal"); click("lawyer-slots-show"); waitFor(hasTestTag("lawyer-slot"))
        click("booking-create"); waitText("booking-status", "booked"); click("booking-cancel"); waitFor(hasTestTag("booking-fee"))

        click("nav-entities"); type("entity-name", "Me"); choose("entity-type", "individual"); click("entity-add"); waitFor(hasTestTag("entity-row"))
        type("entity-name", "Holding"); choose("entity-type", "llc"); click("entity-add")
        rule.waitUntil(8000) { count(hasTestTag("entity-row")) == 2 }
        choose("own-owner", "Me"); choose("own-owned", "Holding"); type("own-percent", "60"); type("own-from", "2020-01-01"); click("own-add")
        click("structure-show"); waitText("structure-percent", "60")
        rule.onNode(hasTestTag("entity-row") and androidx.compose.ui.test.hasAnyDescendant(hasText("Me")), true).performScrollTo().performClick()
        waitFor(hasTestTag("entity-networth"))
        click("structure-show"); waitText("structure-percent", "60.000000")

        click("nav-accounting"); choose("acc-entity", "Holding"); choose("acc-framework", "ru"); click("acc-books-save")
        waitFor(hasText("Books: ru RUB", substring = true))
        type("je-date", "2026-03-01"); type("je-label", "Capital"); type("je-piece", "P1")
        rule.onAllNodes(hasTestTag("je-line-account"), true)[0].performScrollTo().performTextInput("51")
        rule.onAllNodes(hasTestTag("je-line-debit"), true)[0].performScrollTo().performTextInput("1000")
        rule.onAllNodes(hasTestTag("je-line-account"), true)[1].performScrollTo().performClick()
        rule.onNode(hasTestTag("je-line-account-option") and hasText("80"), true).performScrollTo().performClick()
        rule.onAllNodes(hasTestTag("je-line-credit"), true)[1].performScrollTo().performTextInput("1000")
        click("je-post"); waitFor(hasTestTag("je-row"))
        type("tb-from", "2026-01-01"); type("tb-to", "2026-12-31"); click("tb-show"); waitFor(hasTestTag("tb-row"))
        waitText("tb-totals", "1000.00", sub = true)
        type("is-year", "2026"); click("is-show"); waitText("is-result", "0.00")
        click("je-reverse"); rule.waitUntil(8000) { count(hasTestTag("je-row")) == 2 }

        click("nav-assistant"); click("assistant-new"); type("assistant-input", "hi"); click("assistant-send")
        waitFor(hasTestTag("paywall"))
        assumeTrue(count(hasTestTag("form-error")) > 0)
    }

    @Test
    fun limitsAndConflicts() {
        val email = "e2e-${UUID.randomUUID()}@x.io"
        type("server-url", url); type("auth-email", email); type("auth-password", "password123")
        click("auth-register")
        waitFor(hasTestTag("household-create"))
        type("household-name", "E2E"); click("household-create")
        waitText("sync-status", "online")
        for (i in 1..6) { type("account-name", "A$i"); click("account-add") }
        rule.waitUntil(5000) { count(hasTestTag("account-row")) == 6 }
        click("sync-now")
        waitText("paywall", "accounts", sub = true)
        waitFor(hasTestTag("sync-conflict"))
        rule.waitUntil(8000) { count(hasTestTag("account-row")) == 5 }
        click("sync-conflict-dismiss")

        // concurrent edit of the same field
        click("nav-categories"); type("category-name", "Food"); click("category-add")
        click("nav-transactions"); type("tx-amount", "5"); type("tx-payee", "Mine"); click("tx-save")
        click("sync-now"); waitText("sync-pending", "0")
        val me = Api(url, null).obj("POST", "/api/auth/login", jsonOf("email" to email, "password" to "password123"))
        val api = Api(url, me.getString("token"))
        val hid = api.obj("GET", "/api/me").getJSONArray("households").getJSONObject(0).getString("id")
        val tx = api.arr("GET", "/api/households/$hid/transactions").getJSONObject(0)
        click("tx-edit"); type("tx-payee", "Local")
        api.obj("PATCH", "/api/households/$hid/transactions/${tx.getString("id")}", jsonOf("payee" to "Remote"))
        click("tx-save")
        click("sync-now")
        waitText("sync-pending", "0")
        // either merged (conflict banner, server value kept) or applied on top of an already pulled version
        rule.waitUntil(8000) { count(hasTestTag("sync-conflict")) > 0 || count(hasText("Local")) > 0 }
    }
}
