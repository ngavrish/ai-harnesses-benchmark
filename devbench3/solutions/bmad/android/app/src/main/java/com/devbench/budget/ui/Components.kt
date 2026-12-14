package com.devbench.budget.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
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

/** Text field with the test tag on the TextField itself. */
@Composable
fun Field(
    tag: String,
    label: String,
    value: String,
    onChange: (String) -> Unit,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = singleLine,
        enabled = enabled,
        minLines = if (singleLine) 1 else 4,
        modifier = modifier.fillMaxWidth().padding(vertical = 2.dp).testTag(tag),
    )
}

/**
 * Selection as an inline dropdown: clicking the node tagged [tag] shows option nodes tagged
 * `<tag>-option` with the option text; clicking an option selects it.
 * [options] are (value, text) pairs.
 */
@Composable
fun Dropdown(
    tag: String,
    label: String,
    options: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String) -> Unit,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val selText = options.firstOrNull { it.first == selected }?.second ?: "—"
    Column(modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        OutlinedButton(
            onClick = { expanded = !expanded },
            enabled = enabled,
            modifier = Modifier.fillMaxWidth().testTag(tag),
        ) { Text("$label: $selText") }
        if (expanded) {
            Column(Modifier.fillMaxWidth().padding(start = 12.dp)) {
                for ((value, text) in options) {
                    Text(
                        text,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("$tag-option")
                            .clickable {
                                onSelect(value)
                                expanded = false
                            }
                            .padding(vertical = 8.dp, horizontal = 4.dp),
                    )
                }
                if (options.isEmpty()) Text("(no options)", Modifier.padding(4.dp))
            }
        }
    }
}

/** Simple enum dropdown where value == text. */
@Composable
fun EnumDropdown(tag: String, label: String, values: List<String>, selected: String?, onSelect: (String) -> Unit, enabled: Boolean = true) =
    Dropdown(tag, label, values.map { it to it }, selected, onSelect, enabled)

@Composable
fun CheckRow(tag: String, label: String, checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean = true) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
        Checkbox(checked = checked, onCheckedChange = onChange, enabled = enabled, modifier = Modifier.testTag(tag))
        Text(label)
    }
}

@Composable
fun SwitchRow(tag: String, label: String, checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean = true) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
        Switch(checked = checked, onCheckedChange = onChange, enabled = enabled, modifier = Modifier.testTag(tag))
        Text(label, Modifier.padding(start = 8.dp))
    }
}

@Composable
fun Btn(tag: String, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.padding(vertical = 2.dp).testTag(tag)) { Text(label) }
}

@Composable
fun SmallBtn(tag: String, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
        modifier = Modifier.padding(2.dp).testTag(tag),
    ) { Text(label) }
}

/** Plain text carrying a test tag. */
@Composable
fun TagText(tag: String, text: String, modifier: Modifier = Modifier, bold: Boolean = false, color: Color = Color.Unspecified) {
    Text(
        text,
        color = color,
        fontWeight = if (bold) FontWeight.Bold else null,
        modifier = modifier.testTag(tag),
    )
}

/** A tagged list row (Column), descendants merged for text lookups in the merged tree. */
@Composable
fun TagRow(tag: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .testTag(tag)
            .semantics(mergeDescendants = true) {}
            .padding(vertical = 4.dp),
        content = content,
    )
    HorizontalDivider()
}

@Composable
fun HRow(content: @Composable RowScope.() -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), content = content)
}

@Composable
fun Title(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
}

@Composable
fun Section(text: String) {
    Text(text, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 10.dp, bottom = 2.dp))
}
