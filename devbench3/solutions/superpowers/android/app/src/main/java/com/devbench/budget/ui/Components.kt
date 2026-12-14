package com.devbench.budget.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun Field(
    tag: String,
    label: String,
    value: String,
    onChange: (String) -> Unit,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    minLines: Int = 1,
    placeholder: String = "",
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        placeholder = if (placeholder.isNotEmpty()) ({ Text(placeholder) }) else null,
        singleLine = singleLine,
        minLines = minLines,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth().testTag(tag),
    )
}

@Composable
fun Btn(tag: String, text: String, enabled: Boolean = true, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.testTag(tag)) { Text(text) }
}

@Composable
fun SmallBtn(tag: String, text: String, enabled: Boolean = true, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.testTag(tag),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 2.dp),
    ) { Text(text, fontSize = 13.sp) }
}

/**
 * Inline dropdown: clicking node tagged [tag] shows options tagged [optionTag] with the option text.
 * Options are rendered inline (not in a popup) so they are reachable inside the scroll container.
 */
@Composable
fun Dropdown(
    tag: String,
    label: String,
    options: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String) -> Unit,
    optionTag: String = "$tag-option",
    enabled: Boolean = true,
) {
    var expanded by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.first == selected }?.second
    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(label, fontSize = 12.sp, color = Color.Gray)
        Text(
            text = if (expanded) "Choose…" else (selectedLabel ?: "— select —"),
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, Color.Gray, RoundedCornerShape(4.dp))
                .testTag(tag)
                .clickable(enabled = enabled) { expanded = !expanded }
                .padding(12.dp),
        )
        if (expanded) {
            options.forEach { (value, text) ->
                Text(
                    text = text,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag(optionTag)
                        .clickable { onSelect(value); expanded = false }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                )
            }
            if (options.isEmpty()) Text("(no options)", Modifier.padding(8.dp), color = Color.Gray)
        }
    }
}

@Composable
fun Toggle(tag: String, label: String, checked: Boolean, onChange: (Boolean) -> Unit, checkbox: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (checkbox) Checkbox(checked = checked, onCheckedChange = onChange, modifier = Modifier.testTag(tag))
        else Switch(checked = checked, onCheckedChange = onChange, modifier = Modifier.testTag(tag))
        Text(label, Modifier.padding(start = 8.dp))
    }
}

/** A list row: merges descendant texts for queries, keeps tagged children reachable in the unmerged tree. */
@Composable
fun ItemRow(tag: String, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    var m = modifier
        .fillMaxWidth()
        .padding(vertical = 3.dp)
        .border(1.dp, Color(0xFFDDDDDD), RoundedCornerShape(6.dp))
        .testTag(tag)
        .semantics(mergeDescendants = true) {}
    if (onClick != null) m = m.clickable { onClick() }
    Column(m.padding(8.dp), content = content)
}

@Composable
fun Line(content: @Composable RowScope.() -> Unit) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

@Composable
fun Tagged(tag: String, text: String, bold: Boolean = false) {
    Text(text, modifier = Modifier.testTag(tag), fontWeight = if (bold) FontWeight.Bold else null)
}

@Composable
fun Title(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 6.dp))
}
