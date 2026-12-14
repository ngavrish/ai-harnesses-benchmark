package com.devbench.budget

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
@OptIn(ExperimentalTestApi::class)
class AppTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()
    private val backend = FakeBackend()

    @After
    fun tearDown() = backend.stop()

    private fun tag(t: String) = rule.onNodeWithTag(t, useUnmergedTree = true)
    private fun click(t: String) = tag(t).performScrollTo().performClick()
    private fun input(t: String, v: String) {
        tag(t).performScrollTo().performTextClearance()
        tag(t).performTextInput(v)
    }
    private fun waitTag(t: String, count: Int = 1) = rule.waitUntil(10_000) { rule.onAllNodesWithTag(t, useUnmergedTree = true).fetchSemanticsNodes().size >= count }

    @Test
    fun loginCreateHouseholdAndWorkOffline() {
        input("server-url", backend.url)
        input("auth-email", "a@b.c")
        input("auth-password", "password1")
        click("auth-register")
        waitTag("household-name")
        input("household-name", "Home")
        click("household-create")
        waitTag("nav-accounts")
        input("account-name", "Cash")
        input("account-opening", "12.50")
        click("account-add")
        waitTag("account-row")
        rule.waitUntil(10_000) { runCatching { tag("sync-pending").assertTextEquals("0") }.isSuccess }
        tag("account-balance").assertTextEquals("12.50")

        backend.online = false
        input("account-name", "Card")
        click("account-add")
        waitTag("account-row", 2)
        rule.waitUntil(10_000) { runCatching { tag("sync-status").assertTextEquals("offline") }.isSuccess }
        tag("sync-pending").assertTextEquals("1")
        backend.online = true
        click("sync-now")
        rule.waitUntil(10_000) { runCatching { tag("sync-pending").assertTextEquals("0") }.isSuccess }

        click("nav-categories")
        input("category-name", "Food")
        click("category-add")
        waitTag("category-row")
        click("nav-transactions")
        click("tx-account")
        rule.onAllNodesWithTag("tx-account-option", useUnmergedTree = true).onFirst().performClick()
        input("tx-amount", "5")
        input("tx-payee", "Shop")
        click("tx-save")
        waitTag("tx-row")
        click("nav-budgets")
        input("budget-limit", "10")
        click("budget-rollover")
        click("budget-save")
        waitTag("budget-row")
        tag("budget-status").assertTextEquals("OK")
        click("nav-reports")
        click("report-show")
        waitTag("cashflow-row")
        tag("cashflow-net").assertTextEquals("7.50")
    }
}
