package com.devbench.budget.acceptance

import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class ChangeAcceptanceTest : UiBase() {
    @get:Rule override val rule = createAndroidComposeRule<MainActivity>()
    private fun loggedIn(): Seed { val s = Seed.create(); login(s.email); openHousehold(s.hname); return s }

    @Test fun K30_tags() {
        val s = loggedIn()
        addAccount("Cash"); addCategory("Food")
        nav("transactions"); type("tx-tags", "Food, Weekly ")
        saveTx("Cash", "3", payee = "Tagged", splits = listOf("Food" to ""))
        waitFor { rowCount("tx-row", "weekly") == 1 }
        waitSynced()
        assertEquals(listOf(listOf("food", "weekly")), s.c("GET", "/transactions").body.l().map { it["tags"] })
    }

    @Test fun K31_archive_and_unarchive() {
        val s = loggedIn()
        addAccount("Old Card"); addAccount("Cash")
        inRow("account-row", "Old Card", "account-archive").tap()
        waitFor { rowCount("account-row", "Old Card") == 0 }
        nav("transactions"); tag("tx-account").tap()
        assertEquals(0, rule.onAllNodes(hasTestTag("tx-account-option") and hasText("Old Card"), useUnmergedTree = true).fetchSemanticsNodes().size)
        nav("accounts"); tag("accounts-show-archived").tap()
        waitFor { rowCount("account-row", "archived") == 1 }
        waitSynced()
        assertEquals(listOf("Old Card" to true, "Cash" to false), s.c("GET", "/accounts?includeArchived=true").body.l().map { it["name"] to it["archived"] })
        inRow("account-row", "Old Card", "account-unarchive").tap()
        waitSynced()
        assertEquals(listOf("Old Card", "Cash"), s.c("GET", "/accounts").body.l().map { it["name"] })
    }
}
