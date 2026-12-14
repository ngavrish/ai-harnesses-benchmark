package com.devbench.budget.ui.fo

import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.devbench.budget.AppState
import com.devbench.budget.core.Api
import com.devbench.budget.core.ApiException
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONObject
import java.io.File

/** File name; for SAF content URIs the provider's display name. Call off the main thread. */
private fun fileNameOf(state: AppState, path: String): String {
    if (path.startsWith("content://")) {
        val name = quiet {
            state.appContext.contentResolver.query(Uri.parse(path), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }
        if (!name.isNullOrBlank()) return name
        return Uri.decode(Uri.parse(path).lastPathSegment ?: path).substringAfterLast('/').substringAfterLast(':')
    }
    return path.substringAfterLast('/')
}

/** Mime: the provider's type for content URIs, else from the extension. Call off the main thread. */
private fun mimeFor(state: AppState, path: String, name: String): String {
    if (path.startsWith("content://")) {
        quiet { state.appContext.contentResolver.getType(Uri.parse(path)) }?.let { if (Regex("^[a-z]+/[a-z0-9.+-]+$").matches(it)) return it }
    }
    return mimeOf(name)
}

private fun mimeOf(name: String): String = when (name.substringAfterLast('.', "").lowercase()) {
    "pdf" -> "application/pdf"
    "txt" -> "text/plain"
    "png" -> "image/png"
    "jpg", "jpeg" -> "image/jpeg"
    "csv" -> "text/csv"
    "json" -> "application/json"
    else -> "application/octet-stream"
}

/** Reads the file (path or content URI). Must run on a background thread. */
private fun readBytes(state: AppState, path: String): ByteArray {
    try {
        val bytes = if (path.startsWith("content://")) {
            state.appContext.contentResolver.openInputStream(Uri.parse(path))?.use { it.readBytes() }
        } else {
            File(path).readBytes()
        }
        return bytes ?: throw ApiException("VALIDATION", 400, null, "cannot read file")
    } catch (e: ApiException) {
        throw e
    } catch (_: Exception) {
        throw ApiException("VALIDATION", 400, null, "cannot read file")
    }
}

@Composable
fun DocumentsScreen(state: AppState) {
    var folder by remember { mutableStateOf("/") }
    var file by remember { mutableStateOf("") }
    var entityId by remember { mutableStateOf("none") }
    var entities by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var docs by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var selected by remember { mutableStateOf<String?>(null) }
    var versions by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var info by remember { mutableStateOf<String?>(null) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) file = uri.toString()
    }

    fun load(clear: Boolean) {
        val f = folder.trim().ifEmpty { "/" }
        state.request({ a -> a.getArr("${state.h}/documents?folder=${Api.enc(f)}").objs() }, clearError = clear) { docs = it }
    }

    fun loadVersions(id: String, clear: Boolean) {
        state.request({ a -> a.getArr("${state.h}/documents/$id/versions").objs() }, clearError = clear) {
            if (selected == id) versions = it
        }
    }

    LaunchedEffect(Unit) {
        load(false)
        state.request({ a -> a.getArr("${state.h}/entities").objs() }, clearError = false) { entities = it }
    }

    Title("Documents")
    Field("doc-folder", "Folder", folder, { folder = it })
    SmallBtn("doc-folder-open", "Open") { load(true) }

    if (!state.isViewer) {
        Section("Upload")
        Field("doc-file", "File path", file, { file = it })
        SmallBtn("doc-browse", "Browse") {
            try {
                launcher.launch(arrayOf("*/*"))
            } catch (e: Exception) {
                state.showError("NO_PICKER: cannot open file picker")
            }
        }
        Dropdown("doc-entity", "Entity", listOf("none" to "none") + entities.map { it.id() to it.optString("name") }, entityId, { entityId = it })
        Btn("doc-upload", "Upload") {
            val path = file.trim()
            if (path.isEmpty()) {
                state.showError("VALIDATION: choose a file")
                return@Btn
            }
            val f = folder.trim().ifEmpty { "/" }
            val ent = entityId
            state.request({ a ->
                val name = fileNameOf(state, path)
                val bytes = readBytes(state, path)
                val body = JSONObject()
                    .put("name", name)
                    .put("folder", f)
                    .put("entityId", if (ent == "none") JSONObject.NULL else ent)
                    .put("mime", mimeFor(state, path, name))
                    .put("content", Base64.encodeToString(bytes, Base64.NO_WRAP))
                a.postObj("${state.h}/documents", body)
                name
            }) { name ->
                info = "Uploaded $name"
                load(true)
            }
        }
    }
    info?.let { Text(it) }

    Section("Files")
    for (d in docs) {
        val id = d.id()
        val name = d.optString("name")
        val hold = d.optBoolean("legalHold")
        TagRow("doc-row", Modifier.clickable {
            selected = id
            versions = emptyList()
            loadVersions(id, true)
        }) {
            Text(name + "  " + d.optString("folder") + (if (hold) "  [legal hold]" else "") + if (selected == id) "  [selected]" else "")
            HRow {
                Text("v")
                TagText("doc-version", d.optString("version"))
            }
            HRow {
                SmallBtn("doc-download", "Download") {
                    val dir = state.appContext.filesDir
                    state.request({ a ->
                        val bytes = a.getBytes("${state.h}/documents/$id/content")
                        val out = File(dir, name)
                        out.writeBytes(bytes)
                        out.absolutePath
                    }) { p -> info = "Downloaded to $p" }
                }
                if (!state.isViewer) {
                    SmallBtn("doc-new-version", "New version") {
                        val path = file.trim()
                        if (path.isEmpty()) {
                            state.showError("VALIDATION: choose a file")
                            return@SmallBtn
                        }
                        state.request({ a ->
                            val bytes = readBytes(state, path)
                            val body = JSONObject()
                                .put("content", Base64.encodeToString(bytes, Base64.NO_WRAP))
                                .put("mime", mimeFor(state, path, fileNameOf(state, path)))
                            a.put("${state.h}/documents/$id/content", body)
                        }) {
                            info = "New version uploaded"
                            load(true)
                            if (selected == id) loadVersions(id, true)
                        }
                    }
                    SmallBtn("doc-delete", "Delete") {
                        state.request({ a -> a.delete("${state.h}/documents/$id") }) {
                            if (selected == id) {
                                selected = null
                                versions = emptyList()
                            }
                            load(true)
                        }
                    }
                }
                if (state.isOwner) {
                    SmallBtn("doc-hold", if (hold) "Release hold" else "Legal hold") {
                        state.request({ a -> a.patch("${state.h}/documents/$id", JSONObject().put("legalHold", !hold)) }) { load(true) }
                    }
                }
            }
        }
    }

    val sel = docs.firstOrNull { it.id() == selected }
    if (sel != null) {
        Section("Versions of " + sel.optString("name"))
        TagRow("doc-versions") {
            for (v in versions) {
                Text("v" + v.optString("version") + "  " + v.optString("size") + " B  " + v.optString("mime") + "  " + v.optString("createdAt"))
            }
        }
    }
}
