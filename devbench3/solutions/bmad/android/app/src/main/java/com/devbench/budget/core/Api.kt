package com.devbench.budget.core

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Error from the server (`{"error":{code,message}}`) or a network failure (code `NETWORK`). */
class ApiException(
    val code: String,
    val status: Int,
    val body: JSONObject?,
    message: String,
) : Exception(message) {
    val isNetwork: Boolean get() = code == "NETWORK"

    /** Text for `form-error`. */
    fun display(): String = if (isNetwork) "NETWORK: network error, server unreachable ($message)" else "$code: $message"

    /** Name of the plan limit (`accounts`, `members`, …) for PLAN_* errors. */
    val limit: String? get() = body?.optJSONObject("error")?.optString("limit")?.takeIf { it.isNotEmpty() }
}

/** Thin JSON client over OkHttp. All calls are blocking — call from a background dispatcher. */
class Api(baseUrl: String, val token: String?) {
    val base: String = baseUrl.trim().trimEnd('/')

    companion object {
        val client: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .connectTimeout(5, TimeUnit.SECONDS)
                .readTimeout(90, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .retryOnConnectionFailure(false)
                .build()
        }
        val wsClient: OkHttpClient by lazy {
            client.newBuilder().readTimeout(0, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build()
        }
        private val JSON = "application/json; charset=utf-8".toMediaType()

        fun enc(s: String): String = java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")
    }

    private fun builder(path: String): Request.Builder {
        val b = Request.Builder().url(base + path)
        if (token != null) b.header("Authorization", "Bearer $token")
        return b
    }

    private fun bodyOf(body: Any?): okhttp3.RequestBody? = when (body) {
        null -> null
        is JSONObject, is JSONArray -> body.toString().toRequestBody(JSON)
        else -> body.toString().toRequestBody(JSON)
    }

    private fun execute(req: Request): Response = try {
        client.newCall(req).execute()
    } catch (e: IOException) {
        throw ApiException("NETWORK", 0, null, e.message ?: e.javaClass.simpleName)
    } catch (e: IllegalArgumentException) {
        throw ApiException("NETWORK", 0, null, "bad server url")
    }

    private fun parseError(status: Int, text: String): ApiException {
        val obj = try {
            JSONTokener(text).nextValue() as? JSONObject
        } catch (_: Exception) {
            null
        }
        val err = obj?.optJSONObject("error")
        val code = err?.optString("code")?.takeIf { it.isNotEmpty() } ?: "HTTP_$status"
        val msg = err?.optString("message")?.takeIf { it.isNotEmpty() } ?: "HTTP $status"
        return ApiException(code, status, obj, msg)
    }

    fun request(method: String, path: String, body: Any? = null): Any? {
        val rb = bodyOf(body) ?: if (method == "POST" || method == "PUT" || method == "PATCH") "{}".toRequestBody(JSON) else null
        val req = builder(path).method(method, rb).header("Accept", "application/json").build()
        execute(req).use { resp ->
            val text = try {
                resp.body?.string() ?: ""
            } catch (e: IOException) {
                throw ApiException("NETWORK", 0, null, e.message ?: "read failed")
            }
            if (!resp.isSuccessful) throw parseError(resp.code, text)
            if (text.isBlank()) return null
            return try {
                JSONTokener(text).nextValue()
            } catch (_: Exception) {
                text
            }
        }
    }

    fun get(path: String): Any? = request("GET", path)
    fun post(path: String, body: Any? = JSONObject()): Any? = request("POST", path, body)
    fun put(path: String, body: Any? = JSONObject()): Any? = request("PUT", path, body)
    fun patch(path: String, body: Any? = JSONObject()): Any? = request("PATCH", path, body)
    fun delete(path: String): Any? = request("DELETE", path)

    fun getObj(path: String): JSONObject = get(path) as? JSONObject ?: JSONObject()
    fun getArr(path: String): JSONArray = get(path) as? JSONArray ?: JSONArray()
    fun postObj(path: String, body: Any? = JSONObject()): JSONObject = post(path, body) as? JSONObject ?: JSONObject()

    /** Raw bytes download (documents, FEC). */
    fun getBytes(path: String): ByteArray {
        val req = builder(path).get().build()
        execute(req).use { resp ->
            val bytes = try {
                resp.body?.bytes() ?: ByteArray(0)
            } catch (e: IOException) {
                throw ApiException("NETWORK", 0, null, e.message ?: "read failed")
            }
            if (!resp.isSuccessful) throw parseError(resp.code, String(bytes, Charsets.UTF_8))
            return bytes
        }
    }

    /**
     * POST with `Accept: text/event-stream`. Calls [onEvent] for every SSE event.
     * If the server answers with plain JSON instead, returns the parsed object.
     */
    fun postSse(path: String, body: JSONObject, onEvent: (String, JSONObject) -> Unit): JSONObject? {
        val req = builder(path).post(body.toString().toRequestBody(JSON)).header("Accept", "text/event-stream").build()
        execute(req).use { resp ->
            if (!resp.isSuccessful) throw parseError(resp.code, resp.body?.string() ?: "")
            val ct = resp.header("Content-Type") ?: ""
            val source = resp.body?.source() ?: return null
            try {
                if (!ct.contains("event-stream")) {
                    val text = source.readUtf8()
                    return JSONTokener(text).nextValue() as? JSONObject
                }
                var event = "message"
                val data = StringBuilder()
                while (true) {
                    val line = source.readUtf8Line() ?: break
                    if (line.isEmpty()) {
                        if (data.isNotEmpty()) {
                            val obj = try {
                                JSONObject(data.toString())
                            } catch (_: Exception) {
                                JSONObject().put("raw", data.toString())
                            }
                            onEvent(event, obj)
                        }
                        event = "message"
                        data.setLength(0)
                        continue
                    }
                    when {
                        line.startsWith(":") -> Unit
                        line.startsWith("event:") -> event = line.substring(6).trim()
                        line.startsWith("data:") -> {
                            if (data.isNotEmpty()) data.append('\n')
                            data.append(line.substring(5).removePrefix(" "))
                        }
                    }
                }
                if (data.isNotEmpty()) {
                    try {
                        onEvent(event, JSONObject(data.toString()))
                    } catch (_: Exception) {
                    }
                }
            } catch (e: IOException) {
                throw ApiException("NETWORK", 0, null, e.message ?: "stream failed")
            }
            return null
        }
    }

    fun wsUrl(path: String): String {
        val b = when {
            base.startsWith("https://") -> "wss://" + base.removePrefix("https://")
            base.startsWith("http://") -> "ws://" + base.removePrefix("http://")
            else -> base
        }
        return b + path
    }
}
