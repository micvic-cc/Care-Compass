package org.carecompass.android.ui.map

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.ui.theme.CareCompassColors
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun TractInspectorCard(
    tract: TractProperties,
    plan: AgentPlan?,
    audit: AgentAudit?,
    tractIndex: Map<String, TractProperties>,
    pending: Boolean,
    onClose: () -> Unit,
    onAssignToDay: (Int, TractProperties) -> Unit,
    onDrillStreet: (Int, String) -> Unit,
    onViewInPlan: () -> Unit,
    onReplanAroundTract: (TractProperties) -> Unit,
    modifier: Modifier = Modifier,
) {
    val stop = plan?.stops?.find { it.tractGeoid == tract.geoId }
    val finding = audit?.findings?.find { it.tractGeoid == tract.geoId }

    val plannedTracts = plan?.stops.orEmpty().mapNotNull { tractIndex[it.tractGeoid] }
    val avgUnins = plannedTracts.mapNotNull { it.pctUninsured }.takeIf { it.isNotEmpty() }?.average()
    val avgMob = plannedTracts.mapNotNull { it.pctMobilityDifficulty }.takeIf { it.isNotEmpty() }?.average()
    val avgKm = plannedTracts.mapNotNull { it.kmToSafetyNet }.takeIf { it.isNotEmpty() }?.average()

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = CareCompassColors.Paper,
        shadowElevation = 12.dp,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
    ) {
        Column(
            modifier = Modifier
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "TRACT ${tract.geoId} · POP ${fmtPop(tract.totalPopInt)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                    Text(
                        text = tract.displayTitle,
                        style = MaterialTheme.typography.titleLarge,
                        color = CareCompassColors.Ink,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                IconButton(onClick = onClose, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close inspector")
                }
            }

            if (stop != null) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusChip(
                        text = "Day ${stop.saturday} · Sat ${stop.saturday}",
                        bg = CareCompassColors.Accent,
                        fg = CareCompassColors.Ink,
                    )
                    StatusChip(
                        text = MetricConfig.formatResolutionScale(stop.resolution),
                        bg = CareCompassColors.Surface,
                        fg = CareCompassColors.InkMuted,
                    )
                    if (finding != null) {
                        val (bg, fg) = severityColors(finding.severity)
                        StatusChip(text = "Audit: ${finding.severity}", bg = bg, fg = fg)
                    }
                }
            }

            // Explicit Day 1–4 assignment bar
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(CareCompassColors.Surface, RoundedCornerShape(12.dp))
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = if (stop != null) {
                        "Selected for Day ${stop.saturday} — tap another day to move"
                    } else {
                        "Assign this neighborhood to a Saturday stop:"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = CareCompassColors.InkMuted,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    for (day in 1..4) {
                        val isAssigned = stop?.saturday == day
                        if (isAssigned) {
                            Button(
                                onClick = { onAssignToDay(day, tract) },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp),
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = CareCompassColors.Accent,
                                    contentColor = CareCompassColors.Ink,
                                ),
                            ) {
                                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(2.dp))
                                Text("D$day", style = MaterialTheme.typography.labelMedium)
                            }
                        } else {
                            OutlinedButton(
                                onClick = { onAssignToDay(day, tract) },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, CareCompassColors.InkBorder),
                            ) {
                                Text("Day $day", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                            }
                        }
                    }
                }
            }

            // 2x3 Metric Grid
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    MetricCell("Uninsured", fmtPct(tract.pctUninsured), Modifier.weight(1f))
                    MetricCell("No Transp", fmtPct(tract.pctLackTransport), Modifier.weight(1f))
                    MetricCell("Mobility", fmtPct(tract.pctMobilityDifficulty), Modifier.weight(1f))
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    MetricCell("No Vehicle HH", fmtPct(tract.effectiveNoVehiclePct), Modifier.weight(1f))
                    MetricCell(
                        "Safety-Net",
                        tract.kmToSafetyNet?.let { String.format(Locale.US, "%.2f km", it) } ?: "N/A",
                        Modifier.weight(1f),
                    )
                    if (tract.adaSubwayGapM != null) {
                        MetricCell("ADA Gap", "+${tract.adaSubwayGapM.roundToInt()} m", Modifier.weight(1f))
                    } else {
                        MetricCell(
                            "Extra km Unins",
                            tract.extraKmIfUninsured?.let { String.format(Locale.US, "+%.2f km", it) } ?: "N/A",
                            Modifier.weight(1f),
                        )
                    }
                }
            }

            if (stop == null && plannedTracts.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = CareCompassColors.Surface,
                ) {
                    Text(
                        text = "Why not in the current 4 stops? Planned stops average ${fmtPct(avgUnins)} uninsured, ${fmtPct(avgMob)} mobility difficulty, and ${avgKm?.let { String.format(Locale.US, "%.2f km", it) } ?: "—"} to safety-net care.",
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.Ink,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }

            if (!tract.nearestSubwayName.isNullOrBlank()) {
                val adaDesc = if (tract.nearestSubwayAda?.toInt() == 1) "ADA elevator" else "stairs only"
                val shelters = tract.busShelters400m?.toInt() ?: 0
                val stops400 = tract.busStops400m?.toInt() ?: 0
                Text(
                    text = "Nearest subway: ${tract.nearestSubwayName} ($adaDesc). Nearest ADA: ${tract.nearestAdaSubwayName ?: "N/A"}. Sheltered bus stops (400 m): $shelters / $stops400.",
                    style = MaterialTheme.typography.bodySmall,
                    color = CareCompassColors.InkMuted,
                )
            }

            if (stop != null) {
                stop.parking?.let { curb ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = CareCompassColors.AccentSoft,
                        border = BorderStroke(1.dp, CareCompassColors.Accent),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "SELECTED VAN CURB · ${kindBadgeLabel(curb.kind).uppercase()}",
                                style = MaterialTheme.typography.labelSmall,
                                color = CareCompassColors.InkMuted,
                            )
                            Text(
                                text = curb.label,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = CareCompassColors.Ink,
                            )
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(
                        onClick = { onDrillStreet(stop.saturday, tract.geoId) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text("Zoom to Street Level & Pick Van Curb →", fontWeight = FontWeight.SemiBold)
                    }
                    OutlinedButton(
                        onClick = onViewInPlan,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, CareCompassColors.InkBorder),
                    ) {
                        Text("View Day ${stop.saturday} schedule & audit details", color = CareCompassColors.Ink)
                    }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(
                        onClick = { onDrillStreet(0, tract.geoId) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text("Zoom to Street Level & Street Addresses →", fontWeight = FontWeight.SemiBold)
                    }
                    OutlinedButton(
                        onClick = { onReplanAroundTract(tract) },
                        enabled = !pending,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, CareCompassColors.InkBorder),
                    ) {
                        Text(
                            if (pending) "Agents Working…" else "Re-run 4-Saturday plan prioritizing this area",
                            color = CareCompassColors.Ink,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricCell(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .background(CareCompassColors.Surface, RoundedCornerShape(10.dp))
            .padding(horizontal = 8.dp, vertical = 7.dp),
    ) {
        Text(
            text = label.uppercase(),
            style = MaterialTheme.typography.labelSmall,
            color = CareCompassColors.InkMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.titleMedium,
            color = CareCompassColors.Ink,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
fun StatusChip(text: String, bg: Color, fg: Color, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .background(bg, RoundedCornerShape(999.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            color = fg,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

fun severityColors(severity: String): Pair<Color, Color> = when (severity.lowercase()) {
    "fail" -> CareCompassColors.FailRedBg to CareCompassColors.FailRed
    "warn" -> CareCompassColors.WarnAmberBg to CareCompassColors.WarnAmber
    "pass" -> CareCompassColors.PassGreenBg to CareCompassColors.PassGreen
    else -> CareCompassColors.Surface to CareCompassColors.InkMuted
}

private fun fmtPct(v: Double?): String =
    if (v == null) "N/A" else String.format(Locale.US, "%.1f%%", v)

private fun fmtPop(v: Int?): String =
    if (v == null) "N/A" else NumberFormat.getIntegerInstance(Locale.US).format(v)
