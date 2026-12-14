package com.devbench.budget.core

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** Entity types the offline core keeps locally (SPEC §8 subset used by the UI). */
val SYNC_ENTITIES = listOf("account", "category", "transaction", "budget")

/** Queued sync operation (SPEC §8 push). */
class Op(
    val opId: String,
    val entity: String,
    val action: String,
    val id: String,
    var baseVersion: Int?,
    var data: JSONObject?,
    var inFlight: Boolean = false,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("opId", opId).put("entity", entity).put("action", action).put("id", id)
        .put("baseVersion", baseVersion ?: JSONObject.NULL)
        .put("data", data ?: JSONObject.NULL)
        .put("inFlight", inFlight)

    /** Wire form for `POST H/sync`. */
    fun toWire(): JSONObject = JSONObject()
        .put("opId", opId).put("entity", entity).put("action", action).put("id", id)
        .put("baseVersion", baseVersion ?: JSONObject.NULL)
        .put("data", data ?: JSONObject.NULL)

    companion object {
        fun fromJson(o: JSONObject) = Op(
            o.getString("opId"), o.getString("entity"), o.getString("action"), o.getString("id"),
            if (o.isNull("baseVersion")) null else o.getInt("baseVersion"),
            o.optJSONObject("data"),
            o.optBoolean("inFlight", false),
        )
    }
}

class Rate(val currency: String, val date: String, val rate: String)

/** Persisted session/settings in SharedPreferences `budget`. */
class Prefs(context: Context) {
    private val p: SharedPreferences = context.getSharedPreferences("budget", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = p.getString("serverUrl", "") ?: ""
        set(v) = p.edit().putString("serverUrl", v).apply()
    var token: String?
        get() = p.getString("token", null)
        set(v) = p.edit().putString("token", v).apply()
    var email: String?
        get() = p.getString("email", null)
        set(v) = p.edit().putString("email", v).apply()
    var householdId: String?
        get() = p.getString("householdId", null)
        set(v) = p.edit().putString("householdId", v).apply()
    var householdsJson: String?
        get() = p.getString("households", null)
        set(v) = p.edit().putString("households", v).apply()

    /** Stable per-install sync client id. */
    val clientId: String
        get() {
            val existing = p.getString("clientId", null)
            if (existing != null) return existing
            val id = "android-" + UUID.randomUUID().toString()
            p.edit().putString("clientId", id).apply()
            return id
        }

    fun clearSession() {
        p.edit().remove("token").remove("email").remove("householdId").apply()
    }
}

/**
 * Local state of one household: last pulled server state + op queue.
 * Every access must hold the monitor of this object (`synchronized(data)`).
 */
class HouseholdData(val id: String) {
    var name: String = ""
    var baseCurrency: String = "USD"
    var role: String = "owner"
    var timezone: String = "UTC"
    var cursor: Long = 0
    val server: MutableMap<String, LinkedHashMap<String, JSONObject>> =
        SYNC_ENTITIES.associateWith { LinkedHashMap<String, JSONObject>() }.toMutableMap()
    val order: MutableMap<String, Long> = HashMap()
    var orderSeq: Long = 0
    var rates: List<Rate> = emptyList()
    val queue: MutableList<Op> = ArrayList()
    var nextOpSeq: Long = 0

    /** Last server-computed budget values (`GET H/budgets?month=`), keyed by budget id. */
    val serverBudgets: MutableMap<String, JSONObject> = HashMap()

    fun map(entity: String): LinkedHashMap<String, JSONObject> = server.getOrPut(entity) { LinkedHashMap() }

    fun touchOrder(id: String) {
        if (!order.containsKey(id)) order[id] = ++orderSeq
    }

    fun newOpId(): String {
        nextOpSeq++
        return UUID.randomUUID().toString()
    }

    fun clearServer() {
        server.values.forEach { it.clear() }
        cursor = 0
    }

    fun toJson(): JSONObject {
        val srv = JSONObject()
        for ((e, m) in server) {
            val o = JSONObject()
            for ((k, v) in m) o.put(k, v)
            srv.put(e, o)
        }
        val ord = JSONObject()
        for ((k, v) in order) ord.put(k, v)
        val r = JSONArray()
        for (x in rates) r.put(JSONObject().put("currency", x.currency).put("date", x.date).put("rate", x.rate))
        val q = JSONArray()
        for (op in queue) q.put(op.toJson())
        val sb = JSONObject()
        for ((k, v) in serverBudgets) sb.put(k, v)
        return JSONObject()
            .put("id", id).put("name", name).put("baseCurrency", baseCurrency).put("role", role).put("timezone", timezone)
            .put("cursor", cursor).put("server", srv).put("order", ord).put("orderSeq", orderSeq)
            .put("rates", r).put("queue", q).put("nextOpSeq", nextOpSeq).put("serverBudgets", sb)
    }

    companion object {
        fun fromJson(o: JSONObject): HouseholdData {
            val d = HouseholdData(o.getString("id"))
            d.name = o.optString("name", "")
            d.baseCurrency = o.optString("baseCurrency", "USD")
            d.role = o.optString("role", "owner")
            d.timezone = o.optString("timezone", "UTC")
            d.cursor = o.optLong("cursor", 0)
            val srv = o.optJSONObject("server") ?: JSONObject()
            for (e in srv.keys()) {
                val m = d.map(e)
                val eo = srv.getJSONObject(e)
                for (k in eo.keys()) m[k] = eo.getJSONObject(k)
            }
            val ord = o.optJSONObject("order") ?: JSONObject()
            for (k in ord.keys()) d.order[k] = ord.getLong(k)
            d.orderSeq = o.optLong("orderSeq", 0)
            val r = o.optJSONArray("rates") ?: JSONArray()
            d.rates = (0 until r.length()).map { val x = r.getJSONObject(it); Rate(x.getString("currency"), x.getString("date"), x.getString("rate")) }
            val q = o.optJSONArray("queue") ?: JSONArray()
            for (i in 0 until q.length()) d.queue.add(Op.fromJson(q.getJSONObject(i)))
            d.nextOpSeq = o.optLong("nextOpSeq", 0)
            val sb = o.optJSONObject("serverBudgets") ?: JSONObject()
            for (k in sb.keys()) d.serverBudgets[k] = sb.getJSONObject(k)
            return d
        }
    }
}

/** File persistence for household data (filesDir/hh-<id>.json). */
class Store(private val dir: File) {
    constructor(context: Context) : this(context.filesDir)

    private fun file(id: String) = File(dir, "hh-" + id.replace(Regex("[^A-Za-z0-9_-]"), "_") + ".json")

    fun load(id: String): HouseholdData {
        val f = file(id)
        if (f.exists()) {
            try {
                return HouseholdData.fromJson(JSONObject(f.readText()))
            } catch (_: Exception) {
            }
        }
        return HouseholdData(id)
    }

    fun save(data: HouseholdData) {
        val text = synchronized(data) { data.toJson().toString() }
        synchronized(this) {
            dir.mkdirs()
            val f = file(data.id)
            val tmp = File(dir, f.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) {
                f.writeText(text)
                tmp.delete()
            }
        }
    }
}

/** Op queue coalescing (SPEC §8 client side). Caller holds the data lock. */
object Queue {
    private fun copy(o: JSONObject): JSONObject = JSONObject(o.toString())

    /** Current server version of an entity (1 when only created locally). */
    private fun baseVersionOf(data: HouseholdData, entity: String, id: String): Int =
        data.map(entity)[id]?.optInt("version", 1) ?: 1

    fun create(data: HouseholdData, entity: String, id: String, fields: JSONObject) {
        data.touchOrder(id)
        data.queue.add(Op(data.newOpId(), entity, "create", id, null, copy(fields)))
    }

    fun update(data: HouseholdData, entity: String, id: String, patch: JSONObject) {
        if (patch.length() == 0) return
        val last = data.queue.lastOrNull { it.entity == entity && it.id == id }
        if (last != null && !last.inFlight && (last.action == "create" || last.action == "update")) {
            val d = last.data ?: JSONObject().also { last.data = it }
            for (k in patch.keys()) d.put(k, patch.get(k))
            return
        }
        data.queue.add(Op(data.newOpId(), entity, "update", id, pendingBase(data, entity, id), copy(patch)))
    }

    /** Behind an in-flight op of the same entity the base is unknown until that op's result lands (resolved at push). */
    private fun pendingBase(data: HouseholdData, entity: String, id: String): Int? =
        if (data.queue.any { it.entity == entity && it.id == id && it.inFlight }) null else baseVersionOf(data, entity, id)

    /** At push time: fill unresolved baseVersions from the current server state. */
    fun resolveBaseVersions(data: HouseholdData, ops: List<Op>) {
        for (op in ops) {
            if (op.baseVersion == null && op.action != "create") op.baseVersion = baseVersionOf(data, op.entity, op.id)
        }
    }

    /** After a failed push: merge each update into the preceding non-in-flight create/update of the same entity. */
    fun compact(data: HouseholdData) {
        val out = ArrayList<Op>()
        for (op in data.queue) {
            val prev = out.lastOrNull { it.entity == op.entity && it.id == op.id }
            if (op.action == "update" && !op.inFlight && prev != null && !prev.inFlight &&
                (prev.action == "create" || prev.action == "update")
            ) {
                val d = prev.data ?: JSONObject().also { prev.data = it }
                op.data?.let { patch -> for (k in patch.keys()) d.put(k, patch.get(k)) }
                continue
            }
            out.add(op)
        }
        data.queue.clear()
        data.queue.addAll(out)
    }

    fun delete(data: HouseholdData, entity: String, id: String) {
        data.queue.removeAll { it.entity == entity && it.id == id && !it.inFlight }
        val stillInFlight = data.queue.any { it.entity == entity && it.id == id }
        if (stillInFlight || data.map(entity).containsKey(id)) {
            data.queue.add(Op(data.newOpId(), entity, "delete", id, pendingBase(data, entity, id), null))
        }
    }
}
