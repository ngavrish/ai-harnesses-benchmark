package com.devbench.budget

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.filter
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.rules.ActivityScenarioRule
import com.devbench.budget.data.Api
import com.devbench.budget.data.jobj
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import java.util.UUID

/** Helpers for the real-server E2E tests (enabled with FB_SERVER_URL; mocks: FB_MOCK_URL). */
class E2e(val rule: AndroidComposeTestRule<ActivityScenarioRule<MainActivity>, MainActivity>) {
    val url: String = System.getenv("FB_SERVER_URL") ?: ""
    val mockUrl: String? = System.getenv("FB_MOCK_URL")

    fun tag(t: String): SemanticsNodeInteraction = rule.onNodeWithTag(t, useUnmergedTree = true)
    fun count(t: String) = rule.onAllNodesWithTag(t, true).fetchSemanticsNodes().size
    fun exists(t: String) = count(t) > 0
    fun texts(t: String): List<String> = rule.onAllNodesWithTag(t, true).fetchSemanticsNodes().map { n ->
        n.config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString("") { it.text }
            ?: n.config.getOrElseNullable(SemanticsProperties.EditableText) { null }?.text ?: ""
    }
    fun text(t: String) = texts(t).firstOrNull() ?: ""
    fun rowWith(t: String, text: String) = rule.onAllNodesWithTag(t, true).filter(hasAnyDescendant(hasText(text, substring = true))).fetchSemanticsNodes().isNotEmpty()
    fun waitTag(t: String, ms: Long = 10_000) = rule.waitUntil(ms) { exists(t) }
    fun waitRow(t: String, text: String, ms: Long = 10_000) = rule.waitUntil(ms) { rowWith(t, text) }
    fun waitText(t: String, text: String, ms: Long = 10_000) = rule.waitUntil(ms) { texts(t).any { it == text } }
    fun waitContains(t: String, text: String, ms: Long = 10_000) = rule.waitUntil(ms) { texts(t).any { it.contains(text) } }

    fun type(t: String, v: String) {
        tag(t).performScrollTo().performTextClearance()
        tag(t).performTextInput(v)
    }
    fun click(t: String) { tag(t).performScrollTo().performClick() }
    fun choose(t: String, option: String, optionTag: String = "$t-option") {
        click(t)
        rule.onAllNodesWithTag(optionTag, true).filter(hasText(option)).onFirst().performScrollTo().performClick()
    }
    fun nav(screen: String) = click("nav-$screen")

    val email = "e2e${UUID.randomUUID().toString().take(10)}@test.dev"
    val password = "password123"

    fun registerUi(serverUrl: String = url, mail: String = email) {
        waitTag("server-url")
        type("server-url", serverUrl)
        type("auth-email", mail)
        type("auth-password", password)
        click("auth-register")
        waitTag("household-create", 15_000)
    }

    fun loginUi(serverUrl: String, mail: String) {
        waitTag("server-url")
        type("server-url", serverUrl)
        type("auth-email", mail)
        type("auth-password", password)
        click("auth-login")
        waitTag("household-create", 15_000)
    }

    fun createHouseholdUi(name: String = "Home", currency: String = "USD") {
        type("household-name", name)
        type("household-currency", currency)
        click("household-create")
        waitTag("nav-accounts", 15_000)
    }

    fun waitSynced(ms: Long = 15_000) = rule.waitUntil(ms) { text("sync-pending") == "0" && text("sync-status") == "online" }

    // ---- direct HTTP ----
    fun apiFor(mail: String): Api {
        val t = (Api({ url }, { null }).call("POST", "/api/auth/login", jobj("email" to mail, "password" to password)) as JsonObject).str("token")
        return Api({ url }, { t })
    }
    fun register(mail: String): Api {
        val t = (Api({ url }, { null }).call("POST", "/api/auth/register", jobj("email" to mail, "password" to password)) as JsonObject).str("token")
        return Api({ url }, { t })
    }
    fun hidOf(api: Api): String = ((api.call("GET", "/api/me") as JsonObject)["households"] as JsonArray).first().let { (it as JsonObject).str("id")!! }
    fun list(api: Api, hid: String, path: String): List<JsonObject> = (api.call("GET", "/api/households/$hid$path") as JsonArray).map { it as JsonObject }
    fun activate(hid: String, plan: String = "plus") {
        Api({ mockUrl!! }, { null }).call("POST", "/_test/activate", jobj("hid" to hid, "plan" to plan))
    }
    fun call(api: Api, method: String, path: String, body: JsonElement? = null) = api.call(method, path, body)
}

/** A TCP proxy that can be switched off to simulate losing the network. */
class Proxy(private val targetPort: Int) {
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    val port: Int get() = server.localPort
    private val sockets = Collections.synchronizedList(ArrayList<Socket>())
    @Volatile var up = true
        private set
    private var listener: ServerSocket? = server

    init { acceptLoop(server) }

    private fun acceptLoop(ss: ServerSocket) {
        Thread {
            while (!ss.isClosed) {
                val c = try { ss.accept() } catch (_: Exception) { break }
                try {
                    val t = Socket("127.0.0.1", targetPort)
                    sockets.add(c); sockets.add(t)
                    pipe(c.getInputStream(), t.getOutputStream(), c, t)
                    pipe(t.getInputStream(), c.getOutputStream(), c, t)
                } catch (_: Exception) { runCatching { c.close() } }
            }
        }.apply { isDaemon = true }.start()
    }

    private fun pipe(i: InputStream, o: OutputStream, a: Socket, b: Socket) {
        Thread {
            val buf = ByteArray(16384)
            try {
                while (true) { val n = i.read(buf); if (n < 0) break; o.write(buf, 0, n); o.flush() }
            } catch (_: Exception) {
            } finally { runCatching { a.close() }; runCatching { b.close() } }
        }.apply { isDaemon = true }.start()
    }

    fun down() {
        up = false
        runCatching { listener?.close() }
        listener = null
        synchronized(sockets) { sockets.forEach { runCatching { it.close() } }; sockets.clear() }
    }

    fun upAgain() {
        val ss = ServerSocket()
        ss.reuseAddress = true
        ss.bind(java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), port))
        listener = ss
        up = true
        acceptLoop(ss)
    }

    fun close() = down()
}
