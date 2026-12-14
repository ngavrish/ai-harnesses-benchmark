package com.devbench.budget.ui.fo

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.devbench.budget.AppState
import com.devbench.budget.core.Api
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONArray
import org.json.JSONObject

private val START_RE = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$")

@Composable
fun CalendarScreen(state: AppState) {
    var title by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("meeting") }
    var start by remember { mutableStateOf("") }
    var timezone by remember { mutableStateOf(state.householdTimezone) }
    var duration by remember { mutableStateOf("") }
    var freq by remember { mutableStateOf("none") }
    var interval by remember { mutableStateOf("") }
    var count by remember { mutableStateOf("") }
    var reminders by remember { mutableStateOf("") }

    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var shown by remember { mutableStateOf<Pair<String, String>?>(null) }
    var items by remember { mutableStateOf<List<JSONObject>>(emptyList()) }

    fun loadFeed(range: Pair<String, String>) {
        val q = "from=${Api.enc(range.first)}&to=${Api.enc(range.second)}"
        state.request({ a -> a.getArr("${state.h}/calendar?$q").objs() }) {
            shown = range
            items = it
        }
    }

    Title("Calendar")
    if (!state.isViewer) {
        Section("New event")
        Field("event-title", "Title", title, { title = it })
        EnumDropdown("event-kind", "Kind", listOf("deadline", "meeting", "task"), kind, { kind = it })
        Field("event-start", "Start (YYYY-MM-DDTHH:MM)", start, { start = it })
        Field("event-timezone", "Time zone", timezone, { timezone = it })
        Field("event-duration", "Duration, min", duration, { duration = it })
        EnumDropdown("event-freq", "Repeat", listOf("none", "weekly", "monthly", "yearly"), freq, { freq = it })
        Field("event-interval", "Interval", interval, { interval = it })
        Field("event-count", "Count", count, { count = it })
        Field("event-reminders", "Reminders (min, comma separated)", reminders, { reminders = it })
        Btn("event-add", "Add event") {
            val st = start.trim()
            if (!START_RE.matches(st)) {
                state.showError("VALIDATION: start must be YYYY-MM-DDTHH:MM")
                return@Btn
            }
            val dur = intOf(duration, 0)
            val iv = intOf(interval, 1)
            val cnt = if (count.isBlank()) null else count.trim().toLongOrNull()
            if (dur == null || iv == null || (count.isNotBlank() && cnt == null)) {
                state.showError("VALIDATION: invalid number")
                return@Btn
            }
            val rem = JSONArray()
            for (part in reminders.split(",").map { it.trim() }.filter { it.isNotEmpty() }) {
                val v = part.toLongOrNull()
                if (v == null) {
                    state.showError("VALIDATION: invalid reminders")
                    return@Btn
                }
                rem.put(v)
            }
            val recurrence: Any = if (freq == "none") {
                JSONObject.NULL
            } else {
                JSONObject().put("freq", freq).put("interval", iv).put("until", JSONObject.NULL).put("count", jnull(cnt))
            }
            val body = JSONObject()
                .put("title", title.trim())
                .put("kind", kind)
                .put("start", st)
                .put("timezone", timezone.trim())
                .put("durationMinutes", dur)
                .put("entityId", JSONObject.NULL)
                .put("recurrence", recurrence)
                .put("reminders", rem)
            state.request({ a -> a.postObj("${state.h}/events", body) }) {
                title = ""
                start = ""
                duration = ""
                interval = ""
                count = ""
                reminders = ""
                shown?.let { r -> loadFeed(r) }
            }
        }
    }

    Section("Feed")
    Field("cal-from", "From (YYYY-MM-DD)", from, { from = it })
    Field("cal-to", "To (YYYY-MM-DD)", to, { to = it })
    Btn("cal-show", "Show") {
        val f = from.trim()
        val t = to.trim()
        if (!isDate(f) || !isDate(t)) {
            state.showError("VALIDATION: dates must be YYYY-MM-DD")
            return@Btn
        }
        loadFeed("${f}T00:00:00.000Z" to "${t}T00:00:00.000Z")
    }
    for (it in items) {
        TagRow("cal-item") {
            Text(it.optString("title") + "  (" + it.optString("kind") + ")")
            TagText("cal-local", it.optString("localStart") + " " + it.optString("timezone"))
            TagText("cal-utc", it.optString("startUtc"))
            if (it.optString("source") == "event" && !state.isViewer) {
                val id = it.id()
                val occ = it.optInt("occurrence")
                val done = it.optBoolean("done")
                val act = if (done) "reopen" else "complete"
                SmallBtn("cal-$act", if (done) "Reopen" else "Complete") {
                    state.request({ a -> a.postObj("${state.h}/events/$id/$act", JSONObject().put("occurrence", occ)) }) {
                        shown?.let { r -> loadFeed(r) }
                    }
                }
            }
        }
    }
}
