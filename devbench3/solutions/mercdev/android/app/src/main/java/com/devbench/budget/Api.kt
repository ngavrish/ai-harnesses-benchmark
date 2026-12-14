package com.devbench.budget

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.util.concurrent.TimeUnit

data class Session(val serverUrl: String, val token: String, val userId: String, val email: String) {
    fun toJson(): JSONObject = JSONObject().put("serverUrl", serverUrl).put("token", token).put("userId", userId).put("email", email)

    companion object {
        fun fromJson(o: JSONObject) = Session(o.getString("serverUrl"), o.getString("token"), o.getString("userId"), o.getString("email"))
    }
}

data class Household(val id: String, val name: String, val baseCurrency: String, val role: String) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("name", name).put("baseCurrency", baseCurrency).put("role", role)

    companion object {
        fun fromJson(o: JSONObject) = Household(o.getString("id"), o.getString("name"), o.getString("baseCurrency"), o.optString("role", "owner"))
    }
}

class ApiException(val code: String, message: String, val status: Int, val body: JSONObject?) : Exception(message)
class NetworkException : Exception("offline: server unreachable")

object Http {
    val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()
    private val json = "application/json".toMediaType()

    /** Performs a JSON request; returns JSONObject, JSONArray or null. */
    suspend fun call(serverUrl: String, token: String?, method: String, path: String, body: Any? = null): Any? = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url(serverUrl.trimEnd('/') + path)
        if (!token.isNullOrEmpty()) builder.header("Authorization", "Bearer $token")
        val payload = body?.toString()?.toRequestBody(json)
        builder.method(method, payload ?: if (method == "POST" || method == "PUT" || method == "PATCH") "{}".toRequestBody(json) else null)
        val response = try {
            client.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw NetworkException()
        } catch (e: IllegalArgumentException) {
            throw NetworkException()
        }
        response.use { r ->
            val text = r.body?.string().orEmpty()
            val parsed: Any? = if (text.isBlank()) null else try {
                JSONTokener(text).nextValue()
            } catch (e: Exception) {
                text
            }
            if (!r.isSuccessful) {
                val err = (parsed as? JSONObject)?.optJSONObject("error")
                val code = err?.optString("code") ?: "HTTP_${r.code}"
                throw ApiException(code, "$code: ${err?.optString("message") ?: "request failed"}", r.code, parsed as? JSONObject)
            }
            parsed
        }
    }
}

fun errorText(e: Throwable): String = when (e) {
    is ApiException -> e.message ?: e.code
    is NetworkException -> "offline: server unreachable"
    else -> e.message ?: e.toString()
}

fun isPlanError(e: Throwable) = e is ApiException && (e.code == "PLAN_LIMIT" || e.code == "PLAN_REQUIRED")
fun paywallText(code: String, limit: String?): String =
    if (code == "PLAN_REQUIRED") "Upgrade required: ${limit ?: "assistant"} is not available on your plan" else "Plan limit reached: ${limit ?: "limit"}"

object Money {
    fun fmt(cents: Long?): String {
        if (cents == null) return "—"
        val a = kotlin.math.abs(cents)
        return (if (cents < 0) "-" else "") + "${a / 100}.${(a % 100).toString().padStart(2, '0')}"
    }

    fun parse(s: String, allowNeg: Boolean = false): Long? {
        val m = Regex(if (allowNeg) "^(-)?(\\d+)(?:\\.(\\d{1,2}))?$" else "^()(\\d+)(?:\\.(\\d{1,2}))?$").find(s.trim()) ?: return null
        val v = m.groupValues[2].toLong() * 100 + (m.groupValues[3].padEnd(2, '0').toLongOrNull() ?: 0)
        return if (m.groupValues[1] == "-") -v else v
    }
}

fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }
