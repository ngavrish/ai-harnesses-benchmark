package com.devbench.budget

import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.data.Api
import com.devbench.budget.data.jobj
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonObject
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.util.UUID

/** Runs only when FB_SERVER_URL points at a running server (e.g. http://127.0.0.1:18081). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class RealServerSmokeTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private val url: String? = System.getenv("FB_SERVER_URL")

    private fun tag(t: String) = rule.onNodeWithTag(t, useUnmergedTree = true)
    private fun type(t: String, v: String) { tag(t).performScrollTo().performTextClearance(); tag(t).performTextInput(v) }
    private fun click(t: String) = tag(t).performScrollTo().performClick()
    private fun has(t: String, text: String) = rule.onAllNodesWithTag(t, true).filter(hasText(text, substring = true)).fetchSemanticsNodes().isNotEmpty()
    private fun choose(t: String, option: String) {
        click(t)
        rule.onAllNodesWithTag("$t-option", true).filter(hasText(option)).onFirst().performScrollTo().performClick()
    }

    @Test
    fun endToEndWithLiveUpdates() {
        assumeTrue(url != null)
        val email = "u${UUID.randomUUID().toString().take(8)}@test.dev"
        type("server-url", url!!)
        type("auth-email", email)
        type("auth-password", "password123")
        click("auth-register")
        rule.waitUntil(10_000) { rule.onAllNodesWithTag("household-create", true).fetchSemanticsNodes().isNotEmpty() }
        type("household-name", "Smoke")
        type("household-currency", "USD")
        click("household-create")
        rule.waitUntil(10_000) { rule.onAllNodesWithTag("nav-accounts", true).fetchSemanticsNodes().isNotEmpty() }
        type("account-name", "Cash")
        type("account-opening", "100")
        click("account-add")
        click("nav-categories")
        type("category-name", "Food")
        click("category-add")
        click("nav-transactions")
        type("tx-amount", "25")
        choose("tx-split-category", "Food")
        click("tx-save")
        rule.waitUntil(15_000) { has("sync-pending", "0") && rule.onAllNodesWithTag("tx-row", true).fetchSemanticsNodes().isNotEmpty() }
        tag("sync-status").assertTextEquals("online")
        click("nav-accounts")
        tag("account-balance").assertTextEquals("75.00")

        // Another client adds an account via REST; it must appear without sync-now (live websocket).
        val login = Api({ url }, { null }).call("POST", "/api/auth/login", jobj("email" to email, "password" to "password123")) as JsonObject
        val token = login.str("token")
        val api = Api({ url }, { token })
        val me = api.call("GET", "/api/me") as JsonObject
        val hid = (me["households"] as kotlinx.serialization.json.JsonArray).first().let { (it as JsonObject).str("id") }
        api.call("POST", "/api/households/$hid/accounts", jobj("name" to "Remote", "currency" to "USD", "openingBalance" to 500))
        rule.waitUntil(6_000) {
            rule.onAllNodesWithTag("account-row", true).filter(hasAnyDescendant(hasText("Remote"))).fetchSemanticsNodes().isNotEmpty()
        }
        rule.onNode(hasTestTag("account-row") and hasAnyDescendant(hasText("Remote")), useUnmergedTree = true).assertExists()
    }
}
