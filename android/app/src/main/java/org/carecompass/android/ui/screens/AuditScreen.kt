package org.carecompass.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.AuditGroupRow
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.ui.ClinicWorkspaceUiState
import org.carecompass.android.ui.map.CountySegmentedPill
import org.carecompass.android.ui.map.StatusChip
import org.carecompass.android.ui.map.severityColors
import org.carecompass.android.ui.theme.CareCompassColors
import java.text.NumberFormat
import java.util.Locale

@Composable
fun AuditScreen(
    state: ClinicWorkspaceUiState,
    onSwitchCounty: (CountyKey) -> Unit,
    onRunAudit: (String) -> Unit,
    onInspectOnMap: (String) -> Unit,
    onOpenSchedule: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val audit = state.audit
    val caveats = state.mapData?.caveats
    val defaultPrompt = MetricConfig.demoPrompts(state.county).first()

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(CareCompassColors.Surface)
            .statusBarsPadding(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "EQUITY AUDIT & RESOLUTION RIGOR",
                    style = MaterialTheme.typography.labelSmall,
                    color = CareCompassColors.InkMuted,
                )
                Text(
                    text = "Accountability & Equity Audit",
                    style = MaterialTheme.typography.headlineSmall,
                    color = CareCompassColors.Ink,
                )
                Text(
                    text = "Race is excluded from placing inputs and evaluated separately by an isolated Equity Auditor agent.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = CareCompassColors.InkMuted,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CountySegmentedPill(selected = state.county, onSelect = onSwitchCounty)
                    Button(
                        onClick = { onRunAudit(defaultPrompt) },
                        enabled = !state.pending,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text(
                            text = when {
                                state.pending -> "Auditing (${state.pendingElapsedSec}s)…"
                                audit != null -> "Re-run Audit"
                                else -> "Run Audit"
                            },
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }

        // Architectural isolation summary
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = CareCompassColors.Paper,
                border = BorderStroke(1.dp, CareCompassColors.InkLine),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "MULTI-AGENT ISOLATION BOUNDARY",
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                    ArchRow("1. Placing Planner", "Denied race/ethnicity; reads burden, access, and transit only.")
                    ArchRow("2. Equity Auditor", "Isolated context; audits selected stops against Census/SVI demographics.")
                    ArchRow("3. Outreach Writer", "Plain-language EN/ES flyers informed by limited-English & no-internet flags.")
                }
            }
        }

        if (audit == null) {
            item {
                EmptyPlanHero(
                    title = if (state.pending) {
                        "Running isolated Equity Audit for ${state.countyLabel}…"
                    } else {
                        "No equity audit run yet for ${state.countyLabel}"
                    },
                    description = "Run the 3-agent pipeline to inspect group representation ratios, outreach barriers, and stop-by-stop audit verdicts.",
                    buttonLabel = if (state.pending) "Auditing…" else "Run Plan & Equity Audit",
                    pending = state.pending,
                    onAction = { onRunAudit(defaultPrompt) },
                )
            }
        } else {
            // Verdict banner
            item {
                val isRevise = audit.verdict == "revise"
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = if (isRevise) CareCompassColors.FailRedBg else CareCompassColors.PassGreenBg,
                    border = BorderStroke(1.5.dp, if (isRevise) CareCompassColors.FailRed else CareCompassColors.PassGreen),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            StatusChip(
                                text = if (isRevise) "Revision Flagged" else "Approved",
                                bg = if (isRevise) CareCompassColors.FailRed else CareCompassColors.PassGreen,
                                fg = CareCompassColors.Paper,
                            )
                            audit.rankingLabel?.let {
                                Text(
                                    text = it,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (isRevise) CareCompassColors.FailRed else CareCompassColors.PassGreen,
                                )
                            }
                        }
                        Text(
                            text = if (isRevise) {
                                "Auditor Disagreed with Draft Plan — Revision Required"
                            } else {
                                "Plan Passed Isolated Demographic & Equity Audit"
                            },
                            style = MaterialTheme.typography.titleLarge,
                            color = CareCompassColors.Ink,
                        )
                        audit.summary?.let {
                            Text(text = it, style = MaterialTheme.typography.bodyMedium, color = CareCompassColors.Ink)
                        }
                    }
                }
            }

            // Catchment Reach + Outreach Barriers
            if (audit.overallCoverage != null || audit.communication != null) {
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KpiTile(
                            label = "HIGH-NEED REACH",
                            value = audit.overallCoverage?.let { String.format(Locale.US, "%.1f%%", it * 100) } ?: "—",
                            hint = "${fmtInt(audit.highNeedReached)} of ${fmtInt(audit.highNeedResidents)}",
                            modifier = Modifier.weight(1f),
                        )
                        KpiTile(
                            label = "OUTREACH BARRIERS",
                            value = audit.communication?.pctLimitedEnglishNearStops?.let {
                                String.format(Locale.US, "%.1f%% LEP", it)
                            } ?: "—",
                            hint = audit.communication?.pctNoInternetNearStops?.let {
                                String.format(Locale.US, "%.1f%% no internet near stops", it)
                            } ?: "Printed flyers advised",
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            // Demographic parity cards
            val groups = audit.groups.orEmpty()
            if (groups.isNotEmpty()) {
                item {
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = CareCompassColors.Paper,
                        border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text(
                                text = "DEMOGRAPHIC REPRESENTATION VS HIGH-NEED BASELINE",
                                style = MaterialTheme.typography.labelSmall,
                                color = CareCompassColors.InkMuted,
                            )
                            audit.guideRule?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.InkMuted)
                            }
                            groups.forEach { group ->
                                ParityGroupCard(group)
                            }
                        }
                    }
                }
            }

            // Stop-by-stop verification
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Audited Census Tracts (${audit.findings.size})",
                        style = MaterialTheme.typography.titleMedium,
                        color = CareCompassColors.Ink,
                    )
                    OutlinedButton(
                        onClick = onOpenSchedule,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text("Schedule →", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                    }
                }
            }

            items(audit.findings, key = { it.tractGeoid }) { finding ->
                val tract = state.tractIndex[finding.tractGeoid]
                val (bg, fg) = severityColors(finding.severity)
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = CareCompassColors.Paper,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = tract?.displayTitle ?: "Tract ${finding.tractGeoid}",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = CareCompassColors.Ink,
                                )
                                Text(
                                    text = finding.tractGeoid,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = CareCompassColors.InkMuted,
                                )
                            }
                            StatusChip(text = finding.severity.uppercase(), bg = bg, fg = fg)
                        }
                        Text(finding.detail, style = MaterialTheme.typography.bodyMedium, color = CareCompassColors.Ink)
                        OutlinedButton(
                            onClick = { onInspectOnMap(finding.tractGeoid) },
                            shape = RoundedCornerShape(999.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        ) {
                            Text("Inspect on Map →", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                        }
                    }
                }
            }
        }

        // Spatial Resolution Honesty ("What We Could Not Tell You")
        if (caveats != null) {
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = CareCompassColors.Paper,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(
                            text = "RESOLUTION HONESTY · ${state.countyLabel.uppercase()}",
                            style = MaterialTheme.typography.labelSmall,
                            color = CareCompassColors.InkMuted,
                        )
                        Text(
                            text = "What We Could Not Tell You",
                            style = MaterialTheme.typography.titleLarge,
                            color = CareCompassColors.Ink,
                        )
                        CaveatRow(
                            scale = "12 km EPA Grid",
                            title = "Air Quality (PM2.5)",
                            body = "p90/p10 ratio is ${caveats.pm25P90ToP10 ?: "—"}× (${caveats.pm25Min ?: "—"}–${caveats.pm25Max ?: "—"} µg/m³). A 12 km modeling cell covers dozens of tracts and cannot rank neighborhoods.",
                        )
                        CaveatRow(
                            scale = "Multi-County HSA",
                            title = "Respiratory Surveillance",
                            body = "${caveats.diseaseUsableWeeks} / ${caveats.diseaseTotalWeeks} usable weeks${caveats.hsaCounties?.let { " across $it" }.orEmpty()}. Never used for tract-level claims.",
                        )
                        CaveatRow(
                            scale = "HRSA Designations",
                            title = "Shortage Areas vs. Facilities",
                            body = "${caveats.liveShortageAreas} shortage areas kept strictly separate from ${caveats.shortageFacilities} shortage facilities.",
                        )
                        CaveatRow(
                            scale = "Facility Points",
                            title = "Federal-Only Upper Bounds",
                            body = "Straight-line distance to CMS/HRSA facilities only (max ${caveats.maxKmToSafetyNet ?: "—"} km; ${caveats.tractsWithSafetyNetGap} tracts have a safety-net gap).",
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ArchRow(title: String, detail: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(CareCompassColors.Surface, RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = CareCompassColors.Ink)
        Text(detail, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.InkMuted)
    }
}

@Composable
private fun ParityGroupCard(group: AuditGroupRow) {
    val ratio = group.representation
    val isBreach = group.judged && ratio != null && ratio < 0.8
    val fillFraction = ((ratio ?: 0.0) / 1.5).coerceIn(0.0, 1.0).toFloat()
    val floorFraction = (0.8 / 1.5).toFloat()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(CareCompassColors.Surface, RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(group.group, style = MaterialTheme.typography.titleMedium, color = CareCompassColors.Ink)
            when {
                !group.judged -> StatusChip("Below floor", CareCompassColors.SurfaceElevated, CareCompassColors.InkMuted)
                isBreach -> StatusChip("Breach", CareCompassColors.FailRedBg, CareCompassColors.FailRed)
                else -> StatusChip("Pass", CareCompassColors.PassGreenBg, CareCompassColors.PassGreen)
            }
        }

        if (ratio != null) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(10.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(CareCompassColors.SurfaceElevated),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(fillFraction)
                            .fillMaxHeight()
                            .background(if (isBreach) CareCompassColors.FailRed else CareCompassColors.PassGreen),
                    )
                    // 0.80 equity floor tick mark
                    Row(Modifier.fillMaxSize()) {
                        Box(Modifier.weight(floorFraction))
                        Box(
                            Modifier
                                .width(2.dp)
                                .fillMaxHeight()
                                .background(CareCompassColors.FailRed),
                        )
                        Box(Modifier.weight(1f - floorFraction))
                    }
                }
                Text(
                    text = String.format(Locale.US, "%.2f×", ratio),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = CareCompassColors.Ink,
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("County ${fmtShare(group.shareOfCounty)}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
            Text("High-Need ${fmtShare(group.shareOfHighNeed)}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
            Text("Reached ${fmtShare(group.shareOfReached)}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
        }
    }
}

@Composable
private fun CaveatRow(scale: String, title: String, body: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(CareCompassColors.Surface, RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        StatusChip(scale, CareCompassColors.Paper, CareCompassColors.InkMuted)
        Text(title, style = MaterialTheme.typography.titleMedium, color = CareCompassColors.Ink)
        Text(body, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.InkMuted)
    }
}

private fun fmtShare(v: Double?): String =
    if (v == null) "—" else String.format(Locale.US, "%.1f%%", v * 100)

private fun fmtInt(v: Double?): String =
    if (v == null) "—" else NumberFormat.getIntegerInstance(Locale.US).format(v.toLong())
