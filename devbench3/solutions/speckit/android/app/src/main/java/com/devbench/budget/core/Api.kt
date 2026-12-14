package com.devbench.budget.core

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, val code: String, message: String, val error: JSONObject?) :
    Exception(message) {
    val display: String get() = if (message.isNullOrBlank()) code else "$code: $message"
}

class Api(baseUrl: String, val token: String?) {
    val base: String = normalizeUrl(baseUrl)

    fun call(method: String, path: String, body: Any? = null, headers: Map<String, String> = emptyMap()): Any? {
        val resp = execute(method, path, body, headers, client)
        resp.use { r ->
            val text = r.body?.string() ?: ""
            if (!r.isSuccessful) throw toError(r.code, text)
            return parseBody(text)
        }
    }

    fun obj(method: String, path: String, body: Any? = null): JSONObject =
        call(method, path, body) as? JSONObject ?: JSONObject()

    fun arr(method: String, path: String, body: Any? = null): JSONArray =
        call(method, path, body) as? JSONArray ?: JSONArray()

    fun get(path: String) = call("GET", path)

    /** Raw response (caller closes). Throws [ApiException] on non-2xx. */
    fun raw(method: String, path: String, body: Any? = null, headers: Map<String, String> = emptyMap(), streaming: Boolean = false): Response {
        val r = execute(method, path, body, headers, if (streaming) streamClient else client)
        if (!r.isSuccessful) {
            val text = r.use { it.body?.string() ?: "" }
            throw toError(r.code, text)
        }
        return r
    }

    private fun execute(method: String, path: String, body: Any?, headers: Map<String, String>, c: OkHttpClient): Response {
        val b = Request.Builder().url(base + path)
        token?.let { b.header("Authorization", "Bearer $it") }
        headers.forEach { (k, v) -> b.header(k, v) }
        val rb = when {
            body != null -> body.toString().toRequestBody(JSON)
            method == "POST" || method == "PUT" || method == "PATCH" -> "{}".toRequestBody(JSON)
            else -> null
        }
        b.method(method, rb)
        return c.newCall(b.build()).execute()
    }

    fun webSocket(path: String, listener: WebSocketListener): WebSocket {
        val req = Request.Builder().url(base + path).build()
        return wsClient.newWebSocket(req, listener)
    }

    companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
        val client: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .retryOnConnectionFailure(false)
            .build()
        val streamClient: OkHttpClient = client.newBuilder().readTimeout(180, TimeUnit.SECONDS).build()
        val wsClient: OkHttpClient = client.newBuilder().readTimeout(0, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build()

        fun normalizeUrl(u: String): String {
            var s = u.trim()
            if (s.isEmpty()) s = "http://127.0.0.1:8080"
            if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://$s"
            return s.trimEnd('/')
        }

        fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

        fun parseBody(text: String): Any? {
            val t = text.trim()
            if (t.isEmpty()) return null
            return try {
                JSONTokener(t).nextValue()
            } catch (e: Exception) {
                t
            }
        }

        fun toError(status: Int, text: String): ApiException {
            val parsed = try { parseBody(text) } catch (e: Exception) { null }
            val err = (parsed as? JSONObject)?.optJSONObject("error")
            val code = err?.str("code") ?: "HTTP_$status"
            val msg = err?.str("message") ?: ""
            return ApiException(status, code, msg, err)
        }

        fun isNetwork(e: Throwable) = e is IOException
    }
}
