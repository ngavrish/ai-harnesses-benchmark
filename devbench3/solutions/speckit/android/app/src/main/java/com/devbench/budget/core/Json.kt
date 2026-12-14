package com.devbench.budget.core

import org.json.JSONArray
import org.json.JSONObject

fun JSONObject.str(key: String): String? = if (!has(key) || isNull(key)) null else get(key).toString()
fun JSONObject.lng(key: String): Long? = if (!has(key) || isNull(key)) null else when (val v = get(key)) {
    is Number -> v.toLong()
    is String -> v.toLongOrNull()
    else -> null
}
fun JSONObject.bool(key: String): Boolean = optBoolean(key, false)
fun JSONObject.copy(): JSONObject = JSONObject(toString())

fun JSONArray?.objects(): List<JSONObject> {
    if (this == null) return emptyList()
    val out = ArrayList<JSONObject>(length())
    for (i in 0 until length()) optJSONObject(i)?.let { out.add(it) }
    return out
}

fun JSONArray?.strings(): List<String> {
    if (this == null) return emptyList()
    return (0 until length()).map { get(it).toString() }
}

fun jsonOf(vararg pairs: Pair<String, Any?>): JSONObject {
    val o = JSONObject()
    for ((k, v) in pairs) o.put(k, v ?: JSONObject.NULL)
    return o
}

fun jsonArray(items: List<Any?>): JSONArray {
    val a = JSONArray()
    items.forEach { a.put(it ?: JSONObject.NULL) }
    return a
}
