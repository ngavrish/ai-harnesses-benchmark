package com.devbench.budget

import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.core.jsonOf
import com.devbench.budget.core.objects
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class UiFlowTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()
    private val server = FakeServer()

    @Before
    fun setUp() = server.start()

    @After
    fun tearDown() = server.stop()

    private fun node(tag: String): SemanticsNodeInteraction = rule.onNodeWithTag(tag, useUnmergedTree = true)
    private fun count(m: SemanticsMatcher) = rule.onAllNodes(m, useUnmergedTree = true).fetchSemanticsNodes().size
    private fun waitFor(m: SemanticsMatcher, timeout: Long = 8000) = rule.waitUntil(timeout) { count(m) > 0 }
    private fun waitTag(tag: String, timeout: Long = 8000) = waitFor(hasTestTag(tag), timeout)
    private fun waitText(tag: String, text: String, substring: Boolean = false, timeout: Long = 8000) =
        waitFor(hasTestTag(tag) and hasText(text, substring = substring), timeout)

    private fun click(tag: String) { node(tag).performScrollTo().performClick(); rule.waitForIdle() }
    private fun type(tag: String, text: String) {
        node(tag).performScrollTo().performTextClearance()
        node(tag).performTextInput(text)
    }
    private fun choose(tag: String, option: String) {
        click(tag)
        rule.onNode(hasTestTag("$tag-option") and hasText(option), useUnmergedTree = true).performScrollTo().performClick()
        rule.waitForIdle()
    }

    private fun loginAndOpen() {
        type("server-url", server.url)
        type("auth-email", "a@b.cd")
        type("auth-password", "password1")
        click("auth-register")
        waitTag("household-create")
        type("household-name", "Home")
        click("household-create")
        waitTag("nav-accounts")
        waitText("sync-status", "online")
    }

    @Test
    fun offlineFirstAccountSyncAndLive() {
        loginAndOpen()
        type("account-name", "Cash")
        type("account-opening", "100.5")
        click("account-add")
        waitText("account-balance", "100.50")
        waitText("sync-pending", "1")
        click("sync-now")
        waitText("sync-pending", "0")
        val created = server.syncBodies.flatMap { it.getJSONArray("ops").objects() }.single()
        assertEquals("account", created.getString("entity"))
        assertEquals(10050L, created.getJSONObject("data").getLong("openingBalance"))

        // a change by another member arrives through the live channel
        server.record("category", "c-other", jsonOf("id" to "c-other", "name" to "Travel", "kind" to "expense", "version" to 1))
        server.notifyChanges()
        click("nav-categories")
        waitFor(hasTestTag("category-row"), 6000)
        assertEquals(1, count(hasText("Travel")))
    }

    @Test
    fun rejectedSyncShowsPaywallAndConflict() {
        server.accountLimit = 0
        loginAndOpen()
        type("account-name", "Cash")
        click("account-add")
        waitTag("account-row")
        click("sync-now")
        waitTag("paywall")
        waitText("paywall", "accounts", substring = true)
        waitTag("sync-conflict")
        rule.waitUntil(5000) { count(hasTestTag("account-row")) == 0 }
        click("sync-conflict-dismiss")
        assertEquals(0, count(hasTestTag("sync-conflict")))
        click("nav-billing")
        waitText("billing-usage", "accounts 0/0", substring = true)
        waitText("billing-usage", "assistant 0/∞", substring = true)
        waitText("billing-plan", "free")
        waitText("billing-status", "none")
    }

    @Test
    fun transactionWithSplitsAndBudget() {
        loginAndOpen()
        type("account-name", "Cash")
        type("account-opening", "1000")
        click("account-add")
        click("nav-categories")
        type("category-name", "Food")
        click("category-add")
        type("category-name", "Fun")
        click("category-add")
        type("category-name", "Salary")
        choose("category-kind", "income")
        click("category-add")
        assertEquals(3, count(hasTestTag("category-row")))

        click("nav-transactions")
        choose("tx-account", "Cash")
        type("tx-date", "2026-03-05")
        type("tx-amount", "15")
        type("tx-payee", "Shop")
        choose("tx-split-category", "Food")
        type("tx-split-amount", "10")
        click("tx-split-add")
        rule.onAllNodesWithTag("tx-split-category", true)[1].performScrollTo().performClick()
        rule.onNode(hasTestTag("tx-split-category-option") and hasText("Fun"), true).performScrollTo().performClick()
        rule.onAllNodesWithTag("tx-split-amount", true)[1].performScrollTo().performTextInput("5")
        click("tx-save")
        waitTag("tx-row")
        assertEquals(0, count(hasTestTag("form-error")))

        // invalid amount -> form-error, cleared by next success
        type("tx-amount", "1.234")
        click("tx-save")
        waitTag("form-error")
        type("tx-amount", "20")
        click("tx-type-income")
        click("tx-save")
        rule.waitUntil(5000) { count(hasTestTag("tx-row")) == 2 }
        assertEquals(0, count(hasTestTag("form-error")))

        click("nav-accounts")
        waitText("account-balance", "1005.00")

        click("nav-budgets")
        type("budget-month", "2026-03")
        choose("budget-category", "Food")
        type("budget-limit", "8")
        click("budget-rollover")
        click("budget-save")
        waitTag("budget-row")
        waitText("budget-spent", "10.00")
        waitText("budget-remaining", "-2.00")
        waitText("budget-status", "OVER")

        click("sync-now")
        waitText("sync-pending", "0")
        val budgetOp = server.syncBodies.flatMap { it.getJSONArray("ops").objects() }.first { it.getString("entity") == "budget" }
        assertTrue(budgetOp.getString("id").startsWith("2026-03:"))
        assertEquals(800L, budgetOp.getJSONObject("data").getLong("limit"))
        assertTrue(budgetOp.getJSONObject("data").getBoolean("rollover"))
    }

    @Test
    fun assistantStreamsAndConfirmsAction() {
        loginAndOpen()
        click("nav-assistant")
        click("assistant-new")
        type("assistant-input", "How many accounts?")
        click("assistant-send")
        waitText("assistant-tool", "list_accounts")
        waitTag("assistant-action")
        rule.waitUntil(5000) { count(hasTestTag("assistant-pending")) == 0 }
        rule.waitUntil(5000) { count(hasTestTag("assistant-message")) == 2 }
        click("assistant-confirm")
        waitFor(hasText("done"))
    }

    @Test
    fun offlineOnlineOnlyScreensShowFormError() {
        loginAndOpen()
        click("nav-tax")
        type("tax-ndfl-main", "1000000")
        click("tax-calc")
        waitText("tax-result", "130000.00")
        waitText("tax-basis", "НК РФ ст. 52 п. 6", substring = true)
        server.stop()
        click("nav-reports")
        click("report-show")
        waitTag("form-error")
        waitText("sync-status", "offline")
        click("nav-accounts")
        type("account-name", "Offline")
        click("account-add")
        waitText("sync-pending", "1")
        click("sync-now")
        waitText("sync-status", "offline")
        waitText("sync-pending", "1")
    }

    @Test
    fun viewerSeesNoEditForms() {
        server.role = "viewer"
        server.record("account", "a-1", jsonOf("id" to "a-1", "name" to "Shared", "currency" to "USD", "openingBalance" to 2500, "version" to 1))
        loginAndOpen()
        waitText("account-balance", "25.00")
        assertEquals(0, count(hasTestTag("account-add")))
        assertEquals(0, count(hasTestTag("account-delete")))
        click("nav-transactions")
        assertEquals(0, count(hasTestTag("tx-save")))
        click("nav-budgets")
        assertEquals(0, count(hasTestTag("budget-save")))
        assertEquals("0", node("sync-pending").fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsProperties.Text].first().text)
    }

    @Test
    fun resyncRequiredReloadsFromZero() {
        server.record("category", "c0", jsonOf("id" to "c0", "name" to "Rent", "kind" to "expense", "version" to 1))
        loginAndOpen()
        click("nav-categories")
        waitFor(hasTestTag("category-row"))
        rule.waitUntil(5000) { server.requests.any { it.contains("changes?since=0") } }
        server.record("category", "c1", jsonOf("id" to "c1", "name" to "Food", "kind" to "expense", "version" to 1))
        server.resyncNext = true
        click("sync-now")
        rule.waitUntil(8000) { count(hasTestTag("category-row")) == 2 }
        assertTrue(server.requests.count { it.contains("changes?since=0") } >= 2)
    }
}
