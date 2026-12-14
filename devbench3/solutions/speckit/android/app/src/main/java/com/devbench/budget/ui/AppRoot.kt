package com.devbench.budget.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppModel

@Composable
fun AppRoot(model: AppModel) {
    val dd = remember { DropdownState() }
    CompositionLocalProvider(LocalDropdown provides dd) {
        when {
            model.token == null -> LoginScreen(model)
            model.current == null -> HouseholdsScreen(model)
            else -> HouseholdScaffold(model)
        }
    }
}

@Composable
fun ErrorLine(model: AppModel) {
    model.formError?.let { TagText("form-error", it, color = Color(0xFFB00020)) }
}

@Composable
fun LoginScreen(model: AppModel) {
    var url by remember { mutableStateOf(model.serverUrl) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
        Text("Family Budget", style = MaterialTheme.typography.headlineSmall)
        Field("server-url", url, { url = it }, "Server URL")
        Field("auth-email", email, { email = it }, "Email")
        Field("auth-password", password, { password = it }, "Password", password = true)
        HRow {
            Btn("auth-login", "Log in") { model.login(url, email, password, false) }
            Btn("auth-register", "Register") { model.login(url, email, password, true) }
        }
        ErrorLine(model)
    }
}

@Composable
fun HouseholdsScreen(model: AppModel) {
    var name by remember { mutableStateOf("") }
    var currency by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
        HRow {
            Text("Households (${model.email})", style = MaterialTheme.typography.titleLarge)
            SmallBtn("auth-logout", "Log out") { model.logout() }
        }
        ErrorLine(model)
        for (h in model.households) {
            RowBox("household-row", onClick = { model.openHousehold(h) }) {
                Text(h.name)
                Text("${h.baseCurrency} · ${h.role}", fontSize = 12.sp, color = Color.Gray)
            }
        }
        Section("New household") {
            Field("household-name", name, { name = it }, "Name")
            Field("household-currency", currency, { currency = it }, "Base currency (default USD)")
            Btn("household-create", "Create") { model.createHousehold(name, currency.or("USD")) }
        }
    }
}

val NAV = listOf(
    "accounts" to "Accounts", "categories" to "Categories", "transactions" to "Transactions", "budgets" to "Budgets",
    "reports" to "Reports", "import" to "Import", "assistant" to "Assistant", "billing" to "Billing",
    "entities" to "Entities", "assets" to "Assets", "performance" to "Performance", "payables" to "Payables",
    "forecast" to "Forecast", "tax" to "Tax", "accounting" to "Accounting", "documents" to "Documents",
    "calendar" to "Calendar", "legal" to "Legal",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HouseholdScaffold(model: AppModel) {
    val h = model.current ?: return
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(4.dp)) {
        // Header (navigation + sync panel) on top of the single scrollable screen
        HRow {
            Text("${h.name} (${h.baseCurrency}, ${h.role})", style = MaterialTheme.typography.titleSmall)
        }
        HRow {
            Text("Sync:", fontSize = 12.sp)
            TagText("sync-status", model.syncStatus)
            Text("pending:", fontSize = 12.sp)
            TagText("sync-pending", model.pending.toString())
            SmallBtn("sync-now", "Sync now") { model.syncNow() }
        }
        model.conflict?.let { c ->
            HRow {
                Column(Modifier.weight(1f)) { TagText("sync-conflict", c, color = Color(0xFFE65100)) }
                SmallBtn("sync-conflict-dismiss", "Dismiss") { model.conflict = null }
            }
        }
        FlowRow(Modifier.fillMaxWidth()) {
            for ((key, title) in NAV) {
                NavItem("nav-$key", title, model.screen == key) {
                    model.formError = null
                    model.screen = key
                }
            }
            NavItem("nav-households", "Households", false) { model.backToHouseholds() }
        }
        model.paywall?.let { p ->
            HRow {
                Column(Modifier.weight(1f)) { TagText("paywall", p, color = Color(0xFF6A1B9A)) }
                SmallBtn("paywall-dismiss", "Close") { model.paywall = null }
            }
        }
        ErrorLine(model)
        Column(Modifier.fillMaxWidth()) {
            when (model.screen) {
                "accounts" -> AccountsScreen(model)
                "categories" -> CategoriesScreen(model)
                "transactions" -> TransactionsScreen(model)
                "budgets" -> BudgetsScreen(model)
                "reports" -> ReportsScreen(model)
                "import" -> ImportScreen(model)
                "assistant" -> AssistantScreen(model)
                "billing" -> BillingScreen(model)
                "entities" -> EntitiesScreen(model)
                "assets" -> AssetsScreen(model)
                "performance" -> PerformanceScreen(model)
                "payables" -> PayablesScreen(model)
                "forecast" -> ForecastScreen(model)
                "tax" -> TaxScreen(model)
                "accounting" -> AccountingScreen(model)
                "documents" -> DocumentsScreen(model)
                "calendar" -> CalendarScreen(model)
                "legal" -> LegalScreen(model)
            }
        }
    }
}

@Composable
fun NavItem(tag: String, title: String, selected: Boolean, onClick: () -> Unit) {
    Text(
        title, fontSize = 13.sp, color = if (selected) Color(0xFF3F51B5) else Color.DarkGray,
        modifier = Modifier.clickable(onClick = onClick).padding(horizontal = 6.dp, vertical = 5.dp).testTag(tag),
    )
}
