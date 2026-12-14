package com.devbench.budget

import androidx.test.ext.junit.runners.AndroidJUnit4
import com.devbench.budget.core.Api
import com.devbench.budget.core.HouseholdData
import com.devbench.budget.core.LocalView
import com.devbench.budget.core.Queue
import com.devbench.budget.core.Store
import com.devbench.budget.core.SyncEngine
import com.devbench.budget.core.SyncListener
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.nio.file.Files

@RunWith(AndroidJUnit4::class)
class SyncEngineTest {
    private lateinit var server: FakeServer
    private lateinit var data: HouseholdData
    private lateinit var engine: SyncEngine
    private val events = Listener()

    class Listener : SyncListener {
        var online: Boolean? = null
        var conflict: String? = null
        var paywall: String? = null
        override fun onDataChanged() {}
        override fun onStatus(online: Boolean) {
            this.online = online
        }
        override fun onConflict(text: String) {
            conflict = text
        }
        override fun onPaywall(text: String) {
            paywall = text
        }
    }

    @Before
    fun setUp() {
        server = FakeServer().start()
        server.households["h1"] = JSONObject().put("id", "h1").put("name", "Home").put("baseCurrency", "USD").put("role", "owner")
        data = HouseholdData("h1")
        engine = SyncEngine(data, Store(Files.createTempDirectory("s").toFile()), "client-1", { Api(server.url, "tok") }, events)
    }

    @After
    fun tearDown() = server.shutdown()

    private fun account(id: String, name: String) = JSONObject().put("name", name).put("currency", "USD").put("openingBalance", 100)

    @Test
    fun pushAppliedThenPull() = runBlocking {
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        Queue.create(data, "category", "c1", JSONObject().put("name", "Food").put("kind", "expense"))
        assertTrue(engine.sync())
        assertEquals(1, server.syncBodies.size)
        val body = server.syncBodies[0]
        assertEquals("client-1", body.getString("clientId"))
        val ops = body.getJSONArray("ops")
        assertEquals(2, ops.length())
        assertTrue(ops.getJSONObject(0).getString("opId") != ops.getJSONObject(1).getString("opId"))
        assertEquals(0, data.queue.size)
        assertEquals(2L, data.cursor)
        assertEquals(true, events.online)
        assertNull(events.conflict)
        assertTrue(server.paths.indexOfFirst { it.startsWith("POST /api/households/h1/sync") } <
            server.paths.indexOfFirst { it.startsWith("GET /api/households/h1/changes?since=0") })

        // changes of another member arrive with the next pull
        server.put("account", JSONObject().put("id", "a2").put("name", "Card").put("currency", "USD").put("openingBalance", 0))
        assertTrue(engine.sync())
        assertEquals(listOf("Cash", "Card"), LocalView.build(data).accounts.map { it.getString("name") })
        assertTrue(server.paths.any { it == "GET /api/households/h1/changes?since=2" })
    }

    @Test
    fun rejectedIsRolledBackAndReported() = runBlocking {
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        engine.sync()
        Queue.update(data, "account", "a1", JSONObject().put("name", "Renamed"))
        assertEquals("Renamed", LocalView.build(data).accountById["a1"]!!.getString("name"))
        server.syncHook = { op ->
            JSONObject().put("opId", op.getString("opId")).put("status", "rejected").put("code", "VALIDATION")
                .put("entity", server.map("account")["a1"])
        }
        engine.sync()
        assertEquals(0, data.queue.size)
        assertEquals("Cash", LocalView.build(data).accountById["a1"]!!.getString("name"))
        assertNotNull(events.conflict)
        assertTrue(events.conflict!!.contains("rejected VALIDATION"))
        assertNull(events.paywall)
    }

    @Test
    fun mergedIsReported() = runBlocking {
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        engine.sync()
        Queue.update(data, "account", "a1", JSONObject().put("name", "Mine"))
        server.syncHook = { op ->
            JSONObject().put("opId", op.getString("opId")).put("status", "merged").put("conflicts", org.json.JSONArray().put("name"))
                .put("entity", JSONObject(server.map("account")["a1"].toString()).put("name", "Theirs").put("version", 3))
        }
        engine.sync()
        assertEquals("Theirs", LocalView.build(data).accountById["a1"]!!.getString("name"))
        assertTrue(events.conflict!!.contains("merged"))
    }

    @Test
    fun planLimitShowsPaywall() = runBlocking {
        server.accountLimit = 1
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        Queue.create(data, "account", "a2", account("a2", "Card"))
        engine.sync()
        assertEquals(listOf("a1"), LocalView.build(data).accounts.map { it.getString("id") })
        assertNotNull(events.paywall)
        assertTrue(events.paywall!!.contains("accounts"))
        assertTrue(events.conflict!!.contains("PLAN_LIMIT"))
    }

    @Test
    fun resyncRequiredReloadsEverything() = runBlocking {
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        engine.sync()
        // stale local entity that the server no longer reports
        data.map("account")["ghost"] = JSONObject().put("id", "ghost").put("name", "Ghost").put("currency", "USD").put("openingBalance", 0).put("version", 1)
        server.resyncOnce = true
        assertTrue(engine.sync())
        assertEquals(listOf("a1"), LocalView.build(data).accounts.map { it.getString("id") })
        assertTrue(server.paths.any { it.endsWith("/changes?since=0") })
    }

    @Test
    fun offlineKeepsQueue() = runBlocking {
        server.down = true
        Queue.create(data, "account", "a1", account("a1", "Cash"))
        assertFalse(engine.sync())
        assertEquals(1, data.queue.size)
        assertFalse(data.queue[0].inFlight)
        assertEquals(false, events.online)
        server.down = false
        assertTrue(engine.sync())
        assertEquals(0, data.queue.size)
        assertEquals(true, events.online)
    }

    private fun waitUntil(timeoutMs: Long, cond: () -> Boolean) {
        val end = System.currentTimeMillis() + timeoutMs
        while (!cond()) {
            if (System.currentTimeMillis() > end) throw AssertionError("condition not met in $timeoutMs ms")
            Thread.sleep(50)
        }
    }

    @Test
    fun liveReconnectsAfterServerCloseAndStillPulls() {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        try {
            engine.start(scope)
            waitUntil(5_000) { server.sockets.size == 1 }
            val first = server.sockets[0]
            server.closeSockets()
            waitUntil(5_000) { server.sockets.size == 1 && server.sockets[0] !== first }
            server.put("account", JSONObject().put("id", "x1").put("name", "Live").put("currency", "USD").put("openingBalance", 0))
            server.notifyChanges()
            waitUntil(5_000) { synchronized(data) { data.map("account").containsKey("x1") } }
        } finally {
            engine.stop()
            scope.cancel()
        }
    }
}
