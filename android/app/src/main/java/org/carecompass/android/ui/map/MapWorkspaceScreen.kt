package org.carecompass.android.ui.map

import android.graphics.Color as AndroidColor
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.BasemapMode
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.ui.ClinicWorkspaceUiState
import org.carecompass.android.ui.MapPointCallout
import org.carecompass.android.ui.theme.CareCompassColors

@Composable
fun MapWorkspaceScreen(
    state: ClinicWorkspaceUiState,
    onSwitchCounty: (CountyKey) -> Unit,
    onSelectMetric: (org.carecompass.android.data.model.ChoroplethMetric) -> Unit,
    onToggleSubways: () -> Unit,
    onToggleClinics: () -> Unit,
    onCycleBasemap: () -> Unit,
    onToggleAerial: () -> Unit,
    onSelectTractId: (String) -> Unit,
    onCloseTract: () -> Unit,
    onPointCallout: (MapPointCallout?) -> Unit,
    onAssignToDay: (Int, TractProperties) -> Unit,
    onDrillStreet: (Int, String) -> Unit,
    onCloseStreet: () -> Unit,
    onSelectParking: (Int, ParkingSpot) -> Unit,
    onToggleDropPin: () -> Unit,
    onDropCustomPin: (Double, Double) -> Unit,
    onReplanAroundTract: (TractProperties) -> Unit,
    onOpenAgentSheet: (openPlanTab: Boolean) -> Unit,
    onOpenSettings: () -> Unit,
    onRefreshData: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var metricMenuOpen by remember { mutableStateOf(false) }
    var showLegend by remember { mutableStateOf(false) }

    val activeMetricSpec = MetricConfig.specFor(state.metric)

    val fabLabel = when {
        state.pending -> "Agents working (${state.pendingElapsedSec}s)…"
        state.plan != null && state.plan.stops.isNotEmpty() -> {
            val status = when (state.audit?.verdict) {
                "approve" -> "Approved"
                "revise" -> "Revise"
                else -> "Plan"
            }
            "${state.plan.stops.size} Stops · $status"
        }
        else -> "Agents & Plan"
    }

    val fabDotColor = when {
        state.pending -> CareCompassColors.Accent
        state.audit?.verdict == "approve" -> CareCompassColors.PassGreen
        state.audit?.verdict == "revise" -> CareCompassColors.FailRed
        else -> CareCompassColors.Accent
    }

    Box(modifier = modifier.fillMaxSize()) {
        // Full-bleed native MapLibre GL Choropleth & Street Drill-Down Canvas
        MapLibreChoroplethView(
            county = state.county,
            data = state.mapData,
            metric = state.metric,
            showSubways = state.showSubways,
            showClinics = state.showClinics,
            basemapMode = state.basemapMode,
            plan = state.plan,
            audit = state.audit,
            tractIndex = state.tractIndex,
            selectedTractId = state.selectedTract?.geoId,
            streetFocus = state.streetFocus,
            activeStreetSpot = state.activeStreetSpot,
            droppingCustomPin = state.droppingCustomPin,
            focusRequest = state.focusRequest,
            overviewSeq = state.overviewSeq,
            onSelectTractId = onSelectTractId,
            onSelectParkingCandidate = { candId ->
                val sf = state.streetFocus ?: return@MapLibreChoroplethView
                val match = sf.candidates.find { it.id == candId } ?: return@MapLibreChoroplethView
                onSelectParking(sf.day, match)
            },
            onDropCustomPin = onDropCustomPin,
            onPointCallout = onPointCallout,
            modifier = Modifier.fillMaxSize(),
        )

        // Top Floating Controls Overlay
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Row 1: County segmented toggle + Metric picker + Settings button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CountySegmentedPill(
                    selected = state.county,
                    onSelect = onSwitchCounty,
                )

                // Metric Selector Dropdown
                Box(modifier = Modifier.weight(1f)) {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { metricMenuOpen = true },
                        shape = RoundedCornerShape(999.dp),
                        color = CareCompassColors.Paper.copy(alpha = 0.96f),
                        shadowElevation = 4.dp,
                        border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = activeMetricSpec.shortLabel,
                                style = MaterialTheme.typography.labelMedium,
                                color = CareCompassColors.Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                imageVector = Icons.Rounded.ArrowDropDown,
                                contentDescription = "Select metric",
                                modifier = Modifier.size(18.dp),
                                tint = CareCompassColors.Ink,
                            )
                        }
                    }

                    DropdownMenu(
                        expanded = metricMenuOpen,
                        onDismissRequest = { metricMenuOpen = false },
                        containerColor = CareCompassColors.Paper,
                    ) {
                        MetricConfig.orderedMetrics.forEach { metricKey ->
                            val spec = MetricConfig.specFor(metricKey)
                            val disabled = spec.bronxOnly && state.county != CountyKey.BRONX
                            DropdownMenuItem(
                                enabled = !disabled,
                                text = {
                                    Column {
                                        Text(
                                            text = spec.label + if (disabled) " (Bronx only)" else "",
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = if (metricKey == state.metric) FontWeight.Bold else FontWeight.Normal,
                                        )
                                        Text(
                                            text = spec.scaleTag,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = CareCompassColors.InkMuted,
                                        )
                                    }
                                },
                                onClick = {
                                    metricMenuOpen = false
                                    onSelectMetric(metricKey)
                                },
                            )
                        }
                    }
                }

                // Server / Data Settings button
                Surface(
                    shape = CircleShape,
                    color = CareCompassColors.Paper.copy(alpha = 0.96f),
                    shadowElevation = 4.dp,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                ) {
                    IconButton(onClick = onOpenSettings, modifier = Modifier.size(38.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Settings,
                            contentDescription = "Server & Data Settings",
                            tint = CareCompassColors.Ink,
                            modifier = Modifier.size(19.dp),
                        )
                    }
                }
            }

            // Row 2: Layer toggle chip strip (Subways ADA, Care Sites, Legend, Basemap, Data source)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LayerChip(
                    label = "Subways (ADA)",
                    dotColor = CareCompassColors.PassGreen,
                    active = state.showSubways && state.county == CountyKey.BRONX,
                    enabled = state.county == CountyKey.BRONX,
                    onClick = onToggleSubways,
                )
                LayerChip(
                    label = "Care Sites",
                    dotColor = CareCompassColors.ClinicBlue,
                    active = state.showClinics,
                    enabled = true,
                    onClick = onToggleClinics,
                )
                LayerChip(
                    label = "Legend",
                    dotColor = null,
                    active = showLegend,
                    enabled = true,
                    onClick = { showLegend = !showLegend },
                )
                LayerChip(
                    label = state.basemapMode.label,
                    dotColor = null,
                    active = state.basemapMode != BasemapMode.USGS_TOPO,
                    enabled = true,
                    onClick = onCycleBasemap,
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (state.mapFromLiveServer) CareCompassColors.PassGreenBg else CareCompassColors.Surface.copy(alpha = 0.95f),
                    shadowElevation = 2.dp,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    modifier = Modifier.clickable { onRefreshData() },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh map data",
                            modifier = Modifier.size(13.dp),
                            tint = if (state.mapFromLiveServer) CareCompassColors.PassGreen else CareCompassColors.InkMuted,
                        )
                        Text(
                            text = if (state.mapFromLiveServer) "Live BQ" else "Bundled BQ",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (state.mapFromLiveServer) CareCompassColors.PassGreen else CareCompassColors.InkMuted,
                        )
                    }
                }
            }

            if (state.droppingCustomPin) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = CareCompassColors.Accent,
                    shadowElevation = 6.dp,
                    border = BorderStroke(1.5.dp, CareCompassColors.Ink),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Tap any street or curb on the map to snap a custom van pin.",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = CareCompassColors.Ink,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                    )
                }
            }

            // Loading / Status pill
            if (state.mapLoading) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = CareCompassColors.Paper.copy(alpha = 0.95f),
                    shadowElevation = 3.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        Text(
                            text = "Loading census tracts for ${state.countyLabel}…",
                            style = MaterialTheme.typography.labelSmall,
                        )
                    }
                }
            } else if (state.mapError != null) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = CareCompassColors.FailRedBg,
                    border = BorderStroke(1.dp, CareCompassColors.FailRed),
                ) {
                    Text(
                        text = state.mapError,
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.FailRed,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            } else if (state.pointCallout != null) {
                PointCalloutBanner(
                    callout = state.pointCallout,
                    onDismiss = { onPointCallout(null) },
                )
            }
        }

        // Bottom Overlay: Street Parking Drill-Down OR Tract Inspector OR Legend Card + Floating Agents FAB
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            AnimatedVisibility(
                visible = state.streetFocus != null,
                enter = slideInVertically { it / 2 } + fadeIn(),
                exit = slideOutVertically { it / 2 } + fadeOut(),
            ) {
                val sf = state.streetFocus
                if (sf != null) {
                    StreetParkingPanel(
                        streetFocus = sf,
                        tract = state.tractIndex[sf.geoid],
                        activeSpot = state.activeStreetSpot,
                        aerialView = state.basemapMode == BasemapMode.USGS_AERIAL,
                        droppingCustomPin = state.droppingCustomPin,
                        pinningCurb = state.pinningCurb,
                        onToggleAerial = onToggleAerial,
                        onToggleDropPin = onToggleDropPin,
                        onSelectSpot = { spot -> onSelectParking(sf.day, spot) },
                        onClose = onCloseStreet,
                        modifier = Modifier.heightIn(max = 390.dp),
                    )
                }
            }

            AnimatedVisibility(
                visible = state.selectedTract != null && state.streetFocus == null,
                enter = slideInVertically { it / 2 } + fadeIn(),
                exit = slideOutVertically { it / 2 } + fadeOut(),
            ) {
                val tract = state.selectedTract
                if (tract != null) {
                    TractInspectorCard(
                        tract = tract,
                        plan = state.plan,
                        audit = state.audit,
                        tractIndex = state.tractIndex,
                        pending = state.pending,
                        onClose = onCloseTract,
                        onAssignToDay = onAssignToDay,
                        onDrillStreet = onDrillStreet,
                        onViewInPlan = { onOpenAgentSheet(true) },
                        onReplanAroundTract = onReplanAroundTract,
                        modifier = Modifier.heightIn(max = 430.dp),
                    )
                }
            }

            AnimatedVisibility(
                visible = showLegend && state.selectedTract == null && state.streetFocus == null,
                enter = fadeIn(),
                exit = fadeOut(),
            ) {
                LegendCard(
                    spec = activeMetricSpec,
                    tractCount = state.mapData?.tracts?.features?.size ?: 0,
                    isLive = state.mapFromLiveServer,
                    onClose = { showLegend = false },
                )
            }

            if (state.selectedTract == null && state.streetFocus == null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                ) {
                    ExtendedFloatingActionButton(
                        onClick = { onOpenAgentSheet(state.plan != null) },
                        shape = RoundedCornerShape(999.dp),
                        containerColor = CareCompassColors.Ink,
                        contentColor = CareCompassColors.Paper,
                        icon = {
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .clip(CircleShape)
                                    .background(fabDotColor),
                            )
                        },
                        text = {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.SmartToy,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(fabLabel, fontWeight = FontWeight.SemiBold)
                            }
                        },
                    )
                }
            }
        }
    }
}

@Composable
fun CountySegmentedPill(
    selected: CountyKey,
    onSelect: (CountyKey) -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(999.dp),
        color = CareCompassColors.Paper.copy(alpha = 0.96f),
        shadowElevation = 4.dp,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
    ) {
        Row(
            modifier = Modifier.padding(3.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            CountyKey.entries.forEach { key ->
                val isSelected = key == selected
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (isSelected) CareCompassColors.Ink else Color.Transparent)
                        .clickable { onSelect(key) }
                        .padding(horizontal = 11.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = key.shortLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (isSelected) CareCompassColors.Paper else CareCompassColors.Ink,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun LayerChip(
    label: String,
    dotColor: Color?,
    active: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val bg = when {
        !enabled -> CareCompassColors.Surface.copy(alpha = 0.6f)
        active -> CareCompassColors.Ink
        else -> CareCompassColors.Paper.copy(alpha = 0.95f)
    }
    val fg = when {
        !enabled -> CareCompassColors.InkMuted.copy(alpha = 0.5f)
        active -> CareCompassColors.Paper
        else -> CareCompassColors.Ink
    }
    Surface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(999.dp),
        color = bg,
        shadowElevation = if (enabled) 2.dp else 0.dp,
        border = BorderStroke(1.dp, if (active) CareCompassColors.Ink else CareCompassColors.InkLine),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (dotColor != null) {
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(if (enabled) dotColor else dotColor.copy(alpha = 0.35f)),
                )
            } else {
                Icon(
                    imageVector = if (label.contains("Map") || label.contains("USGS")) Icons.Rounded.Map else Icons.Rounded.Layers,
                    contentDescription = null,
                    modifier = Modifier.size(13.dp),
                    tint = fg,
                )
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = fg,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
private fun PointCalloutBanner(
    callout: MapPointCallout,
    onDismiss: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = CareCompassColors.Paper.copy(alpha = 0.97f),
        shadowElevation = 6.dp,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = callout.title,
                        style = MaterialTheme.typography.titleMedium,
                        color = CareCompassColors.Ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    StatusChip(
                        text = callout.badge,
                        bg = if (callout.isPositive) CareCompassColors.PassGreenBg else CareCompassColors.FailRedBg,
                        fg = if (callout.isPositive) CareCompassColors.PassGreen else CareCompassColors.FailRed,
                    )
                }
                Text(
                    text = callout.subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = CareCompassColors.InkMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Rounded.Close, contentDescription = "Dismiss callout", modifier = Modifier.size(16.dp))
            }
        }
    }
}

@Composable
private fun LegendCard(
    spec: org.carecompass.android.data.model.MetricSpec,
    tractCount: Int,
    isLive: Boolean,
    onClose: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = CareCompassColors.Paper.copy(alpha = 0.96f),
        shadowElevation = 8.dp,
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
                        text = spec.label,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = CareCompassColors.Ink,
                    )
                    Text(
                        text = "$tractCount tracts · ${if (isLive) "Live BQ" else "Bundled BQ"}",
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                }
                IconButton(onClick = onClose, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close legend", modifier = Modifier.size(16.dp))
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(RoundedCornerShape(999.dp)),
            ) {
                spec.colors.forEach { hex ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(10.dp)
                            .background(Color(AndroidColor.parseColor(hex))),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("<${spec.breaks[0]}${spec.unit}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
                Text("${spec.breaks[2]}${spec.unit}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
                Text("≥${spec.breaks[4]}${spec.unit}", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
            }

            Text(
                text = "Scale: ${spec.scaleTag}",
                style = MaterialTheme.typography.bodySmall,
                color = CareCompassColors.InkMuted,
            )

            if (spec.scaleWarning != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = CareCompassColors.WarnAmberBg,
                    border = BorderStroke(1.dp, CareCompassColors.WarnAmber),
                ) {
                    Text(
                        text = spec.scaleWarning,
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.WarnAmber,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(8.dp),
                    )
                }
            }
        }
    }
}
