package com.devbench.budget

import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], qualifiers = "w360dp-h800dp-xxhdpi")
class E2eFamilyOfficeTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()
    private lateinit var e: E2e

    @Before
    fun setUp() {
        assumeTrue(System.getenv("FB_SERVER_URL") != null)
        e = E2e(rule)
    }

    private fun clickRow(t: String, text: String) =
        rule.onAllNodesWithTag(t, true).filter(hasAnyDescendant(hasText(text, substring = true))).onFirst().performScrollTo().performClick()

    @Test
    fun entities_assets_performance_forecast() = with(e) {
        registerUi(); createHouseholdUi("FO", "USD")
        type("account-name", "Main"); type("account-opening", "100"); click("account-add")
        nav("entities")
        type("entity-name", "Me"); choose("entity-type", "individual"); click("entity-add")
        waitRow("entity-row", "Me")
        type("entity-name", "Holding"); choose("entity-type", "llc"); click("entity-add")
        waitRow("entity-row", "Holding")
        type("entity-name", "Sub"); choose("entity-type", "llc"); type("entity-taxid", "123"); click("entity-add")
        waitRow("entity-row", "Sub")
        type("entity-name", "holding"); click("entity-add")
        waitContains("form-error", "DUPLICATE_NAME")
        choose("own-owner", "Me"); choose("own-owned", "Holding"); type("own-percent", "100"); type("own-from", "2020-01-01"); click("own-add")
        rule.waitUntil(5_000) { !exists("form-error") }
        choose("own-owner", "Holding"); choose("own-owned", "Sub"); type("own-percent", "60"); type("own-from", "2020-01-01"); click("own-add")
        Thread.sleep(500); rule.waitForIdle()
        assertTrue(texts("form-error").toString(), !exists("form-error"))
        clickRow("entity-row", "Me")
        waitText("entity-networth", "0.00")
        click("structure-show")
        rule.waitUntil(5_000) { count("structure-row") == 3 }
        assertTrue(texts("structure-percent").toString(), texts("structure-percent").contains("60.000000"))
        // assets
        nav("assets")
        type("asset-name", "Flat"); choose("asset-kind", "real_estate"); type("asset-acquired", "2020-01-01"); type("asset-cost", "1000"); click("asset-add")
        waitRow("asset-row", "Flat")
        waitText("asset-value", "1000.00")
        clickRow("asset-row", "Flat")
        type("valuation-date", LocalDate.now().minusDays(1).toString()); type("valuation-value", "1500"); click("valuation-add")
        waitText("asset-value", "1500.00")
        type("asset-name", "Fund"); choose("asset-kind", "private_fund"); type("asset-acquired", "2020-01-01"); type("asset-cost", "0"); type("asset-commitment", "1000"); click("asset-add")
        waitRow("asset-row", "Fund")
        clickRow("asset-row", "Fund")
        waitTag("fundflow-add")
        type("fundflow-date", "2021-01-01"); choose("fundflow-type", "call"); type("fundflow-amount", "100"); click("fundflow-add")
        rule.waitUntil(5_000) { exists("fund-metrics") && text("fund-metrics").contains("TVPI 0.0000") }
        type("fundflow-date", "2022-01-01"); choose("fundflow-type", "distribution"); type("fundflow-amount", "150"); click("fundflow-add")
        rule.waitUntil(5_000) { text("fund-metrics").contains("DPI 1.5000") }
        assertTrue(text("fund-metrics"), text("fund-metrics").contains("IRR 0."))
        // performance
        nav("performance")
        choose("perf-account", "Main")
        val ym = LocalDate.now().toString().take(7)
        type("perf-from", ym); type("perf-to", ym); click("perf-show")
        waitTag("perf-row")
        assertEquals(ym, text("perf-month"))
        assertTrue(exists("perf-twr") && exists("perf-irr"))
        // forecast
        nav("forecast")
        choose("fc-account", "Main")
        type("fc-from", LocalDate.now().toString()); type("fc-to", LocalDate.now().plusDays(10).toString()); click("fc-show")
        waitText("fc-opening", "100.00")
        assertEquals("—", text("fc-first-negative"))
        assertTrue(text("fc-min"), text("fc-min").startsWith("100.00"))
        // bad range -> form-error with code
        type("fc-from", "2020-01-01"); type("fc-to", "2026-01-01"); click("fc-show")
        waitContains("form-error", "VALIDATION")
    }

    @Test
    fun payables_tax_documents() = with(e) {
        registerUi(); createHouseholdUi("Pay", "EUR")
        type("account-name", "Ops"); type("account-opening", "1000"); click("account-add")
        nav("categories"); type("category-name", "Services"); click("category-add")
        waitSynced()
        nav("payables")
        type("vendor-name", "ACME"); type("vendor-country", "FR"); type("vendor-iban", "FR00BAD"); click("vendor-add")
        waitContains("form-error", "VALIDATION")
        type("vendor-iban", "FR7630006000011234567890189"); click("vendor-add")
        waitRow("vendor-row", "ACME")
        choose("bill-vendor", "ACME"); choose("bill-account", "Ops")
        type("bill-number", "INV-1"); type("bill-issue", LocalDate.now().toString()); type("bill-due", LocalDate.now().plusDays(5).toString()); type("bill-amount", "120.50")
        click("bill-add")
        waitRow("bill-row", "INV-1")
        assertEquals("draft", text("bill-status"))
        click("bill-submit")
        waitText("bill-status", "approved")
        click("bill-pay")
        waitText("bill-status", "paid")
        nav("transactions")
        waitRow("tx-row", "ACME", 10_000)
        // policy
        nav("payables")
        type("policy-min", "0"); type("policy-approvals", "2"); click("policy-add-rule"); click("policy-save")
        Thread.sleep(500); rule.waitForIdle()
        assertTrue(texts("form-error").toString(), !exists("form-error"))
        // tax
        nav("tax")
        click("tax-tab-ndfl")
        type("tax-ndfl-main", "1000000"); type("tax-ndfl-investment", "0"); click("tax-calc")
        waitText("tax-result", "130000.00")
        assertTrue(text("tax-basis"), text("tax-basis").contains("НК РФ ст. 224 п. 1"))
        click("tax-tab-ir")
        type("tax-ir-income", "50000"); choose("tax-ir-situation", "single"); type("tax-ir-parts", "1"); click("tax-calc")
        waitTag("tax-result")
        assertTrue(text("tax-result").toLongOrNull() != null)
        click("tax-tab-ifi")
        type("tax-ifi-asset-value", "2000000"); click("tax-ifi-asset-add"); type("tax-ifi-debts", "0"); click("tax-calc")
        waitTag("tax-result")
        assertTrue(text("tax-basis"), text("tax-basis").contains("CGI art. 977"))
        // documents
        nav("documents")
        type("doc-file", "note.txt"); type("doc-content", "hello"); click("doc-upload")
        waitRow("doc-row", "note.txt")
        assertEquals("1", text("doc-version"))
        type("doc-content", "hello v2"); click("doc-new-version")
        waitText("doc-version", "2")
        click("doc-hold"); Thread.sleep(300); rule.waitForIdle()
        click("doc-delete")
        waitContains("form-error", "LEGAL_HOLD")
    }

    @Test
    fun accounting_calendar_legal() = with(e) {
        registerUi(); createHouseholdUi("Acc", "RUB")
        nav("entities")
        type("entity-name", "OOO"); choose("entity-type", "llc"); click("entity-add")
        waitRow("entity-row", "OOO")
        nav("accounting")
        choose("acc-entity", "OOO")
        choose("acc-framework", "ru"); type("acc-currency", "RUB"); click("acc-books-save")
        rule.waitUntil(5_000) { rule.onAllNodesWithText("Books: ru RUB", substring = true).fetchSemanticsNodes().isNotEmpty() }
        val year = LocalDate.now().year
        type("je-date", "$year-02-01"); choose("je-journal", "OD"); type("je-label", "Capital"); type("je-piece", "P1")
        val acc = rule.onAllNodesWithTag("je-line-account", true)
        acc[0].performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-account-option", true).filter(hasText("51")).onFirst().performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-debit", true)[0].performScrollTo().performTextInput("100")
        acc[1].performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-account-option", true).filter(hasText("80")).onFirst().performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-credit", true)[1].performScrollTo().performTextInput("100")
        click("je-post")
        waitRow("je-row", "Capital")
        type("tb-from", "$year-01-01"); type("tb-to", "$year-12-31"); click("tb-show")
        rule.waitUntil(5_000) { count("tb-row") >= 2 }
        assertTrue(text("tb-totals"), text("tb-totals").contains("100.00"))
        type("is-year", "$year"); click("is-show")
        waitTag("is-result")
        // unbalanced -> form-error with code
        type("je-label", "Bad")
        acc[0].performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-account-option", true).filter(hasText("51")).onFirst().performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-debit", true)[0].performScrollTo().performTextInput("5")
        acc[1].performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-account-option", true).filter(hasText("80")).onFirst().performScrollTo().performClick()
        rule.onAllNodesWithTag("je-line-credit", true)[1].performScrollTo().performTextInput("4")
        type("je-piece", "P2")
        click("je-post")
        waitContains("form-error", "UNBALANCED")
        click("je-reverse")
        rule.waitUntil(5_000) { count("je-row") == 2 }
        // calendar
        nav("calendar")
        assertEquals("UTC", text("event-timezone"))
        val d = LocalDate.now().plusDays(2)
        type("event-title", "Board"); choose("event-kind", "meeting"); type("event-start", "${d}T10:00")
        type("event-duration", "60"); choose("event-freq", "weekly"); type("event-interval", "1"); type("event-count", "3"); type("event-reminders", "15, 60")
        click("event-add")
        Thread.sleep(500); rule.waitForIdle()
        assertTrue(texts("form-error").toString(), !exists("form-error"))
        type("cal-from", LocalDate.now().toString()); type("cal-to", LocalDate.now().plusDays(30).toString()); click("cal-show")
        rule.waitUntil(5_000) { count("cal-item") == 3 }
        assertTrue(text("cal-local"), text("cal-local").contains("${d}T10:00"))
        assertTrue(text("cal-utc"), text("cal-utc").startsWith("${d}T10:00"))
        rule.onAllNodesWithTag("cal-complete", true).onFirst().performScrollTo().performClick()
        waitTag("cal-reopen")
        // legal
        nav("legal")
        type("legal-question", "Как оформить завещание в России?"); choose("legal-jurisdiction", "auto"); click("legal-ask")
        waitTag("legal-status", 15_000)
        assertTrue(text("legal-status"), text("legal-status") in listOf("answered", "escalated"))
        if (text("legal-status") == "answered") assertTrue(exists("legal-citation"))
        assertTrue(text("legal-disclaimer").isNotBlank())
        type("legal-question", "Question without markers"); click("legal-ask")
        waitContains("form-error", "JURISDICTION_REQUIRED")
        choose("lawyer-select", "Cabinet Paris 1")
        val monday = LocalDate.now().plusDays(7).with(TemporalAdjusters.next(DayOfWeek.MONDAY))
        type("lawyer-date", monday.toString()); click("lawyer-slots-show")
        waitTag("lawyer-slot")
        assertEquals("09:00", text("lawyer-slot"))
        rule.onAllNodesWithTag("lawyer-slot", true).onFirst().performScrollTo().performClick()
        type("booking-duration", "60"); click("booking-create")
        waitTag("booking-row")
        assertEquals("booked", text("booking-status"))
        assertTrue(text("booking-local"), text("booking-local").contains("09:00"))
        assertTrue(text("booking-price"), text("booking-price").contains("400.00"))
        click("booking-cancel")
        waitText("booking-status", "canceled")
        waitText("booking-fee", "0.00")
    }

    private fun androidx.compose.ui.test.junit4.AndroidComposeTestRule<*, *>.onAllNodesWithText(t: String, substring: Boolean) =
        this.onAllNodes(hasText(t, substring = substring), useUnmergedTree = true)
}
