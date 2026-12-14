package com.devbench.budget.acceptance

import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.Collections
import kotlin.concurrent.thread

/** API кандидата: переменная окружения DEVBENCH_API (выставляет гейт). */
val API: String = System.getenv("DEVBENCH_API") ?: "http://127.0.0.1:8080"

/** Минимальный JSON без зависимостей: парсер в Map/List/String/Long/Double/Boolean/null. */
object Js {
    fun parse(s: String): Any? = P(s).run { ws(); value() }
    private class P(val s: String) {
        var i = 0
        fun ws() { while (i < s.length && s[i].isWhitespace()) i++ }
        fun value(): Any? { ws(); return when (s[i]) {
            '{' -> obj(); '[' -> arr(); '"' -> str()
            't' -> { i += 4; true }; 'f' -> { i += 5; false }; 'n' -> { i += 4; null }
            else -> num() } }
        fun obj(): Map<String, Any?> { val m = LinkedHashMap<String, Any?>(); i++; ws(); if (s[i] == '}') { i++; return m }
            while (true) { ws(); val k = str(); ws(); i++; m[k] = value(); ws(); if (s[i++] == '}') return m } }
        fun arr(): List<Any?> { val l = ArrayList<Any?>(); i++; ws(); if (s[i] == ']') { i++; return l }
            while (true) { l.add(value()); ws(); if (s[i++] == ']') return l } }
        fun str(): String { val b = StringBuilder(); i++
            while (s[i] != '"') { if (s[i] == '\\') { i++; when (s[i]) { 'n' -> b.append('\n'); 't' -> b.append('\t'); 'r' -> b.append('\r'); 'b' -> b.append('\b'); 'f' -> b.append('\u000c')
                'u' -> { b.append(s.substring(i + 1, i + 5).toInt(16).toChar()); i += 4 }; else -> b.append(s[i]) } } else b.append(s[i]); i++ }
            i++; return b.toString() }
        fun num(): Any { val st = i; while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++; val t = s.substring(st, i)
            return if (t.contains('.') || t.contains('e') || t.contains('E')) t.toDouble() else t.toLong() }
    }
    fun str(v: Any?): String = when (v) {
        null -> "null"; is String -> "\"" + v.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\""
        is Map<*, *> -> v.entries.joinToString(",", "{", "}") { str(it.key.toString()) + ":" + str(it.value) }
        is List<*> -> v.joinToString(",", "[", "]") { str(it) }
        else -> v.toString() }
}

data class Resp(val status: Int, val body: Any?)
@Suppress("UNCHECKED_CAST")
fun Any?.m(): Map<String, Any?> = this as Map<String, Any?>
@Suppress("UNCHECKED_CAST")
fun Any?.l(): List<Map<String, Any?>> = this as List<Map<String, Any?>>

fun http(token: String?, method: String, path: String, body: Any? = null): Resp {
    val c = URL(API + path).openConnection() as HttpURLConnection
    c.requestMethod = method // PATCH не используется: изменения на сервере тест делает через POST /sync
    token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
    if (body != null) { c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(Js.str(body).toByteArray()) } }
    val code = c.responseCode
    val txt = (if (code >= 400) c.errorStream else c.inputStream)?.bufferedReader()?.readText() ?: ""
    return Resp(code, if (txt.isBlank()) null else Js.parse(txt))
}

class Seed(val email: String, val token: String, val hid: String, val hname: String) {
    val H = "/api/households/$hid"
    fun c(method: String, path: String, body: Any? = null) = http(token, method, H + path, body)
    /** Изменить сущность на сервере «другим клиентом». */
    fun serverUpdate(entity: String, id: String, baseVersion: Long, data: Map<String, Any?>) =
        c("POST", "/sync", mapOf("clientId" to "other-" + uniq(), "ops" to listOf(mapOf("opId" to uniq(), "entity" to entity, "action" to "update", "id" to id, "baseVersion" to baseVersion, "data" to data))))
    companion object {
        private var n = 0
        fun uniq() = "k" + System.nanoTime().toString(36) + (n++)
        fun create(base: String = "USD"): Seed {
            val email = uniq() + "@k.dev"
            val u = http(null, "POST", "/api/auth/register", mapOf("email" to email, "password" to "password123")).body.m()
            val name = "H " + uniq()
            val h = http(u["token"] as String, "POST", "/api/households", mapOf("name" to name, "baseCurrency" to base)).body.m()
            return Seed(email, u["token"] as String, h["id"] as String, name)
        }
    }
}

/** TCP-прокси до API: offline() рвёт соединения и отклоняет новые — так тест эмулирует пропажу сети. */
class Proxy(target: String) : AutoCloseable {
    private val host = URL(target).host; private val tport = URL(target).port
    private val server = ServerSocket().apply { reuseAddress = true; bind(InetSocketAddress("127.0.0.1", 0)) }
    val url = "http://127.0.0.1:${server.localPort}"
    @Volatile var online = true
    private val open = Collections.synchronizedSet(HashSet<Socket>())
    init { thread(isDaemon = true) { while (!server.isClosed) { val s = try { server.accept() } catch (_: Exception) { break }
        if (!online) { s.close(); continue }
        thread(isDaemon = true) { try { val t = Socket(host, tport); open.add(s); open.add(t)
            thread(isDaemon = true) { pipe(s.getInputStream(), t.getOutputStream(), s, t) }; pipe(t.getInputStream(), s.getOutputStream(), s, t) } catch (_: Exception) { s.close() } } } } }
    private fun pipe(i: InputStream, o: OutputStream, a: Socket, b: Socket) { try { val buf = ByteArray(8192); while (true) { val n = i.read(buf); if (n < 0) break; o.write(buf, 0, n); o.flush() } } catch (_: Exception) {} finally { a.close(); b.close(); open.remove(a); open.remove(b) } }
    fun offline() { online = false; synchronized(open) { open.toList() }.forEach { try { it.close() } catch (_: Exception) {} } }
    fun online() { online = true }
    override fun close() { server.close(); offline() }
}
