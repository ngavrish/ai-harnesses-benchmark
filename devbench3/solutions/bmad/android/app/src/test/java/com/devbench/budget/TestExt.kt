package com.devbench.budget

import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag

fun ComposeTestRule.onNodeWithTagUnmerged(tag: String) = onNodeWithTag(tag, useUnmergedTree = true)
fun ComposeTestRule.onAllNodesWithTagUnmerged(tag: String) = onAllNodesWithTag(tag, useUnmergedTree = true)
