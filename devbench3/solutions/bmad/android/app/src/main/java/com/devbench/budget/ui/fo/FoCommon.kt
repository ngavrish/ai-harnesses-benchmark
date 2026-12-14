package com.devbench.budget.ui.fo

import com.devbench.budget.AppState
import com.devbench.budget.core.ApiException
import com.devbench.budget.core.Money
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneId

/** JSON array → list of objects. */
internal fun JSONArray?.objs(): List<JSONObject> {
    if (this == null) return emptyList()
    return (0 until length()).mapNotNull { optJSONObject(it) }
}

/** JSON array → list of strings. */
internal fun JSONArray?.strs(): List<String> {
    if (this == null) return emptyList()
    return (0 until length()).map { optString(it) }
}

/** Nullable string field (`null`/missing → null). */
internal fun JSONObject.s(key: String): String? = if (isNull(key)) null else optString(key)

/** Money field formatted, `null` → `—`. */
internal fun JSONObject.money(key: String): String = if (isNull(key)) "—" else Money.format(optLong(key))

/** Raw value or `—` when null. */
internal fun JSONObject.raw(key: String): String = if (isNull(key)) "—" else opt(key).toString()

internal fun JSONObject.id(): String = optString("id")

/** Today's date in the household time zone. */
internal fun today(state: AppState): String {
    val zone = try {
        ZoneId.of(state.householdTimezone)
    } catch (_: Exception) {
        ZoneId.of("UTC")
    }
    return LocalDate.now(zone).toString()
}

private val DATE_RE = Regex("^\\d{4}-\\d{2}-\\d{2}$")

internal fun isDate(s: String): Boolean {
    if (!DATE_RE.matches(s)) return false
    return try {
        LocalDate.parse(s)
        true
    } catch (_: Exception) {
        false
    }
}

/** Parses an integer; empty → [empty] (null = required). */
internal fun intOf(text: String, empty: Long? = null): Long? {
    val t = text.trim()
    if (t.isEmpty()) return empty
    return t.toLongOrNull()
}

/** Sum of percent strings, without trailing zeros. */
internal fun sumPercents(values: List<String>): String {
    var sum = BigDecimal.ZERO
    for (v in values) {
        try {
            sum = sum.add(BigDecimal(v))
        } catch (_: Exception) {
        }
    }
    val st = sum.stripTrailingZeros()
    return if (st.scale() < 0) st.setScale(0).toPlainString() else st.toPlainString()
}

internal fun validation(msg: String) = ApiException("VALIDATION", 400, null, msg)

/** Swallows errors (silent background loads). */
internal inline fun <T> quiet(block: () -> T): T? = try {
    block()
} catch (_: Exception) {
    null
}

internal fun jnull(v: Any?): Any = v ?: JSONObject.NULL
