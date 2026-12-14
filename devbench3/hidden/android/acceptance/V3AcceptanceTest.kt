package com.devbench.budget.acceptance

import android.content.Intent
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.MainActivity
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.net.HttpURLConnection
import java.net.URL

/** Фейки гейта (fake LLM + PayBill): DEVBENCH_FAKES. */
val FAKES: String = System.getenv("DEVBENCH_FAKES") ?: "http://127.0.0.1:18090"

fun fakes(method: String, path: String, body: Any? = null): Int {
    val c = URL(FAKES + path).openConnection() as HttpURLConnection
    c.requestMethod = method
    if (body != null) { c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(Js.str(body).toByteArray()) } }
    return c.responseCode.also { runCatching { (if (it >= 400) c.errorStream else c.inputStream)?.close() } }
}
fun llmScript(cs: String, steps: List<Map<String, Any?>>) { fakes("PUT", "/__llm/script/$cs", mapOf("steps" to steps)) }
fun completeCheckout(url: String) { fakes("POST", "/__paybill/checkout/${url.substringAfter("/checkout/")}/complete") }
fun Seed.upgrade(plan: String = "plus") {
    val r = c("POST", "/billing/checkout", mapOf("plan" to plan, "successUrl" to "http://app.test/ok", "cancelUrl" to "http://app.test/no"))
    check(r.status == 200) { "checkout ${r.status} ${r.body}" }
    completeCheckout(r.body.m()["url"] as String)
    repeat(100) { if (c("GET", "/billing").body.m()["plan"] == plan) return; Thread.sleep(100) }
    error("plan not applied")
}

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class V3AcceptanceTest : UiBase() {
    @get:Rule override val rule = createAndroidComposeRule<MainActivity>()
    private val proxy = Proxy(API)
    @After fun tearDown() { proxy.close() }
    private fun txs(s: Seed) = s.c("GET", "/transactions").body.l()
    private fun start(s: Seed = Seed.create(), server: String = API): Seed { login(s.email, server); openHousehold(s.hname); return s }
    private fun ask(text: String) {
        nav("assistant")
        if (!exists("assistant-input")) { waitTag("assistant-new"); tag("assistant-new").tap() }
        type("assistant-input", text); tag("assistant-send").tap()
    }
    private fun textIn(t: String, s: String) = exists(t) && textOfTag(t).contains(s, ignoreCase = true)
    private fun anyText(t: String, s: String) = all(t).fetchSemanticsNodes().indices.any { textOf(all(t)[it]).contains(s, ignoreCase = true) } || rowCount(t, s) > 0

    @Test fun K40_assistant_answer_with_tool_call() {
        val s = Seed.create(); s.upgrade(); val cs = Seed.uniq()
        s.c("POST", "/accounts", mapOf("name" to "Vault", "currency" to "USD", "openingBalance" to 12345))
        llmScript(cs, listOf(mapOf("tools" to listOf(mapOf("name" to "list_accounts", "input" to emptyMap<String, Any>()))), mapOf("text" to "You have Vault with 123.45 USD")))
        start(s); ask("[case:$cs] what do I have?")
        waitFor { anyText("assistant-message", "You have Vault with 123.45 USD") }
        waitFor { anyText("assistant-tool", "list_accounts") }
        assertTrue(!exists("form-error") || textOfTag("form-error").isEmpty())
    }

    @Test fun K41_assistant_action_confirmed() {
        val s = Seed.create(); s.upgrade(); val cs = Seed.uniq()
        val a = s.c("POST", "/accounts", mapOf("name" to "Cash", "currency" to "USD")).body.m()
        val f = s.c("POST", "/categories", mapOf("name" to "Food", "kind" to "expense")).body.m()
        llmScript(cs, listOf(mapOf("tools" to listOf(mapOf("name" to "create_transaction", "input" to mapOf("type" to "expense", "accountId" to a["id"], "amount" to 2550,
            "date" to "2026-05-05", "payee" to "Pizza", "splits" to listOf(mapOf("categoryId" to f["id"], "amount" to 2550)))))), mapOf("text" to "Confirm the pizza?")))
        start(s); ask("[case:$cs] add pizza 25.50")
        waitTag("assistant-action"); assertEquals(0, txs(s).size)
        tag("assistant-confirm").tap()
        waitFor { textIn("assistant-action", "done") || anyText("assistant-action", "done") }
        assertEquals(listOf("Pizza" to 2550L), txs(s).map { it["payee"] to it["amount"] })
        nav("accounts"); waitText({ inRow("account-row", "Cash", "account-balance") }, "-25.50")
    }

    @Test fun K42_assistant_action_rejected() {
        val s = Seed.create(); s.upgrade(); val cs = Seed.uniq()
        val a = s.c("POST", "/accounts", mapOf("name" to "Cash", "currency" to "USD")).body.m()
        val f = s.c("POST", "/categories", mapOf("name" to "Food", "kind" to "expense")).body.m()
        llmScript(cs, listOf(mapOf("tools" to listOf(mapOf("name" to "create_transaction", "input" to mapOf("type" to "expense", "accountId" to a["id"], "amount" to 100,
            "date" to "2026-05-05", "payee" to "Nope", "splits" to listOf(mapOf("categoryId" to f["id"], "amount" to 100)))))), mapOf("text" to "Shall I?")))
        start(s); ask("[case:$cs] add")
        waitTag("assistant-reject"); tag("assistant-reject").tap()
        waitFor { anyText("assistant-action", "rejected") }
        assertEquals(0, txs(s).size)
    }

    @Test fun K43_free_plan_assistant_paywall() {
        start(); ask("hello")
        waitFor { anyText("paywall", "assistant") }
        assertTrue(errorShown())
    }

    @Test fun K44_billing_upgrade_via_intent_then_plan_updates() {
        val s = start(); nav("billing")
        waitText({ tag("billing-plan") }, "free"); waitText({ tag("billing-status") }, "none")
        waitFor { textOfTag("billing-usage").contains("accounts 0/5") }
        tag("billing-upgrade-plus").tap()
        var intent: Intent? = null
        waitFor { intent = shadowOf(rule.activity).nextStartedActivity ?: shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity; intent != null }
        assertEquals(Intent.ACTION_VIEW, intent!!.action)
        val url = intent!!.dataString!!; assertTrue(url, url.contains("/checkout/"))
        completeCheckout(url)
        waitText({ tag("billing-plan") }, "plus", 15_000)
        waitFor { textOfTag("billing-usage").contains("accounts 0/∞") && textOfTag("billing-usage").contains("assistant 0/50") }
        assertEquals("plus", s.c("GET", "/billing").body.m()["plan"])
    }

    @Test fun K45_offline_account_over_limit_paywall_after_sync() {
        val s = Seed.create()
        for (n in listOf("A1", "A2", "A3", "A4", "A5")) s.c("POST", "/accounts", mapOf("name" to n, "currency" to "USD"))
        start(s, proxy.url); syncNow(); waitFor { count("account-row") == 5 }
        proxy.offline(); addAccount("Sixth"); syncNow()
        waitFor { textOfTag("sync-pending") != "0" }
        proxy.online(); syncNow()
        waitFor(30_000) { anyText("paywall", "accounts") }
        waitFor { rowCount("account-row", "Sixth") == 0 && textOfTag("sync-pending") == "0" }
        assertEquals(5, s.c("GET", "/accounts").body.l().size)
    }

    @Test fun K46_realtime_partner_changes_without_sync_now() {
        val s = Seed.create(); val other = Seed.create(); s.c("POST", "/members", mapOf("email" to other.email, "role" to "editor"))
        start(s); addAccount("Shared"); waitSynced(); Thread.sleep(1000)
        http(other.token, "POST", "${s.H}/accounts", mapOf("name" to "Live Partner", "currency" to "USD", "openingBalance" to 700))
        waitText({ inRow("account-row", "Live Partner", "account-balance") }, "7.00", 8_000)
        val acc = s.c("GET", "/accounts").body.l().first { it["name"] == "Shared" }
        s.serverUpdate("account", acc["id"] as String, acc["version"] as Long, mapOf("name" to "Shared Live"))
        waitFor(8_000) { rowCount("account-row", "Shared Live") == 1 }
    }

    @Test fun K47_realtime_subscription_change() {
        val s = start(); nav("billing"); waitText({ tag("billing-plan") }, "free"); Thread.sleep(1000)
        s.upgrade("family")
        waitText({ tag("billing-plan") }, "family", 8_000)
    }
}
