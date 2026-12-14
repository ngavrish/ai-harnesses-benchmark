package com.devbench.budget.acceptance

import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.MainActivity
import org.junit.After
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
class OfflineAcceptanceTest : UiBase() {
    @get:Rule override val rule = createAndroidComposeRule<MainActivity>()
    private val proxy = Proxy(API)
    @After fun tearDown() { proxy.close() }
    private fun txs(s: Seed) = s.c("GET", "/transactions").body.l()
    private fun start(): Seed { val s = Seed.create(); login(s.email, proxy.url); openHousehold(s.hname); return s }

    @Test fun K20_offline_create_recreate_then_sync() {
        val s = start()
        addAccount("Cash", "50"); addCategory("Food"); waitSynced()
        proxy.offline()
        saveTx("Cash", "7", payee = "OfflineShop", date = "2026-02-10", splits = listOf("Food" to ""))
        addAccount("Offline Wallet", "5")
        syncNow()
        waitFor { textOfTag("sync-status") == "offline" }
        assertTrue(textOfTag("sync-pending") != "0")
        waitText({ inRow("account-row", "Cash", "account-balance") }, "43.00")
        rule.activityRule.scenario.recreate()
        waitFor { rowCount("account-row", "Offline Wallet") == 1 }
        assertTrue(textOfTag("sync-pending") != "0")
        proxy.online(); waitSynced()
        assertEquals(listOf("OfflineShop" to 700L), txs(s).map { it["payee"] to it["amount"] })
        assertEquals(listOf("Cash", "Offline Wallet"), s.c("GET", "/accounts").body.l().map { it["name"] })
        assertEquals(0, count("sync-conflict"))
    }

    @Test fun K21_offline_edit_conflict_merged() {
        val s = start()
        addAccount("Cash"); addCategory("Food")
        saveTx("Cash", "10", payee = "Cafe", note = "orig", splits = listOf("Food" to ""))
        waitFor { rowCount("tx-row", "Cafe") == 1 }; waitSynced()
        val t = txs(s)[0]
        proxy.offline()
        inRow("tx-row", "Cafe", "tx-edit").tap(); type("tx-note", "mine"); type("tx-payee", "Cafe Two"); tag("tx-save").tap()
        waitFor { rowCount("tx-row", "mine") == 1 }
        s.serverUpdate("transaction", t["id"] as String, t["version"] as Long, mapOf("note" to "theirs"))
        proxy.online(); syncNow()
        waitFor(30_000) { exists("sync-conflict") && textOfTag("sync-conflict").isNotEmpty() }
        waitFor { textOfTag("sync-pending") == "0" }
        val after = s.c("GET", "/transactions/${t["id"]}").body.m()
        assertEquals(listOf("theirs", "Cafe Two"), listOf(after["note"], after["payee"]))
        waitFor { rowCount("tx-row", "theirs") == 1 }
        tag("sync-conflict-dismiss").tap(); waitFor { count("sync-conflict") == 0 }
    }

    @Test fun K22_offline_edit_of_deleted_rolls_back() {
        val s = start()
        addAccount("Cash"); addCategory("Food")
        saveTx("Cash", "10", payee = "Ghost", splits = listOf("Food" to ""))
        waitFor { rowCount("tx-row", "Ghost") == 1 }; waitSynced()
        val t = txs(s)[0]
        proxy.offline()
        inRow("tx-row", "Ghost", "tx-edit").tap(); type("tx-note", "edited offline"); tag("tx-save").tap()
        s.c("DELETE", "/transactions/${t["id"]}")
        proxy.online(); syncNow()
        waitFor(30_000) { exists("sync-conflict") && textOfTag("sync-conflict").isNotEmpty() }
        waitFor { count("tx-row") == 0 && textOfTag("sync-pending") == "0" }
        assertEquals(0, txs(s).size)
    }
}
