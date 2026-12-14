package com.devbench.budget.acceptance

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.test.ext.junit.rules.ActivityScenarioRule
import com.devbench.budget.MainActivity

abstract class UiBase {
    abstract val rule: AndroidComposeTestRule<ActivityScenarioRule<MainActivity>, MainActivity>
    val T = 20_000L
    fun tag(t: String) = rule.onNodeWithTag(t, useUnmergedTree = true)
    fun all(t: String) = rule.onAllNodesWithTag(t, useUnmergedTree = true)
    fun count(t: String) = all(t).fetchSemanticsNodes().size
    fun exists(t: String) = count(t) > 0
    fun waitTag(t: String, ms: Long = T) = rule.waitUntil(ms) { exists(t) }
    fun waitFor(ms: Long = T, cond: () -> Boolean) = rule.waitUntil(ms) { try { cond() } catch (_: Throwable) { false } }
    fun SemanticsNodeInteraction.tap(): SemanticsNodeInteraction { runCatching { performScrollTo() }; performClick(); rule.waitForIdle(); return this }
    fun type(t: String, v: String) { waitTag(t); val n = tag(t); runCatching { n.performScrollTo() }; n.performTextClearance(); if (v.isNotEmpty()) n.performTextInput(v); rule.waitForIdle() }
    fun typeAt(t: String, i: Int, v: String) { val n = all(t)[i]; runCatching { n.performScrollTo() }; n.performTextClearance(); if (v.isNotEmpty()) n.performTextInput(v); rule.waitForIdle() }
    fun nav(s: String) { waitTag("nav-$s"); tag("nav-$s").tap() }
    fun rowWith(rowTag: String, text: String) =
        rule.onNode(hasTestTag(rowTag) and hasAnyDescendant(hasText(text, substring = true)), useUnmergedTree = true)
    fun rowCount(rowTag: String, text: String) =
        rule.onAllNodes(hasTestTag(rowTag) and hasAnyDescendant(hasText(text, substring = true)), useUnmergedTree = true).fetchSemanticsNodes().size
    fun inRow(rowTag: String, text: String, childTag: String) =
        rule.onNode(hasTestTag(childTag) and hasAnyAncestor(hasTestTag(rowTag) and hasAnyDescendant(hasText(text, substring = true))), useUnmergedTree = true)
    fun textOf(n: SemanticsNodeInteraction): String {
        val node = n.fetchSemanticsNode()
        val own = node.config.getOrNull(SemanticsProperties.Text)?.joinToString("") { it.text }
        if (!own.isNullOrEmpty()) return own.trim()
        val edit = node.config.getOrNull(SemanticsProperties.EditableText)?.text
        if (!edit.isNullOrEmpty()) return edit.trim()
        return node.children.mapNotNull { c -> c.config.getOrNull(SemanticsProperties.Text)?.joinToString("") { it.text } }.joinToString("").trim()
    }
    fun textOfTag(t: String) = textOf(tag(t))
    fun waitText(n: () -> SemanticsNodeInteraction, expected: String, ms: Long = T) = waitFor(ms) { textOf(n()) == expected }
    fun choose(field: String, value: String, index: Int = 0) {
        if (index == 0) tag(field).tap() else all(field)[index].tap()
        rule.onNode(hasTestTag("$field-option") and (hasText(value) or hasAnyDescendant(hasText(value))), useUnmergedTree = true).tap()
    }
    // ---- сценарии ----
    fun login(email: String, server: String = API, password: String = "password123") {
        waitTag("auth-email"); type("server-url", server); type("auth-email", email); type("auth-password", password); tag("auth-login").tap()
    }
    fun openHousehold(name: String) { waitFor { rowCount("household-row", name) > 0 }; rowWith("household-row", name).tap(); waitTag("nav-accounts") }
    fun addAccount(name: String, opening: String = "", currency: String? = null) {
        nav("accounts"); type("account-name", name); currency?.let { type("account-currency", it) }; type("account-opening", opening); tag("account-add").tap()
        waitFor { rowCount("account-row", name) == 1 }
    }
    fun addCategory(name: String, kind: String = "expense") {
        nav("categories"); type("category-name", name); choose("category-kind", kind); tag("category-add").tap()
        waitFor { rowCount("category-row", name) == 1 }
    }
    fun fillTx(account: String, amount: String, type: String = "expense", payee: String? = null, note: String? = null, date: String? = null,
               splits: List<Pair<String, String>> = emptyList(), to: String? = null, toAmount: String? = null) {
        nav("transactions"); tag("tx-type-$type").tap(); choose("tx-account", account); type("tx-amount", amount)
        date?.let { type("tx-date", it) }; payee?.let { type("tx-payee", it) }; note?.let { type("tx-note", it) }
        if (type == "transfer") { choose("tx-to-account", to!!); toAmount?.let { type("tx-to-amount", it) } }
        else splits.forEachIndexed { i, (cat, amt) ->
            if (i > 0 && count("tx-split-category") <= i) tag("tx-split-add").tap()
            choose("tx-split-category", cat, i); if (amt.isNotEmpty()) typeAt("tx-split-amount", i, amt)
        }
    }
    fun saveTx(account: String, amount: String, type: String = "expense", payee: String? = null, note: String? = null, date: String? = null,
               splits: List<Pair<String, String>> = emptyList(), to: String? = null, toAmount: String? = null) {
        fillTx(account, amount, type, payee, note, date, splits, to, toAmount); tag("tx-save").tap()
    }
    fun syncNow() { tag("sync-now").tap() }
    fun waitSynced() { syncNow(); waitFor(30_000) { textOfTag("sync-pending") == "0" && textOfTag("sync-status") == "online" } }
    fun errorShown(): Boolean { waitFor { exists("form-error") && textOfTag("form-error").isNotEmpty() }; return true }
}
