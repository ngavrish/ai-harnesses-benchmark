package com.devbench.budget.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

data class Opt(val id: String, val label: String)

fun opts(vararg values: String) = values.map { Opt(it, it) }

/** Holder of the currently open dropdown so that only one list of options is shown at a time. */
class DropdownState {
    var open by mutableStateOf<Any?>(null)
}

val LocalDropdown = compositionLocalOf { DropdownState() }

@Composable
fun Field(
    tag: String,
    value: String,
    onChange: (String) -> Unit,
    label: String = tag,
    singleLine: Boolean = true,
    number: Boolean = false,
    modifier: Modifier = Modifier,
    password: Boolean = false,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label, fontSize = 11.sp) },
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 3,
        visualTransformation = if (password) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = if (number) KeyboardOptions(keyboardType = KeyboardType.Decimal) else KeyboardOptions.Default,
        modifier = modifier.fillMaxWidth().padding(vertical = 2.dp).testTag(tag),
    )
}

@Composable
fun Btn(tag: String, text: String, enabled: Boolean = true, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = modifier.padding(2.dp).testTag(tag)) { Text(text) }
}

@Composable
fun SmallBtn(tag: String, text: String, enabled: Boolean = true, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, enabled = enabled, modifier = Modifier.padding(2.dp).testTag(tag)) { Text(text, fontSize = 12.sp) }
}

@Composable
fun TagText(tag: String, text: String, bold: Boolean = false, color: Color = Color.Unspecified) {
    Text(
        text, modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp).testTag(tag),
        fontWeight = if (bold) FontWeight.Bold else null, color = color,
    )
}

@Composable
fun Label(text: String) {
    Text(text, modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp))
}

@Composable
fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        HorizontalDivider()
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 4.dp))
        content()
    }
}

@Composable
fun RowBox(tag: String, onClick: (() -> Unit)? = null, selected: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    var m = Modifier.fillMaxWidth().padding(vertical = 2.dp)
        .border(1.dp, if (selected) Color(0xFF3F51B5) else Color(0xFFCCCCCC))
    if (onClick != null) m = m.clickable(onClick = onClick)
    Column(m.padding(6.dp).testTag(tag), content = content)
}

@Composable
fun HRow(content: @Composable RowScope.() -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp), content = content)
}

/**
 * Dropdown: the node tagged [tag] (a clickable Text showing the selection) opens a list of options rendered
 * inline below it; each option is a clickable Text tagged "[tag]-option".
 */
@Composable
fun Dropdown(tag: String, options: List<Opt>, selected: String?, onSelect: (String) -> Unit, label: String = tag, key: Any? = null) {
    val state = LocalDropdown.current
    val myKey = key ?: tag
    val open = state.open == myKey
    val sel = options.firstOrNull { it.id == selected }
    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(label, fontSize = 11.sp, color = Color.Gray)
        Text(
            sel?.label ?: "(select)",
            modifier = Modifier.fillMaxWidth()
                .border(1.dp, Color.Gray)
                .clickable { state.open = if (open) null else myKey }
                .padding(10.dp)
                .testTag(tag),
        )
        if (open) {
            Column(Modifier.fillMaxWidth().background(Color(0xFFF2F2F2)).padding(start = 8.dp)) {
                for (o in options) {
                    Text(
                        o.label,
                        modifier = Modifier.fillMaxWidth()
                            .clickable {
                                onSelect(o.id)
                                state.open = null
                            }
                            .padding(10.dp)
                            .testTag("$tag-option"),
                    )
                }
            }
        }
    }
}

/** Text field that additionally offers suggestions (tagged "[tag]-option") when tapped or focused. */
@Composable
fun ComboField(tag: String, value: String, onChange: (String) -> Unit, options: List<String>, label: String = tag, key: Any? = null) {
    val state = LocalDropdown.current
    val myKey = key ?: tag
    val interaction = remember { MutableInteractionSource() }
    LaunchedEffect(interaction) {
        interaction.interactions.collect { if (it is PressInteraction.Release) state.open = myKey }
    }
    Column(Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = value, onValueChange = onChange, label = { Text(label, fontSize = 11.sp) }, singleLine = true,
            interactionSource = interaction,
            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)
                .onFocusChanged { if (it.isFocused) state.open = myKey }
                .testTag(tag),
        )
        if (state.open == myKey && options.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().background(Color(0xFFF2F2F2)).padding(start = 8.dp)) {
                for (o in options) {
                    Text(
                        o,
                        modifier = Modifier.fillMaxWidth()
                            .clickable { onChange(o); state.open = null }
                            .padding(8.dp)
                            .testTag("$tag-option"),
                    )
                }
            }
        }
    }
}

@Composable
fun CheckField(tag: String, checked: Boolean, onChange: (Boolean) -> Unit, label: String) {
    HRow {
        Checkbox(checked = checked, onCheckedChange = onChange, modifier = Modifier.testTag(tag))
        Text(label)
    }
}

fun today(): String = java.time.LocalDate.now().toString()
fun thisMonth(): String = today().substring(0, 7)

/** Field value or [def] when left blank (defaults are applied on submit so that typing into an empty field works). */
fun String.or(def: String): String = trim().ifEmpty { def }
fun plusDays(n: Long): String = java.time.LocalDate.now().plusDays(n).toString()
fun thisYear(): String = java.time.LocalDate.now().year.toString()
