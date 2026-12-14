package com.devbench.budget.acceptance

import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.MainActivity
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Family Office на Android: обход экранов UI.md 13–22 и по сценарию на ключевые модули. Значения считает сервер. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
class FoAcceptanceTest : UiBase() {
    @get:Rule override val rule = createAndroidComposeRule<MainActivity>()
    private fun start(base: String = "EUR"): Seed { val s = Seed.create(base); s.upgrade("family"); login(s.email, API); openHousehold(s.hname); return s }
    private val screens = mapOf(
        "entities" to listOf("entity-name", "entity-add", "own-percent", "structure-show"), "assets" to listOf("asset-name", "asset-add"),
        "performance" to listOf("perf-account", "perf-show"), "payables" to listOf("vendor-name", "bill-number", "bill-add"), "forecast" to listOf("fc-account", "fc-show"),
        "tax" to listOf("tax-tab-ndfl", "tax-tab-ir", "tax-tab-ifi"), "accounting" to listOf("acc-entity", "tb-show"), "documents" to listOf("doc-upload"),
        "calendar" to listOf("event-title", "event-add", "cal-show"), "legal" to listOf("legal-question", "legal-ask", "lawyer-select"))

    @Test fun K60_family_office_screens() {
        start()
        for ((scr, tags) in screens) { nav(scr); for (t in tags) { waitTag(t); assertTrue("$scr: $t", exists(t)) } }
    }

    @Test fun K61_tax_ndfl_matches_server() {
        start("RUB"); nav("tax"); tag("tax-tab-ndfl").tap()
        type("tax-ndfl-main", "6000000"); tag("tax-calc").tap()
        waitFor { exists("tax-result") && textOfTag("tax-result").replace(Regex("[^0-9]"), "").contains("882000") }
        waitFor { textOfTag("tax-basis").contains("НК РФ ст. 224 п. 1") }
    }

    @Test fun K62_legal_answer_citations() {
        start(); val cs = Seed.uniq(); llmScript(cs, listOf(mapOf("text" to "Шесть месяцев [ru.gk.1154] [ru.gk.1]")))
        nav("legal"); type("legal-question", "Какой срок принятия наследства в России? [case:$cs]"); tag("legal-ask").tap()
        waitFor { exists("legal-status") && textOfTag("legal-status") == "answered" }
        waitFor { count("legal-citation") == 1 && textOf(all("legal-citation")[0]).contains("ru.gk.1154") }
    }

    @Test fun K63_bill_submit_status() {
        val s = start()
        val a = s.c("POST", "/accounts", mapOf("name" to "Ops", "currency" to "EUR")).body.m(); val c = s.c("POST", "/categories", mapOf("name" to "Fees", "kind" to "expense")).body.m()
        val v = s.c("POST", "/vendors", mapOf("name" to "Notaire", "country" to "FR", "defaultCategoryId" to c["id"])).body.m()
        s.c("POST", "/bills", mapOf("vendorId" to v["id"], "accountId" to a["id"], "number" to "N-1", "issueDate" to "2026-03-01", "dueDate" to "2026-03-31", "amount" to 1000))
        nav("payables"); waitFor { rowCount("bill-row", "N-1") == 1 }
        inRow("bill-row", "N-1", "bill-submit").tap()
        waitFor { textOf(inRow("bill-row", "N-1", "bill-status")) == "approved" }
    }
}
