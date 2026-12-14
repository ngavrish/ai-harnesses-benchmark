package com.devbench.budget

import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class PersistenceTest {
    @get:Rule
    val rule = createEmptyComposeRule()

    private fun waitText(tag: String, text: String) = rule.waitUntil(8000) {
        rule.onAllNodes(hasTestTag(tag) and hasText(text), true).fetchSemanticsNodes().isNotEmpty()
    }
    private fun click(tag: String) { rule.onNodeWithTag(tag, true).performScrollTo().performClick(); rule.waitForIdle() }
    private fun type(tag: String, s: String) {
        rule.onNodeWithTag(tag, true).performScrollTo().performTextClearance()
        rule.onNodeWithTag(tag, true).performTextInput(s)
    }

    @Test
    fun sessionHouseholdAndQueueSurviveRestart() {
        val server = FakeServer()
        server.start()
        var sc = ActivityScenario.launch(MainActivity::class.java)
        type("server-url", server.url); type("auth-email", "a@b.cd"); type("auth-password", "password1")
        click("auth-register")
        rule.waitUntil(8000) { rule.onAllNodes(hasTestTag("household-create"), true).fetchSemanticsNodes().isNotEmpty() }
        type("household-name", "Home"); click("household-create")
        waitText("sync-status", "online")
        server.stop()
        type("account-name", "Cash"); type("account-opening", "-5"); click("account-add")
        waitText("account-balance", "-5.00")
        waitText("sync-pending", "1")
        sc.close()

        sc = ActivityScenario.launch(MainActivity::class.java)
        waitText("account-balance", "-5.00")
        waitText("sync-pending", "1")
        assertEquals(1, rule.onAllNodes(hasTestTag("nav-accounts"), true).fetchSemanticsNodes().size)
        sc.close()
    }
}
