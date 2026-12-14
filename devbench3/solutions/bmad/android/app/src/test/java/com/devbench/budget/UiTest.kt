package com.devbench.budget

import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(qualifiers = "w411dp-h914dp-xxhdpi")
class UiTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private lateinit var server: FakeServer

    @Before
    fun setUp() {
        server = FakeServer().start()
    }

    @After
    fun tearDown() = server.shutdown()

    private fun node(tag: String): SemanticsNodeInteraction = rule.onNodeWithTagUnmerged(tag)
    private fun count(tag: String) = rule.onAllNodesWithTagUnmerged(tag).fetchSemanticsNodes().size

    private fun waitFor(timeout: Long = 10_000, cond: () -> Boolean) = rule.waitUntil(timeout) { cond() }
    private fun waitTag(tag: String, n: Int = 1, timeout: Long = 10_000) = waitFor(timeout) { count(tag) >= n }

    private fun text(tag: String, index: Int = 0): String {
        val n = rule.onAllNodesWithTagUnmerged(tag).fetchSemanticsNodes()[index]
        return (n.config.getOrElse(SemanticsProperties.Text) { emptyList() }.joinToString("") { it.text }) +
            (n.config.getOrNull(SemanticsProperties.EditableText)?.text ?: "")
    }

    private fun waitText(tag: String, expected: String, timeout: Long = 10_000) =
        waitFor(timeout) { count(tag) > 0 && text(tag) == expected }

    private fun type(tag: String, value: String) {
        node(tag).performScrollTo()
        node(tag).performTextClearance()
        node(tag).performTextInput(value)
    }

    private fun click(tag: String) {
        node(tag).performScrollTo()
        node(tag).performClick()
        rule.waitForIdle()
    }

    private fun select(tag: String, option: String) {
        click(tag)
        rule.onAllNodesWithTagUnmerged("$tag-option").filter(hasText(option)).onFirst().performScrollTo().performClick()
        rule.waitForIdle()
    }

    private fun loginAndCreateHousehold() {
        type("server-url", server.url)
        type("auth-email", "a@b.c")
        type("auth-password", "password1")
        click("auth-register")
        waitTag("auth-logout")
        type("household-name", "Home")
        type("household-currency", "USD")
        click("household-create")
        waitTag("nav-accounts")
        waitText("sync-status", "online")
    }

    private fun addAccount(name: String, opening: String) {
        type("account-name", name)
        type("account-opening", opening)
        click("account-add")
    }

    @Test
    fun accountsOnlineOfflineAndRestart() {
        loginAndCreateHousehold()
        assertTrue(count("form-error") == 0)
        addAccount("Cash", "12.5")
        waitTag("account-row")
        assertEquals("12.50", text("account-balance"))
        waitFor { server.map("account").size == 1 }
        waitText("sync-pending", "0")

        server.down = true
        addAccount("Card", "-3")
        waitTag("account-row", 2)
        assertEquals("-3.00", text("account-balance", 1))
        waitText("sync-status", "offline")
        assertEquals("1", text("sync-pending"))
        assertEquals(0, count("form-error"))

        // invalid amount → form-error, nothing queued
        addAccount("Bad", "1.234")
        waitTag("form-error")
        assertEquals("1", text("sync-pending"))

        // restart: queue and data survive
        rule.activityRule.scenario.recreate()
        waitTag("account-row", 2)
        assertEquals("1", text("sync-pending"))

        // server back → queue drains without sync-now
        server.down = false
        waitText("sync-pending", "0", timeout = 12_000)
        waitText("sync-status", "online")
        assertEquals(2, server.map("account").size)

        // change by another member shows up after a sync
        server.put("account", JSONObject().put("id", "x1").put("name", "Remote").put("currency", "USD").put("openingBalance", 0))
        click("sync-now")
        waitTag("account-row", 3)
    }

    @Test
    fun transactionsBudgetsWithDropdowns() {
        loginAndCreateHousehold()
        addAccount("Cash", "100")
        waitTag("account-row")
        click("nav-categories")
        type("category-name", "Salary")
        select("category-kind", "income")
        click("category-add")
        type("category-name", "Food")
        select("category-kind", "expense")
        click("category-add")
        waitTag("category-row", 2)

        click("nav-transactions")
        select("tx-account", "Cash")
        type("tx-amount", "10")
        type("tx-payee", "Shop")
        select("tx-split-category", "Food")
        click("tx-save")
        waitTag("tx-row")
        assertEquals(0, count("form-error"))
        waitFor { server.map("transaction").size == 1 }
        val tx = server.map("transaction").values.first()
        assertEquals(1000, tx.getInt("amount"))
        assertEquals("expense", tx.getString("type"))

        // edit via tx-edit → the update reaches the server
        click("tx-edit")
        type("tx-note", "lunch")
        click("tx-save")
        waitFor { server.map("transaction").values.first().optString("note") == "lunch" }

        click("nav-accounts")
        waitText("account-balance", "90.00")

        click("nav-budgets")
        select("budget-category", "Food")
        type("budget-limit", "8")
        click("budget-rollover")
        click("budget-save")
        waitTag("budget-row")
        assertEquals("10.00", text("budget-spent"))
        assertEquals("-2.00", text("budget-remaining"))
        assertEquals("OVER", text("budget-status"))
    }

    @Test
    fun paywallConflictBillingAndFamilyOfficeError() {
        server.accountLimit = 1
        loginAndCreateHousehold()
        addAccount("One", "1")
        waitText("sync-pending", "0")
        waitFor { server.map("account").size == 1 }
        addAccount("Two", "2")
        waitTag("paywall")
        assertTrue(text("paywall").contains("accounts"))
        waitTag("sync-conflict")
        waitFor { count("account-row") == 1 }
        click("sync-conflict-dismiss")
        assertEquals(0, count("sync-conflict"))

        click("nav-billing")
        waitTag("billing-plan")
        assertEquals("free", text("billing-plan"))
        assertTrue(text("billing-usage").contains("accounts 1/1"))
        click("billing-upgrade-plus")
        waitFor { shadowOf(rule.activity).peekNextStartedActivity() != null }
        val intent = shadowOf(rule.activity).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals("https://pay.example/checkout/1", intent.dataString)

        click("nav-entities")
        type("entity-name", "Holding")
        click("entity-add")
        waitTag("form-error")
        assertTrue(text("form-error").contains("FORBIDDEN"))

        click("nav-reports")
        server.down = true
        type("report-from", "2026-01")
        type("report-to", "2026-02")
        click("report-show")
        waitFor { count("form-error") > 0 && text("form-error").contains("NETWORK") }
    }

    @Test
    fun serverUrlIsRemembered() {
        loginAndCreateHousehold()
        click("nav-households")
        waitTag("household-row")
        click("auth-logout")
        waitTag("server-url")
        val n = rule.onAllNodesWithTagUnmerged("server-url").fetchSemanticsNodes()[0]
        assertEquals(server.url, n.config[SemanticsProperties.EditableText].text)
    }

    @Test
    fun liveChangesAppearWithoutSyncNow() {
        loginAndCreateHousehold()
        waitFor { server.sockets.isNotEmpty() }
        waitText("sync-pending", "0")
        server.put("account", JSONObject().put("id", "x1").put("name", "FromPartner").put("currency", "USD").put("openingBalance", 700))
        server.notifyChanges()
        waitTag("account-row", 1, timeout = 5_000)
        assertEquals("7.00", text("account-balance"))
    }

    @Test
    fun viewerCannotModify() {
        server.role = "viewer"
        loginAndCreateHousehold()
        assertEquals(0, count("account-add"))
        assertEquals(0, count("account-name"))
        click("nav-transactions")
        assertEquals(0, count("tx-save"))
        assertEquals("0", text("sync-pending"))
    }

    @Test
    fun assistantFreeThenPaid() {
        loginAndCreateHousehold()
        click("nav-assistant")
        type("assistant-input", "hello")
        click("assistant-send")
        waitTag("form-error")
        assertTrue(text("form-error").contains("PLAN_REQUIRED"))
        waitTag("paywall")
        assertTrue(text("paywall").contains("assistant"))

        server.assistantPaid = true
        click("assistant-send")
        waitTag("assistant-action")
        waitTag("assistant-message", 2)
        assertEquals(0, count("assistant-pending"))
        assertEquals(0, count("form-error"))
        assertEquals("create_transaction", text("assistant-tool"))
        click("assistant-confirm")
        waitFor { count("assistant-action") > 0 && text("assistant-action") == "done" }
    }
}
