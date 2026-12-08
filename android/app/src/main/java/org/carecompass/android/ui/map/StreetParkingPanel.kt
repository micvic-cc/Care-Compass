package org.carecompass.android.ui.map

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.SatelliteAlt
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.ui.StreetFocusState
import org.carecompass.android.ui.theme.CareCompassColors
import java.util.Locale

@Composable
fun StreetParkingPanel(
    streetFocus: StreetFocusState,
    tract: TractProperties?,
    activeSpot: ParkingSpot?,
    aerialView: Boolean,
    droppingCustomPin: Boolean,
    pinningCurb: Boolean,
    onToggleAerial: () -> Unit,
    onToggleDropPin: () -> Unit,
    onSelectSpot: (ParkingSpot) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var copied by remember(activeSpot?.id) { mutableStateOf(false) }
    val hood = tract?.displayTitle ?: "Tract ${streetFocus.geoid}"
    val topCandidates = streetFocus.candidates.take(4)

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = CareCompassColors.Paper,
        shadowElevation = 12.dp,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
    ) {
        Column(
            modifier = Modifier
                .padding(14.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Header row: Sat N Van Curb + Aerial + Overview
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (streetFocus.day in 1..4) {
                            "SAT ${streetFocus.day} VAN CURB · STREET DRILL-DOWN"
                        } else {
                            "ADDRESS & CURB DRILL-DOWN"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                    Text(
                        text = hood,
                        style = MaterialTheme.typography.titleLarge,
                        color = CareCompassColors.Ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Surface(
                        onClick = onToggleAerial,
                        shape = RoundedCornerShape(999.dp),
                        color = if (aerialView) CareCompassColors.Ink else CareCompassColors.Surface,
                        border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.SatelliteAlt,
                                contentDescription = "Toggle Aerial",
                                modifier = Modifier.size(13.dp),
                                tint = if (aerialView) CareCompassColors.Paper else CareCompassColors.Ink,
                            )
                            Text(
                                text = if (aerialView) "✓ Aerial" else "Aerial",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (aerialView) CareCompassColors.Paper else CareCompassColors.Ink,
                            )
                        }
                    }
                    Surface(
                        onClick = onClose,
                        shape = RoundedCornerShape(999.dp),
                        color = CareCompassColors.Surface,
                        border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    ) {
                        Text(
                            text = "← Overview",
                            style = MaterialTheme.typography.labelSmall,
                            color = CareCompassColors.Ink,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
            }

            if (streetFocus.error != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = CareCompassColors.FailRedBg,
                    border = BorderStroke(1.dp, CareCompassColors.FailRed),
                ) {
                    Text(
                        text = streetFocus.error,
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.FailRed,
                        modifier = Modifier.padding(8.dp),
                    )
                }
            }

            // Active Selected Curb / Lot Dispatch Card
            if (activeSpot != null) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = CareCompassColors.Surface,
                    border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    modifier = Modifier.fillMaxWidth(),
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
                            StatusChip("Selected Curb", CareCompassColors.Accent, CareCompassColors.Ink)
                            StatusChip(kindBadgeLabel(activeSpot.kind), CareCompassColors.Paper, CareCompassColors.InkMuted)
                        }

                        Text(
                            text = activeSpot.label,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = CareCompassColors.Ink,
                        )
                        if (activeSpot.streetAddress.isNotBlank() && activeSpot.streetAddress != activeSpot.label) {
                            Text(
                                text = activeSpot.streetAddress,
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Medium,
                                color = CareCompassColors.Ink,
                            )
                        }
                        if (activeSpot.cornerOrBay.isNotBlank()) {
                            Text(
                                text = activeSpot.cornerOrBay,
                                style = MaterialTheme.typography.bodySmall,
                                color = CareCompassColors.InkMuted,
                            )
                        }
                        Text(
                            text = "${if (activeSpot.adaAccessible) "Level ADA boarding" else "Verify curb ramp"} · " +
                                String.format(Locale.US, "%.5f, %.5f", activeSpot.latitude, activeSpot.longitude),
                            style = MaterialTheme.typography.labelSmall,
                            color = CareCompassColors.InkMuted,
                        )

                        // Action row: Copy Brief | Maps ↗ | Pin Curb
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            OutlinedButton(
                                onClick = {
                                    copyDispatchBrief(context, streetFocus.day, hood, activeSpot)
                                    copied = true
                                },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                                shape = RoundedCornerShape(999.dp),
                            ) {
                                Icon(
                                    imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                    contentDescription = null,
                                    modifier = Modifier.size(13.dp),
                                    tint = CareCompassColors.Ink,
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = if (copied) "Copied" else "Brief",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = CareCompassColors.Ink,
                                )
                            }
                            OutlinedButton(
                                onClick = { openInGoogleMaps(context, activeSpot) },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                                shape = RoundedCornerShape(999.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Map,
                                    contentDescription = null,
                                    modifier = Modifier.size(13.dp),
                                    tint = CareCompassColors.Ink,
                                )
                                Spacer(Modifier.width(4.dp))
                                Text("Maps ↗", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.Ink)
                            }
                            if (droppingCustomPin) {
                                Button(
                                    onClick = onToggleDropPin,
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                                    shape = RoundedCornerShape(999.dp),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = CareCompassColors.Accent,
                                        contentColor = CareCompassColors.Ink,
                                    ),
                                ) {
                                    Text("Cancel Pin", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                                }
                            } else {
                                OutlinedButton(
                                    onClick = onToggleDropPin,
                                    enabled = !pinningCurb,
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                                    shape = RoundedCornerShape(999.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.PushPin,
                                        contentDescription = null,
                                        modifier = Modifier.size(13.dp),
                                        tint = CareCompassColors.Ink,
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = if (pinningCurb) "Snapping…" else "Pin Curb",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = CareCompassColors.Ink,
                                    )
                                }
                            }
                        }
                    }
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(CareCompassColors.Surface, RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (streetFocus.loading) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    }
                    Text(
                        text = if (streetFocus.loading) {
                            "Finding sheltered curbs, transit plazas & TIGERweb streets…"
                        } else {
                            "Tap Pin Curb to drop a custom street pin."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.InkMuted,
                    )
                }
            }

            // Alternate Curb Candidates (P1..P4)
            if (topCandidates.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "STREET CURB OPTIONS (P1–P${topCandidates.size})",
                        style = MaterialTheme.typography.labelSmall,
                        color = CareCompassColors.InkMuted,
                    )
                    topCandidates.forEachIndexed { idx, cand ->
                        val isSelected = activeSpot?.id == cand.id
                        val badgeColor = if (cand.kind == "partner_facility") {
                            CareCompassColors.ClinicBlue
                        } else {
                            CareCompassColors.PassGreen
                        }
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (isSelected) CareCompassColors.AccentSoft else CareCompassColors.Surface,
                            border = BorderStroke(
                                if (isSelected) 1.5.dp else 1.dp,
                                if (isSelected) CareCompassColors.Ink else CareCompassColors.InkLine,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelectSpot(cand) },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(26.dp)
                                        .clip(CircleShape)
                                        .background(badgeColor),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = "P${idx + 1}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = CareCompassColors.Paper,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = cand.label,
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = CareCompassColors.Ink,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    val distPart = cand.distanceMeters?.let { " · $it m" }.orEmpty()
                                    val adaPart = if (cand.adaAccessible) " · ADA" else ""
                                    Text(
                                        text = "${kindBadgeLabel(cand.kind)}$distPart$adaPart",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = CareCompassColors.InkMuted,
                                    )
                                }
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Rounded.Check,
                                        contentDescription = "Selected",
                                        modifier = Modifier.size(18.dp),
                                        tint = CareCompassColors.Ink,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fun kindBadgeLabel(kind: String): String = when (kind) {
    "sheltered_curb" -> "Sheltered Curb"
    "ada_transit_plaza" -> "ADA Plaza"
    "transit_entrance" -> "Station Curb"
    "partner_facility" -> "Partner Lot"
    "custom_curb" -> "Custom Pin"
    else -> "Transit Curb"
}

private fun copyDispatchBrief(context: Context, day: Int, hood: String, spot: ParkingSpot) {
    val text = buildString {
        appendLine("Saturday $day Mobile Clinic Parking — $hood")
        appendLine("Curb / Address: ${spot.label} (${spot.streetAddress})")
        if (spot.cornerOrBay.isNotBlank()) appendLine("Bay / Clearance: ${spot.cornerOrBay}")
        appendLine(String.format(Locale.US, "GPS: %.6f, %.6f", spot.latitude, spot.longitude))
        if (spot.permitNote.isNotBlank()) append("Permit: ${spot.permitNote}")
    }
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText("Care Compass Dispatch Brief", text))
}

private fun openInGoogleMaps(context: Context, spot: ParkingSpot) {
    val encodedLabel = Uri.encode(spot.label)
    val geoUri = Uri.parse("geo:${spot.latitude},${spot.longitude}?q=${spot.latitude},${spot.longitude}($encodedLabel)")
    val mapsIntent = Intent(Intent.ACTION_VIEW, geoUri)
    val webFallback = Intent(
        Intent.ACTION_VIEW,
        Uri.parse("https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}"),
    )
    runCatching { context.startActivity(mapsIntent) }
        .onFailure { runCatching { context.startActivity(webFallback) } }
}
