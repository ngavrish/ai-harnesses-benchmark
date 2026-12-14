package com.devbench.budget

import com.devbench.budget.data.Change
import com.devbench.budget.data.NetworkException
import com.devbench.budget.data.Op
import com.devbench.budget.data.OpResult
import com.devbench.budget.data.PullResponse
import com.devbench.budget.data.PushResponse
import com.devbench.budget.data.ResyncRequiredException
import com.devbench.budget.data.SyncEngine
import com.devbench.budget.data.SyncTransport
import com.devbench.budget.data.jobj
import com.devbench.budget.data.long
import com.devbench.budget.data.str
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** Minimal in-memory server implementing SPEC §8 push/pull semantics for a few entities. */
class FakeServer : SyncTransport {
    var online = true
    var seq = 0L
    val entities = LinkedHashMap<String, Pair<JsonObject, Boolean>>() // key type:id -> (data, deleted)
    val log = ArrayList<Change>()
    val seen = HashMap<String, OpResult>()
    var pushCalls = 0
    var resyncOnce = false
    var rejectCodeFor: ((Op) -> String?)? = null

    private fun record(type: String, id: String, data: JsonObject?, deleted: Boolean) {
        seq++
        log.removeAll { it.entity == type && it.id == id }
        log.add(Change(seq, type, id, deleted, data))
    }

    fun serverCreate(type: String, id: String, data: JsonObject) {
        val obj = JsonObject(data + mapOf("id" to kotlinx.serialization.json.JsonPrimitive(id), "version" to kotlinx.serialization.json.JsonPrimitive(1)))
        entities["$type:$id"] = obj to false
        record(type, id, obj, false)
    }

    override fun push(clientId: String, ops: List<Op>): PushResponse {
        if (!online) throw NetworkException(java.io.IOException("down"))
        pushCalls++
        val results = ops.map { op ->
            seen["$clientId:${op.opId}"] ?: apply(op).also { seen["$clientId:${op.opId}"] = it }
        }
        return PushResponse(results, seq)
    }

    private fun apply(op: Op): OpResult {
        val key = "${op.entity}:${op.id}"
        rejectCodeFor?.invoke(op)?.let { return OpResult(op.opId, "rejected", it, emptyList(), null) }
        val cur = entities[key]
        return when (op.action) {
            "create" -> {
                if (cur != null) return OpResult(op.opId, "rejected", "ID_TAKEN", emptyList(), null)
                serverCreate(op.entity, op.id, op.data!!)
                OpResult(op.opId, "applied", null, emptyList(), entities[key]!!.first)
            }
            "update" -> {
                if (cur == null || cur.second) return OpResult(op.opId, "rejected", "NOT_FOUND", emptyList(), null)
                val v = cur.first.long("version")!!
                val obj = JsonObject(cur.first + op.data!! + mapOf("version" to kotlinx.serialization.json.JsonPrimitive(v + 1)))
                entities[key] = obj to false
                record(op.entity, op.id, obj, false)
                OpResult(op.opId, "applied", null, emptyList(), obj)
            }
            else -> {
                if (cur == null || cur.second) return OpResult(op.opId, "applied", null, emptyList(), null)
                entities[key] = cur.first to true
                record(op.entity, op.id, null, true)
                OpResult(op.opId, "applied", null, emptyList(), null)
            }
        }
    }

    override fun pull(since: Long): PullResponse {
        if (!online) throw NetworkException(java.io.IOException("down"))
        if (resyncOnce && since > 0) { resyncOnce = false; throw ResyncRequiredException() }
        return PullResponse(seq, log.filter { it.seq > since })
    }
}

class SyncEngineTest {
    private fun acc(name: String) = jobj("name" to name, "currency" to "USD", "openingBalance" to 0)

    @Test
    fun offlineCreateIsVisibleAndQueued() {
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        assertEquals(1, e.pendingCount())
        assertEquals("Cash", e.list("account").single().str("name"))
    }

    @Test
    fun syncPushesThenPullsAndClearsQueue() {
        val s = FakeServer()
        s.serverCreate("category", "c9", jobj("name" to "Food", "kind" to "expense"))
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        val r = e.sync(s)
        assertEquals(0, e.pendingCount())
        assertEquals(1, r.pushed)
        assertTrue(r.conflicts.isEmpty())
        assertEquals(1L, e.get("account", "a1")!!.long("version"))
        assertEquals("Food", e.get("category", "c9")!!.str("name"))
        assertEquals(s.seq, e.cursor)
    }

    @Test
    fun offlineQueuePersistsAndSurvivesFailedSync() {
        val s = FakeServer().apply { online = false }
        var saved = ""
        val e = SyncEngine("c1") { saved = it }
        e.create("account", "a1", acc("Cash"))
        try { e.sync(s); fail() } catch (_: NetworkException) {}
        assertEquals(1, e.pendingCount())
        val restored = SyncEngine.fromJson(saved) {}
        assertEquals(1, restored.pendingCount())
        assertEquals("c1", restored.clientId)
        s.online = true
        restored.sync(s)
        assertEquals(0, restored.pendingCount())
        assertEquals("Cash", restored.get("account", "a1")!!.str("name"))
    }

    @Test
    fun updatesCoalesceIntoPendingCreate() {
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        e.update("account", "a1", jobj("name" to "Wallet"))
        assertEquals(1, e.pendingCount())
        assertEquals("Wallet", e.get("account", "a1")!!.str("name"))
        e.delete("account", "a1")
        assertEquals(0, e.pendingCount())
        assertNull(e.get("account", "a1"))
    }

    @Test
    fun updateAndDeleteAfterSyncUseBaseVersion() {
        val s = FakeServer()
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        e.sync(s)
        e.update("account", "a1", jobj("name" to "Wallet"))
        e.update("account", "a1", jobj("openingBalance" to 500))
        assertEquals(1, e.pendingCount())
        e.sync(s)
        val a = e.get("account", "a1")!!
        assertEquals("Wallet", a.str("name"))
        assertEquals(500L, a.long("openingBalance"))
        assertEquals(2L, a.long("version"))
        e.delete("account", "a1")
        e.sync(s)
        assertNull(e.get("account", "a1"))
        assertTrue(e.list("account").isEmpty())
    }

    @Test
    fun rejectedOpIsDroppedAndRolledBack() {
        val s = FakeServer()
        s.rejectCodeFor = { if (it.entity == "account") "PLAN_LIMIT" else null }
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        e.create("category", "k1", jobj("name" to "Food", "kind" to "expense"))
        val r = e.sync(s)
        assertEquals(0, e.pendingCount())
        assertNull(e.get("account", "a1"))
        assertEquals("Food", e.get("category", "k1")!!.str("name"))
        assertEquals(1, r.conflicts.size)
        assertEquals("PLAN_LIMIT", r.conflicts[0].second.code)
    }

    @Test
    fun otherClientChangesArriveOnPull() {
        val s = FakeServer()
        val e = SyncEngine("c1")
        e.sync(s)
        s.serverCreate("account", "b1", acc("Bank"))
        e.sync(s)
        assertEquals("Bank", e.get("account", "b1")!!.str("name"))
    }

    @Test
    fun resyncRequiredReloadsFromZero() {
        val s = FakeServer()
        val e = SyncEngine("c1")
        s.serverCreate("account", "b1", acc("Bank"))
        e.sync(s)
        s.serverCreate("account", "b2", acc("Other"))
        s.resyncOnce = true
        e.sync(s)
        assertEquals(2, e.list("account").size)
    }

    @Test
    fun listKeepsCreationOrder() {
        val e = SyncEngine("c1")
        e.create("account", "z", acc("Z"))
        e.create("account", "a", acc("A"))
        assertEquals(listOf("Z", "A"), e.list("account").map { it.str("name") })
        assertTrue(e.ordOf("account", "a") > e.ordOf("account", "z"))
    }

    @Test
    fun repeatedPushIsIdempotentViaOpIds() {
        val s = FakeServer()
        val e = SyncEngine("c1")
        e.create("account", "a1", acc("Cash"))
        // simulate: server applied but response lost
        val op = e.pendingOps().single()
        s.push("c1", listOf(op))
        e.sync(s)
        assertEquals(1, s.entities.size)
        assertEquals(0, e.pendingCount())
        assertEquals("Cash", e.get("account", "a1")!!.str("name"))
    }
}
