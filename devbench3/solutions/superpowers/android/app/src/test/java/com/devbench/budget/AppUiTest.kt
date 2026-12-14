package com.devbench.budget

import android.content.Intent
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.onFirst
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class AppUiTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private var server: FakeHttpServer? = null

    @After
    fun tearDown() {
        server?.stop()
    }

    private fun tag(t: String): SemanticsNodeInteraction = rule.onNodeWithTag(t, useUnmergedTree = true)

    private fun waitTag(t: String, timeout: Long = 10_000) {
        rule.waitUntil(timeout) { rule.onAllNodesWithTag(t, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }
    }

    private fun waitText(t: String, text: String, timeout: Long = 15_000) {
        rule.waitUntil(timeout) {
            rule.onAllNodesWithTag(t, useUnmergedTree = true).fetchSemanticsNodes().any { n ->
                n.config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.Text) { null }?.any { it.text == text } == true
            }
        }
    }

    private fun type(t: String, v: String) {
        tag(t).performScrollTo().performTextClearance()
        tag(t).performTextInput(v)
    }

    private fun click(t: String) = tag(t).performScrollTo().performClick()

    private fun choose(t: String, option: String) {
        click(t)
        rule.onAllNodesWithTag("$t-option", useUnmergedTree = true).filter(hasText(option)).onFirst().performScrollTo().performClick()
    }

    private fun loginAndCreateHousehold(url: String) {
        type("server-url", url)
        type("auth-email", "a@b.c")
        type("auth-password", "password123")
        click("auth-register")
        waitTag("household-create")
        type("household-name", "Home")
        type("household-currency", "USD")
        click("household-create")
        waitTag("nav-accounts")
    }

    private fun addAccount(name: String, opening: String) {
        type("account-name", name)
        type("account-opening", opening)
        click("account-add")
    }

    @Test
    fun loginScreenShowsFields() {
        listOf("server-url", "auth-email", "auth-password", "auth-login", "auth-register").forEach { tag(it).assertExists() }
    }

    @Test
    fun onlineAccountSyncsAndShowsBalance() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        addAccount("Cash", "1000")
        rule.onNode(hasTestTag("account-row") and hasAnyDescendant(hasText("Cash")), useUnmergedTree = true).assertExists()
        tag("account-balance").assertTextEquals("1000.00")
        waitText("sync-pending", "0")
        tag("sync-status").assertTextEquals("online")
        val fs = s.sync.values.single()
        rule.waitUntil(5000) { fs.entities.keys.any { it.startsWith("account:") } }
    }

    @Test
    fun offlineCreationQueuesAndAutoSyncsLater() {
        val s = FakeHttpServer().also { server = it }
        val port = s.port
        loginAndCreateHousehold(s.url)
        waitText("sync-pending", "0")
        s.stop()
        addAccount("Wallet", "12.5")
        rule.onNode(hasTestTag("account-row") and hasAnyDescendant(hasText("Wallet")), useUnmergedTree = true).assertExists()
        tag("account-balance").assertTextEquals("12.50")
        waitText("sync-status", "offline")
        waitText("sync-pending", "1")
        // server comes back on the same port with the same data
        val s2 = FakeHttpServer(port).also { server = it }
        s2.households.putAll(s.households)
        s2.sync.putAll(s.sync)
        waitText("sync-pending", "0", 20_000)
        waitText("sync-status", "online")
        assertTrue(s2.sync.values.single().entities.keys.any { it.startsWith("account:") })
    }

    @Test
    fun planLimitRejectionShowsPaywallAndConflict() {
        val s = FakeHttpServer().also { server = it }
        s.accountLimit = 0
        loginAndCreateHousehold(s.url)
        addAccount("Cash", "1")
        waitTag("paywall")
        assertTrue(rule.onAllNodesWithTag("paywall", true).fetchSemanticsNodes().isNotEmpty())
        waitTag("sync-conflict")
        rule.onNode(hasTestTag("paywall") and hasText("accounts", substring = true), useUnmergedTree = true).assertExists()
        rule.waitUntil(5000) { rule.onAllNodesWithTag("account-row", true).fetchSemanticsNodes().isEmpty() }
        click("sync-conflict-dismiss")
        rule.waitUntil(5000) { rule.onAllNodesWithTag("sync-conflict", true).fetchSemanticsNodes().isEmpty() }
    }

    @Test
    fun expenseTransactionUpdatesBalanceAndBudget() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        addAccount("Cash", "100")
        click("nav-categories")
        type("category-name", "Food")
        click("category-add")
        waitTag("category-row")
        click("nav-transactions")
        choose("tx-account", "Cash")
        type("tx-date", "2026-03-05")
        type("tx-amount", "15.5")
        type("tx-payee", "Shop")
        choose("tx-split-category", "Food")
        click("tx-save")
        waitTag("tx-row")
        rule.onNode(hasTestTag("tx-row") and hasAnyDescendant(hasText("15.50")), useUnmergedTree = true).assertExists()
        click("nav-accounts")
        tag("account-balance").assertTextEquals("84.50")
        click("nav-budgets")
        type("budget-month", "2026-03")
        choose("budget-category", "Food")
        type("budget-limit", "10")
        click("budget-rollover")
        click("budget-save")
        waitTag("budget-row")
        tag("budget-spent").assertTextEquals("15.50")
        tag("budget-remaining").assertTextEquals("-5.50")
        tag("budget-status").assertTextEquals("OVER")
        waitText("sync-pending", "0")
        val keys = s.sync.values.single().entities.keys
        assertTrue(keys.any { it.startsWith("budget:2026-03:") })
    }

    @Test
    fun editTransactionAndDelete() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        addAccount("Cash", "0")
        click("nav-categories")
        choose("category-kind", "income")
        type("category-name", "Salary")
        click("category-add")
        click("nav-transactions")
        click("tx-type-income")
        type("tx-amount", "100")
        choose("tx-split-category", "Salary")
        click("tx-save")
        waitTag("tx-row")
        click("tx-edit")
        type("tx-amount", "120")
        type("tx-payee", "Boss")
        click("tx-save")
        rule.onNode(hasTestTag("tx-row") and hasAnyDescendant(hasText("120.00")), useUnmergedTree = true).assertExists()
        click("nav-accounts")
        tag("account-balance").assertTextEquals("120.00")
        click("nav-transactions")
        click("tx-delete")
        rule.waitUntil(5000) { rule.onAllNodesWithTag("tx-row", true).fetchSemanticsNodes().isEmpty() }
    }

    @Test
    fun billingUpgradeOpensPaymentPage() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        click("nav-billing")
        waitText("billing-plan", "free")
        rule.onNode(hasTestTag("billing-usage") and hasText("accounts 0/5", substring = true), useUnmergedTree = true).assertExists()
        click("billing-upgrade-plus")
        var started: Intent? = null
        rule.waitUntil(5000) {
            started = shadowOf(rule.activity.application).nextStartedActivity
            started != null
        }
        assertEquals(Intent.ACTION_VIEW, started!!.action)
        assertEquals(s.checkoutUrl, started!!.dataString)
    }

    @Test
    fun reportsAndAssistantErrors() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        click("nav-reports")
        type("report-from", "2026-01")
        type("report-to", "2026-01")
        click("report-show")
        waitTag("cashflow-row")
        tag("cashflow-net").assertTextEquals("7.50")
        click("nav-assistant")
        click("assistant-new")
        waitTag("paywall")
        rule.onNode(hasTestTag("form-error") and hasText("PLAN_REQUIRED", substring = true), useUnmergedTree = true).assertExists()
    }

    @Test
    fun sessionSurvivesRestart() {
        val s = FakeHttpServer().also { server = it }
        loginAndCreateHousehold(s.url)
        addAccount("Cash", "5")
        waitText("sync-pending", "0")
        rule.activityRule.scenario.recreate()
        waitTag("account-row")
        tag("account-balance").assertTextEquals("5.00")
    }

    @Suppress("unused")
    private fun SemanticsMatcher.dummy() = this
}
