package com.devbench.budget.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.devbench.budget.AppState
import com.devbench.budget.Screen
import com.devbench.budget.ui.fo.AccountingScreen
import com.devbench.budget.ui.fo.AssetsScreen
import com.devbench.budget.ui.fo.CalendarScreen
import com.devbench.budget.ui.fo.DocumentsScreen
import com.devbench.budget.ui.fo.EntitiesScreen
import com.devbench.budget.ui.fo.ForecastScreen
import com.devbench.budget.ui.fo.LegalScreen
import com.devbench.budget.ui.fo.PayablesScreen
import com.devbench.budget.ui.fo.PerformanceScreen
import com.devbench.budget.ui.fo.TaxScreen

@Composable
fun App(state: AppState) {
    when (state.screen) {
        Screen.LOGIN -> LoginScreen(state)
        Screen.HOUSEHOLDS -> HouseholdsScreen(state)
        Screen.HOUSEHOLD -> HouseholdShell(state)
    }
}

@Composable
fun ErrorBanner(state: AppState) {
    state.formError?.let { TagText("form-error", it, color = Color(0xFFB00020), modifier = Modifier.padding(vertical = 4.dp)) }
    state.paywall?.let { TagText("paywall", it, color = Color(0xFF8A4B00), modifier = Modifier.padding(vertical = 4.dp)) }
}

@Composable
fun LoginScreen(state: AppState) {
    var url by remember { mutableStateOf(state.serverUrl) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Title("Family Budget — sign in")
        ErrorBanner(state)
        Field("server-url", "Server URL", url, { url = it })
        Field("auth-email", "Email", email, { email = it })
        Field("auth-password", "Password", password, { password = it })
        HRow {
            Btn("auth-login", "Log in") { state.auth(false, url, email, password) }
            Btn("auth-register", "Register") { state.auth(true, url, email, password) }
        }
    }
}

@Composable
fun HouseholdsScreen(state: AppState) {
    var name by remember { mutableStateOf("") }
    var currency by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { state.refreshHouseholds() }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        HRow {
            Title("Budgets")
            SmallBtn("auth-logout", "Log out") { state.logout() }
        }
        Text(state.email)
        ErrorBanner(state)
        for (hh in state.households) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .testTag("household-row")
                    .clickable { state.openHousehold(hh) }
                    .padding(vertical = 10.dp),
            ) {
                Text(hh.optString("name"), style = MaterialTheme.typography.bodyLarge)
                Text("${hh.optString("baseCurrency")} · ${hh.optString("role")}", style = MaterialTheme.typography.bodySmall)
            }
            HorizontalDivider()
        }
        Section("New budget")
        Field("household-name", "Name", name, { name = it })
        Field("household-currency", "Base currency (e.g. USD)", currency, { currency = it.uppercase() })
        Btn("household-create", "Create") { state.createHousehold(name, currency) }
    }
}

private val NAV = listOf(
    "accounts" to "Accounts", "categories" to "Categories", "transactions" to "Transactions", "budgets" to "Budgets",
    "reports" to "Reports", "import" to "Import", "assistant" to "Assistant", "billing" to "Billing",
    "entities" to "Entities", "assets" to "Assets", "performance" to "Performance", "payables" to "Payables",
    "forecast" to "Forecast", "tax" to "Tax", "accounting" to "Accounting", "documents" to "Documents",
    "calendar" to "Calendar", "legal" to "Legal",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HouseholdShell(state: AppState) {
    Column(Modifier.fillMaxSize()) {
        // Fixed header: sync panel, navigation, errors (own scroll container so every node can be scrolled to).
        Column(
            Modifier
                .fillMaxWidth()
                .heightIn(max = 340.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 8.dp, vertical = 4.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(state.household?.name?.ifEmpty { null } ?: "Budget", style = MaterialTheme.typography.titleSmall)
                Text("  sync: ")
                TagText("sync-status", if (state.online) "online" else "offline", bold = true)
                Text("  pending: ")
                TagText("sync-pending", state.pending.toString(), bold = true)
                SmallBtn("sync-now", "Sync") { state.syncNow() }
            }
            FlowRow {
                for ((key, label) in NAV) NavBtn("nav-$key", label, state.tab == key) { state.navigate(key) }
                NavBtn("nav-households", "◀ Budgets", false) { state.backToHouseholds() }
            }
            state.conflict?.let { c ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TagText("sync-conflict", c, color = Color(0xFF8A4B00), modifier = Modifier.weight(1f))
                    SmallBtn("sync-conflict-dismiss", "Dismiss") { state.dismissConflict() }
                }
            }
            ErrorBanner(state)
        }
        HorizontalDivider()
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 4.dp),
        ) {
            when (state.tab) {
                "accounts" -> AccountsScreen(state)
                "categories" -> CategoriesScreen(state)
                "transactions" -> TransactionsScreen(state)
                "budgets" -> BudgetsScreen(state)
                "reports" -> ReportsScreen(state)
                "import" -> ImportScreen(state)
                "assistant" -> AssistantScreen(state)
                "billing" -> BillingScreen(state)
                "entities" -> EntitiesScreen(state)
                "assets" -> AssetsScreen(state)
                "performance" -> PerformanceScreen(state)
                "payables" -> PayablesScreen(state)
                "forecast" -> ForecastScreen(state)
                "tax" -> TaxScreen(state)
                "accounting" -> AccountingScreen(state)
                "documents" -> DocumentsScreen(state)
                "calendar" -> CalendarScreen(state)
                "legal" -> LegalScreen(state)
            }
        }
    }
}

@Composable
private fun NavBtn(tag: String, label: String, active: Boolean, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp),
        modifier = Modifier.heightIn(min = 32.dp).testTag(tag).semantics { },
    ) {
        Text(if (active) "[$label]" else label, style = MaterialTheme.typography.labelMedium)
    }
}
