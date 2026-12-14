package com.devbench.budget.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devbench.budget.AppState
import com.devbench.budget.data.str

@Composable
fun App(s: AppState) {
    MaterialTheme {
        Surface(Modifier.fillMaxSize()) {
            when {
                s.token == null -> LoginScreen(s)
                s.current == null -> HouseholdsScreen(s)
                else -> HouseholdShell(s)
            }
        }
    }
}

@Composable
fun Messages(s: AppState) {
    s.formError?.takeIf { it.isNotBlank() }?.let {
        Text(it, color = Color(0xFFB00020), modifier = Modifier.fillMaxWidth().testTag("form-error").padding(4.dp))
    }
    s.paywall?.let {
        Column(Modifier.fillMaxWidth().background(Color(0xFFFFF3CD)).padding(6.dp)) {
            Text(it, modifier = Modifier.testTag("paywall"))
            Line {
                SmallBtn("paywall-billing", "Plans") { s.paywall = null; s.screen = "billing" }
                SmallBtn("paywall-dismiss", "Close") { s.paywall = null }
            }
        }
    }
}

@Composable
fun LoginScreen(s: AppState) {
    var mail by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Title("Family Budget — sign in")
        Field("server-url", "Server URL", s.serverUrl, { s.serverUrl = it }, placeholder = "http://127.0.0.1:8080")
        Field("auth-email", "Email", mail, { mail = it })
        Field("auth-password", "Password", password, { password = it })
        Spacer(Modifier.height(8.dp))
        Line {
            Btn("auth-login", "Log in") { s.auth(false, mail.trim(), password) }
            Btn("auth-register", "Register") { s.auth(true, mail.trim(), password) }
        }
        Messages(s)
    }
}

@Composable
fun HouseholdsScreen(s: AppState) {
    var name by rememberSaveable { mutableStateOf("") }
    var currency by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(Unit) { s.refreshMe() }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Line {
            Title("Budgets")
            Text(s.email, fontSize = 12.sp)
            Btn("auth-logout", "Log out") { s.logout() }
        }
        Messages(s)
        s.households.forEach { h ->
            ItemRow("household-row", onClick = { s.openHousehold(h) }) {
                Text(h.str("name") ?: "")
                Text("${h.str("baseCurrency") ?: ""} · ${h.str("role") ?: ""}", fontSize = 12.sp, color = Color.Gray)
            }
        }
        Title("New budget")
        Field("household-name", "Budget name", name, { name = it })
        Field("household-currency", "Base currency", currency, { currency = it }, placeholder = "USD")
        Btn("household-create", "Create budget") { s.createHousehold(name, currency.trim().ifEmpty { "USD" }.uppercase()) }
    }
}

private val NAV = listOf(
    "accounts" to "Accounts", "categories" to "Categories", "transactions" to "Transactions",
    "budgets" to "Budgets", "reports" to "Reports", "import" to "Import", "assistant" to "Assistant",
    "billing" to "Billing",
    "entities" to "Entities", "assets" to "Assets", "performance" to "Performance", "payables" to "Payables",
    "forecast" to "Forecast", "tax" to "Tax", "accounting" to "Accounting", "documents" to "Documents",
    "calendar" to "Calendar", "legal" to "Legal",
)

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun HouseholdShell(s: AppState) {
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
    val topMax = maxHeight * 0.45f
    Column(Modifier.fillMaxSize()) {
        // Top panel: sync bar + navigation. Wrapped in a scroll container so performScrollTo works.
        Column(Modifier.fillMaxWidth().heightIn(max = topMax).verticalScroll(rememberScrollState()).padding(horizontal = 6.dp)) {
            Line {
                Text(s.current?.str("name") ?: "", fontSize = 14.sp, modifier = Modifier.weight(1f))
                Text(if (s.online) "online" else "offline", modifier = Modifier.testTag("sync-status"))
                Text("pending:", fontSize = 12.sp)
                Text(s.pending.toString(), modifier = Modifier.testTag("sync-pending"))
                SmallBtn("sync-now", "Sync") { s.requestSync() }
            }
            s.conflict?.let {
                Line {
                    Text(it, modifier = Modifier.weight(1f).testTag("sync-conflict"), color = Color(0xFF8A6D00), fontSize = 13.sp)
                    SmallBtn("sync-conflict-dismiss", "OK") { s.conflict = null }
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                NAV.forEach { (key, label) ->
                    TextButton(
                        onClick = { s.screen = key; s.formError = null },
                        modifier = Modifier.testTag("nav-$key"),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp, vertical = 0.dp),
                    ) { Text(label, fontSize = 13.sp, color = if (s.screen == key) Color.Black else Color(0xFF1565C0)) }
                }
                TextButton(
                    onClick = { s.leaveHousehold() },
                    modifier = Modifier.testTag("nav-households"),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp, vertical = 0.dp),
                ) { Text("Budgets list", fontSize = 13.sp) }
            }
            Messages(s)
        }
        val scroll = remember(s.screen) { androidx.compose.foundation.ScrollState(0) }
        Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(scroll).padding(horizontal = 10.dp)) {
            when (s.screen) {
                "accounts" -> AccountsScreen(s)
                "categories" -> CategoriesScreen(s)
                "transactions" -> TransactionsScreen(s)
                "budgets" -> BudgetsScreen(s)
                "reports" -> ReportsScreen(s)
                "import" -> ImportScreen(s)
                "assistant" -> AssistantScreen(s)
                "billing" -> BillingScreen(s)
                else -> FamilyOfficeScreen(s, s.screen)
            }
            Spacer(Modifier.height(80.dp))
        }
    }
    }
}
