package com.devbench.budget.ui.fo

import androidx.compose.foundation.clickable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.padding
import com.devbench.budget.AppState
import com.devbench.budget.core.Api
import com.devbench.budget.core.Money
import com.devbench.budget.ui.Btn
import com.devbench.budget.ui.Dropdown
import com.devbench.budget.ui.EnumDropdown
import com.devbench.budget.ui.Field
import com.devbench.budget.ui.HRow
import com.devbench.budget.ui.Section
import com.devbench.budget.ui.SmallBtn
import com.devbench.budget.ui.TagRow
import com.devbench.budget.ui.TagText
import com.devbench.budget.ui.Title
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val HHMM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

private fun localTime(iso: String, tz: String): String = try {
    Instant.parse(iso).atZone(ZoneId.of(tz)).format(HHMM)
} catch (_: Exception) {
    iso
}

@Composable
fun LegalScreen(state: AppState) {
    var question by remember { mutableStateOf("") }
    var jurisdiction by remember { mutableStateOf("auto") }
    var consultations by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var norms by remember { mutableStateOf<Map<String, String>>(emptyMap()) }

    var lawyers by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var lawyer by remember { mutableStateOf<String?>(null) }
    var date by remember { mutableStateOf("") }
    var slots by remember { mutableStateOf<List<String>>(emptyList()) }
    var slotTz by remember { mutableStateOf("UTC") }
    var slot by remember { mutableStateOf<String?>(null) }
    var duration by remember { mutableStateOf("") }
    var bookings by remember { mutableStateOf<List<JSONObject>>(emptyList()) }

    fun loadConsultations(clear: Boolean) {
        val known = norms
        state.request({ a ->
            val list = a.getArr("${state.h}/legal/consultations").objs()
            var map = known
            if (map.isEmpty()) {
                val m = HashMap<String, String>()
                for (j in listOf("ru", "fr")) {
                    quiet { a.getArr("${state.h}/legal/norms?jurisdiction=$j").objs() }?.forEach { m[it.id()] = it.optString("title") }
                }
                map = m
            }
            list to map
        }, clearError = clear) { (list, map) ->
            consultations = list
            if (map.isNotEmpty()) norms = map
        }
    }

    fun loadBookings(clear: Boolean) {
        state.request({ a -> a.getArr("${state.h}/legal/bookings").objs() }, clearError = clear) { bookings = it }
    }

    fun loadSlots(clear: Boolean) {
        val id = lawyer ?: return
        val tz = lawyers.firstOrNull { it.id() == id }?.optString("timezone") ?: "UTC"
        val d = date.trim()
        state.request({ a -> a.getArr("${state.h}/legal/lawyers/$id/slots?date=${Api.enc(d)}").strs() }, clearError = clear) {
            slots = it
            slotTz = tz
            if (slot !in it) slot = null
        }
    }

    LaunchedEffect(Unit) {
        loadConsultations(false)
        loadBookings(false)
        state.request({ a -> a.getArr("${state.h}/legal/lawyers").objs() }, clearError = false) { lawyers = it }
    }

    Title("Legal")
    Section("Ask a question")
    Field("legal-question", "Question", question, { question = it }, singleLine = false)
    EnumDropdown("legal-jurisdiction", "Jurisdiction", listOf("auto", "ru", "fr"), jurisdiction, { jurisdiction = it })
    Btn("legal-ask", "Ask") {
        val q = question.trim()
        if (q.isEmpty()) {
            state.showError("VALIDATION: question is required")
            return@Btn
        }
        val body = JSONObject().put("question", q).put("jurisdiction", if (jurisdiction == "auto") JSONObject.NULL else jurisdiction)
        state.request({ a -> a.postObj("${state.h}/legal/consultations", body) }) {
            question = ""
            loadConsultations(true)
        }
    }
    for (c in consultations) {
        TagRow("legal-consultation") {
            Text(c.optString("question"))
            TagText("legal-status", c.optString("status"))
            TagText("legal-answer", c.s("answer") ?: "")
            for (id in c.optJSONArray("citations").strs()) {
                val t = norms[id]
                TagText("legal-citation", if (t != null) "$id $t" else id)
            }
            c.s("disclaimer")?.let { TagText("legal-disclaimer", it) }
        }
    }

    Section("Book a lawyer")
    Dropdown("lawyer-select", "Lawyer", lawyers.map { it.id() to it.optString("name") }, lawyer, {
        lawyer = it
        slots = emptyList()
        slot = null
    })
    Field("lawyer-date", "Date (lawyer local, YYYY-MM-DD)", date, { date = it })
    Btn("lawyer-slots-show", "Show slots") {
        if (lawyer == null) {
            state.showError("VALIDATION: select a lawyer")
            return@Btn
        }
        if (!isDate(date.trim())) {
            state.showError("VALIDATION: date must be YYYY-MM-DD")
            return@Btn
        }
        loadSlots(true)
    }
    for (s in slots) {
        TagText(
            "lawyer-slot",
            localTime(s, slotTz),
            modifier = Modifier.clickable { slot = s }.padding(vertical = 4.dp),
            bold = s == slot,
        )
    }
    slot?.let { Text("Selected slot: " + localTime(it, slotTz) + " ($slotTz)") }
    Field("booking-duration", "Duration, min", duration, { duration = it })
    Btn("booking-create", "Book") {
        val id = lawyer
        val s = slot
        if (id == null || s == null) {
            state.showError("VALIDATION: select a lawyer and a slot")
            return@Btn
        }
        val dur = intOf(duration, 60)
        if (dur == null) {
            state.showError("VALIDATION: invalid duration")
            return@Btn
        }
        val body = JSONObject().put("lawyerId", id).put("start", s).put("durationMinutes", dur).put("consultationId", JSONObject.NULL)
        state.request({ a -> a.postObj("${state.h}/legal/bookings", body) }) {
            slot = null
            duration = ""
            loadBookings(true)
            loadSlots(true)
        }
    }
    Section("Bookings")
    for (b in bookings) {
        TagRow("booking-row") {
            Text(lawyers.firstOrNull { it.id() == b.optString("lawyerId") }?.optString("name") ?: b.optString("lawyerId"))
            TagText("booking-local", b.optString("localStart") + " " + b.optString("timezone"))
            HRow {
                TagText("booking-price", b.money("price"))
                Text(b.optString("currency"))
            }
            TagText("booking-status", b.optString("status"))
            if (!b.isNull("cancellationFee")) TagText("booking-fee", Money.format(b.optLong("cancellationFee")))
            if (b.optString("status") == "booked") {
                SmallBtn("booking-cancel", "Cancel") {
                    state.request({ a -> a.postObj("${state.h}/legal/bookings/${b.id()}/cancel") }) {
                        loadBookings(true)
                        if (lawyer != null && isDate(date.trim())) loadSlots(true)
                    }
                }
            }
        }
    }
}
