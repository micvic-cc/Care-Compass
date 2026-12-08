package org.carecompass.android.ui.screens

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.carecompass.android.R
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.StageState
import org.carecompass.android.ui.ClinicWorkspaceUiState
import org.carecompass.android.ui.map.StatusChip
import org.carecompass.android.ui.map.severityColors
import org.carecompass.android.ui.theme.CareCompassColors
import java.util.Locale

enum class AgentSheetTab(val label: String) {
    PLAN("Plan & Audit"),
    FLYER("Flyer (EN/ES)"),
    CHAT("Chat & Trace"),
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AgentChatSheet(
    state: ClinicWorkspaceUiState,
    initialTab: AgentSheetTab,
    onDismiss: () -> Unit,
    onSendPrompt: (String) -> Unit,
    onFocusStop: (String) -> Unit,
    onReset: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }
    var draft by remember { mutableStateOf("") }
    var flyerEs by remember { mutableStateOf(false) }

    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                ?.trim()
            if (!spoken.isNullOrBlank()) {
                draft = if (draft.isBlank()) spoken else "$draft $spoken"
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = CareCompassColors.Paper,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.86f)
                .imePadding()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.cubby_portrait),
                        contentDescription = "Cubby mascot",
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(CareCompassColors.Surface),
                    )
                    Column {
                        Text(
                            text = "Clinic Plan Broker",
                            style = MaterialTheme.typography.titleMedium,
                            color = CareCompassColors.Ink,
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = state.countyLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = CareCompassColors.InkMuted,
                            )
                            state.streamSource?.let { src ->
                                StatusChip(
                                    text = if (src == "agent") "Live ADK" else "Demo SSE",
                                    bg = if (src == "agent") CareCompassColors.PassGreenBg else CareCompassColors.Surface,
                                    fg = if (src == "agent") CareCompassColors.PassGreen else CareCompassColors.InkMuted,
                                )
                            }
                        }
                    }
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    OutlinedButton(
                        onClick = onReset,
                        enabled = !state.pending,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text("Reset", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.Ink)
                    }
                    IconButton(onClick = onDismiss, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Rounded.Close, contentDescription = "Close sheet")
                    }
                }
            }

            // Live 3-stage pipeline progress bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StagePill("1. Planner", state.stages.planner, Modifier.weight(1f))
                StagePill("2. Auditor", state.stages.auditor, Modifier.weight(1f))
                StagePill("3. Explainer", state.stages.explainer, Modifier.weight(1f))
            }

            // Tabs
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(CareCompassColors.Surface, RoundedCornerShape(999.dp))
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                AgentSheetTab.entries.forEach { tab ->
                    val selected = tab == activeTab
                    val countSuffix = if (tab == AgentSheetTab.PLAN && state.plan != null) {
                        " (${state.plan.stops.size})"
                    } else ""
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (selected) CareCompassColors.Ink else Color.Transparent)
                            .clickable { activeTab = tab }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = tab.label + countSuffix,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (selected) CareCompassColors.Paper else CareCompassColors.Ink,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            // Scrollable body
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 8.dp),
            ) {
                when (activeTab) {
                    AgentSheetTab.PLAN -> {
                        val audit = state.audit
                        if (audit != null) {
                            item {
                                val isRevise = audit.verdict == "revise"
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = if (isRevise) CareCompassColors.FailRedBg else CareCompassColors.PassGreenBg,
                                    border = BorderStroke(
                                        1.dp,
                                        if (isRevise) CareCompassColors.FailRed else CareCompassColors.PassGreen,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Text(
                                            text = if (isRevise) {
                                                "Revision Requested — Auditor Disagrees with Planner"
                                            } else {
                                                "Equity Audit Approved"
                                            },
                                            style = MaterialTheme.typography.titleMedium,
                                            color = CareCompassColors.Ink,
                                        )
                                        Text(
                                            text = audit.summary ?: if (isRevise) {
                                                "Isolated Equity Auditor flagged a stop below."
                                            } else {
                                                "All proposed stops cleared the isolated equity check."
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = CareCompassColors.Ink,
                                        )
                                    }
                                }
                            }
                        }

                        val stops = state.plan?.stops.orEmpty()
                        if (stops.isEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = CareCompassColors.Surface,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(16.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Text(
                                            text = "No 4-Saturday plan generated yet for ${state.countyLabel}.",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = CareCompassColors.Ink,
                                        )
                                        Button(
                                            onClick = {
                                                activeTab = AgentSheetTab.CHAT
                                                onSendPrompt(MetricConfig.demoPrompts(state.county).first())
                                            },
                                            enabled = !state.pending,
                                            shape = RoundedCornerShape(999.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = CareCompassColors.Accent,
                                                contentColor = CareCompassColors.Ink,
                                            ),
                                        ) {
                                            Text("Run 3-Agent Placing Plan", fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                        } else {
                            val findingByTract = state.audit?.findings?.associateBy { it.tractGeoid }.orEmpty()
                            items(stops, key = { "${it.saturday}-${it.tractGeoid}" }) { stop ->
                                val tract = state.tractIndex[stop.tractGeoid]
                                val finding = findingByTract[stop.tractGeoid]
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = CareCompassColors.Surface,
                                    border = BorderStroke(
                                        1.dp,
                                        if (finding?.severity == "fail") CareCompassColors.FailRed else CareCompassColors.InkLine,
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            onFocusStop(stop.tractGeoid)
                                            onDismiss()
                                        },
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                StatusChip("Day ${stop.saturday}", CareCompassColors.Accent, CareCompassColors.Ink)
                                                Text(
                                                    text = tract?.displayTitle ?: "Tract ${stop.tractGeoid}",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    color = CareCompassColors.Ink,
                                                )
                                            }
                                            finding?.let {
                                                val (bg, fg) = severityColors(it.severity)
                                                StatusChip(it.severity.uppercase(), bg, fg)
                                            }
                                        }
                                        Text(stop.reason, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.Ink)
                                        finding?.let {
                                            val (bg, fg) = severityColors(it.severity)
                                            Surface(shape = RoundedCornerShape(10.dp), color = bg) {
                                                Text(
                                                    text = "Auditor (${it.severity.uppercase()}): ${it.detail}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = fg,
                                                    modifier = Modifier.padding(8.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    AgentSheetTab.FLYER -> {
                        val flyer = state.flyer
                        if (flyer == null) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = CareCompassColors.Surface,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(16.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Text(
                                            text = "Run a placing plan to generate the English & Spanish bus-stop flyer.",
                                            style = MaterialTheme.typography.bodyMedium,
                                        )
                                        Button(
                                            onClick = { onSendPrompt(MetricConfig.demoPrompts(state.county).first()) },
                                            enabled = !state.pending,
                                            shape = RoundedCornerShape(999.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = CareCompassColors.Accent,
                                                contentColor = CareCompassColors.Ink,
                                            ),
                                        ) {
                                            Text("Generate Plan & Flyer", fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                        } else {
                            item {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = { flyerEs = false },
                                        shape = RoundedCornerShape(999.dp),
                                        border = BorderStroke(1.dp, if (!flyerEs) CareCompassColors.Ink else CareCompassColors.InkLine),
                                    ) {
                                        Text("English", fontWeight = if (!flyerEs) FontWeight.Bold else FontWeight.Normal, color = CareCompassColors.Ink)
                                    }
                                    OutlinedButton(
                                        onClick = { flyerEs = true },
                                        shape = RoundedCornerShape(999.dp),
                                        border = BorderStroke(1.dp, if (flyerEs) CareCompassColors.Ink else CareCompassColors.InkLine),
                                    ) {
                                        Text("Español", fontWeight = if (flyerEs) FontWeight.Bold else FontWeight.Normal, color = CareCompassColors.Ink)
                                    }
                                }
                            }
                            item {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = CareCompassColors.Surface,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = if (flyerEs) flyer.spanish else flyer.english,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = CareCompassColors.Ink,
                                        modifier = Modifier.padding(14.dp),
                                    )
                                }
                            }
                        }
                    }

                    AgentSheetTab.CHAT -> {
                        if (state.turns.isEmpty()) {
                            item {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = "ONE-TAP ${state.countyLabel.uppercase()} DEMO PROMPTS",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = CareCompassColors.InkMuted,
                                    )
                                    MetricConfig.demoPrompts(state.county).forEach { prompt ->
                                        Surface(
                                            shape = RoundedCornerShape(14.dp),
                                            color = CareCompassColors.Surface,
                                            border = BorderStroke(1.dp, CareCompassColors.InkLine),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable(enabled = !state.pending) { onSendPrompt(prompt) },
                                        ) {
                                            Text(
                                                text = prompt,
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = CareCompassColors.Ink,
                                                modifier = Modifier.padding(12.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        items(state.turns, key = { it.id }) { turn ->
                            val isUser = turn.author == "you"
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = if (isUser) CareCompassColors.Ink else CareCompassColors.Surface,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = turn.author.uppercase(Locale.US),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isUser) CareCompassColors.Accent else CareCompassColors.InkMuted,
                                    )
                                    if (turn.toolCalls.isNotEmpty()) {
                                        FlowRow(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            turn.toolCalls.forEach { call ->
                                                Box(
                                                    modifier = Modifier
                                                        .background(CareCompassColors.Paper, RoundedCornerShape(8.dp))
                                                        .padding(horizontal = 7.dp, vertical = 3.dp),
                                                ) {
                                                    Text(
                                                        text = "${call.name}()",
                                                        style = MaterialTheme.typography.labelSmall.copy(
                                                            fontFamily = FontFamily.Monospace,
                                                        ),
                                                        color = CareCompassColors.Ink,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    if (turn.text.isNotBlank()) {
                                        Text(
                                            text = turn.text,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = if (isUser) CareCompassColors.Paper else CareCompassColors.Ink,
                                        )
                                    }
                                }
                            }
                        }

                        if (state.pending) {
                            item {
                                Text(
                                    text = "Running 3-agent workflow… ${state.pendingElapsedSec}s",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = CareCompassColors.InkMuted,
                                )
                            }
                        }
                    }
                }

                if (state.streamError != null) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = CareCompassColors.FailRedBg,
                            border = BorderStroke(1.dp, CareCompassColors.FailRed),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = state.streamError,
                                style = MaterialTheme.typography.bodySmall,
                                color = CareCompassColors.FailRed,
                                modifier = Modifier.padding(10.dp),
                            )
                        }
                    }
                }
            }

            // Persistent composer with native Android voice input
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Ask the 3 agents about ${state.county.shortLabel}…") },
                    singleLine = true,
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier.weight(1f),
                )

                Surface(
                    shape = CircleShape,
                    color = CareCompassColors.Surface,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                ) {
                    IconButton(
                        enabled = !state.pending,
                        onClick = {
                            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                putExtra(
                                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
                                )
                                putExtra(RecognizerIntent.EXTRA_PROMPT, "Talk to Care Compass")
                            }
                            runCatching { speechLauncher.launch(intent) }
                        },
                    ) {
                        Icon(Icons.Rounded.Mic, contentDescription = "Voice input", tint = CareCompassColors.Ink)
                    }
                }

                Surface(
                    shape = CircleShape,
                    color = if (!state.pending && draft.isNotBlank()) CareCompassColors.Accent else CareCompassColors.SurfaceElevated,
                ) {
                    IconButton(
                        enabled = !state.pending && draft.isNotBlank(),
                        onClick = {
                            val msg = draft.trim()
                            draft = ""
                            activeTab = AgentSheetTab.CHAT
                            onSendPrompt(msg)
                        },
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.Send,
                            contentDescription = "Send prompt",
                            tint = CareCompassColors.Ink,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StagePill(title: String, state: StageState, modifier: Modifier = Modifier) {
    val (bg, dot, statusText) = when (state) {
        StageState.RUNNING -> Triple(CareCompassColors.AccentSoft, CareCompassColors.WarnAmber, "Working")
        StageState.DONE -> Triple(CareCompassColors.PassGreenBg, CareCompassColors.PassGreen, "Done")
        StageState.REVISE -> Triple(CareCompassColors.FailRedBg, CareCompassColors.FailRed, "Revise")
        StageState.IDLE -> Triple(CareCompassColors.Surface, CareCompassColors.InkBorder, "Waiting")
    }
    Column(
        modifier = modifier
            .background(bg, RoundedCornerShape(12.dp))
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(dot),
            )
            Text(title, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = CareCompassColors.Ink)
        }
        Text(statusText, style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
    }
}
