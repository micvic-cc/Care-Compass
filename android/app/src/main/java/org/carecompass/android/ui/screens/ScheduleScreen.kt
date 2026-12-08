package org.carecompass.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.carecompass.android.R
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.PlanStop
import org.carecompass.android.ui.ClinicWorkspaceUiState
import org.carecompass.android.ui.map.CountySegmentedPill
import org.carecompass.android.ui.map.StatusChip
import org.carecompass.android.ui.map.severityColors
import org.carecompass.android.ui.theme.CareCompassColors
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun ScheduleScreen(
    state: ClinicWorkspaceUiState,
    onSwitchCounty: (CountyKey) -> Unit,
    onRunPlan: (String) -> Unit,
    onSwapDays: (Int, Int) -> Unit,
    onInspectOnMap: (String) -> Unit,
    onDrillStreet: (Int, String) -> Unit,
    onOpenAudit: () -> Unit,
    onOpenFlyers: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val stops = state.plan?.stops.orEmpty()
    val findingByTract = state.audit?.findings?.associateBy { it.tractGeoid }.orEmpty()

    val directPop = stops.sumOf { state.tractIndex[it.tractGeoid]?.totalPopInt ?: 0 }
    val uninsVals = stops.mapNotNull { state.tractIndex[it.tractGeoid]?.pctUninsured }
    val avgUninsured = uninsVals.takeIf { it.isNotEmpty() }?.average()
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
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "DEPLOYMENT CALENDAR",
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                    state.streamSource?.let { src ->
                        StatusChip(
                            text = if (src == "agent") "Live ADK" else "Demo SSE",
                            bg = if (src == "agent") CareCompassColors.PassGreenBg else CareCompassColors.SurfaceElevated,
                            fg = if (src == "agent") CareCompassColors.PassGreen else CareCompassColors.InkMuted,
                        )
                    }
                }
                Text(
                    text = "Four-Saturday Mobile Clinic Schedule",
                    style = MaterialTheme.typography.headlineSmall,
                    color = CareCompassColors.Ink,
                )
                Text(
                    text = "One van, four Saturdays (9:00 AM – 2:00 PM) in ${state.countyLabel}.",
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
                        onClick = { onRunPlan(defaultPrompt) },
                        enabled = !state.pending,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text(
                            text = when {
                                state.pending -> "Working (${state.pendingElapsedSec}s)…"
                                stops.isNotEmpty() -> "Re-run Plan"
                                else -> "Generate Plan"
                            },
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }

        if (stops.isEmpty()) {
            item {
                EmptyPlanHero(
                    title = if (state.pending) {
                        "Building 4-Saturday schedule for ${state.countyLabel}…"
                    } else {
                        "No Saturday schedule yet for ${state.countyLabel}"
                    },
                    description = "Run the 3-agent pipeline (Planner → Isolated Equity Auditor → Bilingual Explainer) to generate four ranked stops with tract-level evidence.",
                    buttonLabel = if (state.pending) "Agents Working…" else "Generate 4-Saturday Plan",
                    pending = state.pending,
                    onAction = { onRunPlan(defaultPrompt) },
                )
            }
        } else {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KpiTile(
                            label = "SCHEDULED STOPS",
                            value = "${stops.size} Saturdays",
                            hint = "9:00 AM – 2:00 PM",
                            modifier = Modifier.weight(1f),
                        )
                        KpiTile(
                            label = "DIRECT RESIDENTS",
                            value = formatInt(directPop),
                            hint = state.audit?.catchmentResidents?.let { "${formatInt(it.toInt())} in catchment" }
                                ?: "4 selected tracts",
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KpiTile(
                            label = "AVG UNINSURED",
                            value = avgUninsured?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—",
                            hint = "CDC PLACES modeled",
                            modifier = Modifier.weight(1f),
                        )
                        KpiTile(
                            label = "EQUITY AUDIT",
                            value = when (state.audit?.verdict) {
                                "approve" -> "Approved"
                                "revise" -> "Revise Flagged"
                                else -> "Pending"
                            },
                            hint = "Isolated demographic check",
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            items(stops, key = { "${it.saturday}-${it.tractGeoid}" }) { stop ->
                val tract = state.tractIndex[stop.tractGeoid]
                val finding = findingByTract[stop.tractGeoid]
                ScheduleStopCard(
                    stop = stop,
                    county = state.county,
                    tract = tract,
                    findingSeverity = finding?.severity,
                    onSwapPrev = if (stop.saturday > 1) {
                        { onSwapDays(stop.saturday, stop.saturday - 1) }
                    } else null,
                    onSwapNext = if (stop.saturday < 4) {
                        { onSwapDays(stop.saturday, stop.saturday + 1) }
                    } else null,
                    onDrillStreet = { onDrillStreet(stop.saturday, stop.tractGeoid) },
                    onInspectOnMap = { onInspectOnMap(stop.tractGeoid) },
                )
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = onOpenAudit,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, CareCompassColors.InkBorder),
                    ) {
                        Text("Review Audit →", color = CareCompassColors.Ink)
                    }
                    Button(
                        onClick = onOpenFlyers,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text("Bilingual Flyers →", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun ScheduleStopCard(
    stop: PlanStop,
    county: CountyKey,
    tract: org.carecompass.android.data.model.TractProperties?,
    findingSeverity: String?,
    onSwapPrev: (() -> Unit)?,
    onSwapNext: (() -> Unit)?,
    onDrillStreet: () -> Unit,
    onInspectOnMap: () -> Unit,
) {
    val borderColor = if (findingSeverity == "fail") CareCompassColors.FailRed else CareCompassColors.InkLine
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = CareCompassColors.Paper,
        border = BorderStroke(if (findingSeverity == "fail") 1.5.dp else 1.dp, borderColor),
        shadowElevation = 2.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StatusChip(
                        text = "Day ${stop.saturday} · Sat ${stop.saturday}",
                        bg = CareCompassColors.Accent,
                        fg = CareCompassColors.Ink,
                    )
                    Text(
                        text = stop.tractGeoid,
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                }
                if (findingSeverity != null) {
                    val (bg, fg) = severityColors(findingSeverity)
                    StatusChip(text = "Audit: $findingSeverity", bg = bg, fg = fg)
                }
            }

            Text(
                text = tract?.displayTitle ?: "Census Tract ${stop.tractGeoid}",
                style = MaterialTheme.typography.titleLarge,
                color = CareCompassColors.Ink,
            )

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StatusChip(
                    text = "Scale: ${MetricConfig.formatResolutionScale(stop.resolution)}",
                    bg = CareCompassColors.Surface,
                    fg = CareCompassColors.InkMuted,
                )
                tract?.maxHpsaScore?.let { score ->
                    StatusChip(
                        text = "HPSA ${score.roundToInt()}",
                        bg = CareCompassColors.Surface,
                        fg = CareCompassColors.InkMuted,
                    )
                }
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                MiniStat("Pop", tract?.totalPopInt?.let(::formatInt) ?: "—", Modifier.weight(1f))
                MiniStat(
                    "Unins.",
                    tract?.pctUninsured?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—",
                    Modifier.weight(1f),
                )
                MiniStat(
                    "No Car",
                    tract?.effectiveNoVehiclePct?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—",
                    Modifier.weight(1f),
                )
                val fourthLabel = if (county == CountyKey.BRONX) "ADA Gap" else "Safety-Net"
                val fourthVal = if (county == CountyKey.BRONX) {
                    tract?.adaSubwayGapM?.let { "+${it.roundToInt()}m" } ?: "—"
                } else {
                    tract?.kmToSafetyNet?.let { String.format(Locale.US, "%.1fkm", it) } ?: "—"
                }
                MiniStat(fourthLabel, fourthVal, Modifier.weight(1f))
            }

            Text(
                text = stop.reason,
                style = MaterialTheme.typography.bodyMedium,
                color = CareCompassColors.Ink,
            )

            stop.parking?.let { curb ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = CareCompassColors.AccentSoft,
                    border = BorderStroke(1.dp, CareCompassColors.Accent),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = "VAN CURB ADDRESS",
                            style = MaterialTheme.typography.labelSmall,
                            color = CareCompassColors.InkMuted,
                        )
                        Text(
                            text = curb.label,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = CareCompassColors.Ink,
                        )
                        if (curb.cornerOrBay.isNotBlank()) {
                            Text(
                                text = curb.cornerOrBay,
                                style = MaterialTheme.typography.bodySmall,
                                color = CareCompassColors.InkMuted,
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (onSwapPrev != null) {
                    OutlinedButton(
                        onClick = onSwapPrev,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text("← D${stop.saturday - 1}", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                    }
                }
                if (onSwapNext != null) {
                    OutlinedButton(
                        onClick = onSwapNext,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        shape = RoundedCornerShape(999.dp),
                    ) {
                        Text("D${stop.saturday + 1} →", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                    }
                }
                Spacer(Modifier.weight(1f))
                Button(
                    onClick = onDrillStreet,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    shape = RoundedCornerShape(999.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = CareCompassColors.Accent,
                        contentColor = CareCompassColors.Ink,
                    ),
                ) {
                    Text(
                        text = if (stop.parking != null) "Street Curb →" else "Pick Curb →",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
fun EmptyPlanHero(
    title: String,
    description: String,
    buttonLabel: String,
    pending: Boolean,
    onAction: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = CareCompassColors.Paper,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Image(
                painter = painterResource(id = R.drawable.cubby_portrait),
                contentDescription = "Cubby the Care Compass mascot",
                modifier = Modifier
                    .size(88.dp)
                    .clip(CircleShape)
                    .background(CareCompassColors.Surface),
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = CareCompassColors.Ink,
            )
            Text(
                text = description,
                style = MaterialTheme.typography.bodyMedium,
                color = CareCompassColors.InkMuted,
            )
            Button(
                onClick = onAction,
                enabled = !pending,
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = CareCompassColors.Accent,
                    contentColor = CareCompassColors.Ink,
                ),
            ) {
                Text(buttonLabel, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
fun KpiTile(label: String, value: String, hint: String, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = CareCompassColors.Paper,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
            Text(value, style = MaterialTheme.typography.titleLarge, color = CareCompassColors.Ink, fontWeight = FontWeight.Bold)
            Text(hint, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.InkMuted)
        }
    }
}

@Composable
private fun MiniStat(label: String, value: String, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .background(CareCompassColors.Surface, RoundedCornerShape(10.dp))
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        Column {
            Text(
                text = label.uppercase(),
                style = MaterialTheme.typography.labelSmall,
                color = CareCompassColors.InkMuted,
                maxLines = 1,
                softWrap = false,
            )
            Spacer(Modifier.height(1.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = CareCompassColors.Ink,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

private fun formatInt(value: Int): String = NumberFormat.getIntegerInstance(Locale.US).format(value)
