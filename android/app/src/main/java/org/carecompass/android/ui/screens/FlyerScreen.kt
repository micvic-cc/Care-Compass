package org.carecompass.android.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.ui.ClinicWorkspaceUiState
import org.carecompass.android.ui.map.CountySegmentedPill
import org.carecompass.android.ui.map.StatusChip
import org.carecompass.android.ui.theme.CareCompassColors

private enum class FlyerLangFilter(val label: String) {
    EN("English"),
    ES("Español"),
    BOTH("Both"),
}

@Composable
fun FlyerScreen(
    state: ClinicWorkspaceUiState,
    onSwitchCounty: (CountyKey) -> Unit,
    onGenerateFlyers: (String) -> Unit,
    onOpenSchedule: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var langFilter by remember { mutableStateOf(FlyerLangFilter.EN) }
    var copiedTag by remember { mutableStateOf<String?>(null) }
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
                    text = "AGENT 3 (EXPLAINER) · COMMUNITY OUTREACH",
                    style = MaterialTheme.typography.labelSmall,
                    color = CareCompassColors.InkMuted,
                )
                Text(
                    text = "Bilingual Neighborhood Flyers & SMS",
                    style = MaterialTheme.typography.headlineSmall,
                    color = CareCompassColors.Ink,
                )
                Text(
                    text = "Plain-language English and Spanish outreach written without statistical jargon for neighbors at a bus stop.",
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
                        onClick = { onGenerateFlyers(defaultPrompt) },
                        enabled = !state.pending,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = CareCompassColors.Accent,
                            contentColor = CareCompassColors.Ink,
                        ),
                    ) {
                        Text(
                            text = when {
                                state.pending -> "Writing…"
                                state.flyer != null -> "Regenerate"
                                else -> "Generate Flyers"
                            },
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }

        val flyer = state.flyer
        if (flyer == null) {
            item {
                EmptyPlanHero(
                    title = if (state.pending) {
                        "Drafting English & Spanish flyers for ${state.countyLabel}…"
                    } else {
                        "No flyers drafted yet for ${state.countyLabel}"
                    },
                    description = "Generate a 4-Saturday plan to draft plain-language bilingual flyers ready to copy, text, or share.",
                    buttonLabel = if (state.pending) "Writing Flyers…" else "Generate Plan & Bilingual Flyers",
                    pending = state.pending,
                    onAction = { onGenerateFlyers(defaultPrompt) },
                )
            }
        } else {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = CareCompassColors.Paper,
                        border = BorderStroke(1.dp, CareCompassColors.InkLine),
                    ) {
                        Row(modifier = Modifier.padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            FlyerLangFilter.entries.forEach { option ->
                                val active = option == langFilter
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(if (active) CareCompassColors.Ink else Color.Transparent)
                                        .clickable { langFilter = option }
                                        .padding(horizontal = 12.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = option.label,
                                        style = MaterialTheme.typography.labelMedium,
                                        color = if (active) CareCompassColors.Paper else CareCompassColors.Ink,
                                    )
                                }
                            }
                        }
                    }

                    OutlinedButton(
                        onClick = onOpenSchedule,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        Text("← Schedule", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                    }
                }
            }

            if (langFilter == FlyerLangFilter.EN || langFilter == FlyerLangFilter.BOTH) {
                item {
                    FlyerCard(
                        languageLabel = "English",
                        bodyText = flyer.english,
                        isCopied = copiedTag == "en",
                        onCopy = {
                            copyToClipboard(context, "Care Compass English Flyer", flyer.english)
                            copiedTag = "en"
                        },
                        onShare = { shareFlyerText(context, "Care Compass Mobile Clinic (EN)", flyer.english) },
                    )
                }
            }

            if (langFilter == FlyerLangFilter.ES || langFilter == FlyerLangFilter.BOTH) {
                item {
                    FlyerCard(
                        languageLabel = "Español",
                        bodyText = flyer.spanish,
                        isCopied = copiedTag == "es",
                        onCopy = {
                            copyToClipboard(context, "Care Compass Spanish Flyer", flyer.spanish)
                            copiedTag = "es"
                        },
                        onShare = { shareFlyerText(context, "Clínica Móvil Care Compass (ES)", flyer.spanish) },
                    )
                }
            }
        }
    }
}

@Composable
private fun FlyerCard(
    languageLabel: String,
    bodyText: String,
    isCopied: Boolean,
    onCopy: () -> Unit,
    onShare: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = CareCompassColors.Paper,
        border = BorderStroke(1.dp, CareCompassColors.InkLine),
        shadowElevation = 2.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                StatusChip(text = languageLabel, bg = CareCompassColors.Accent, fg = CareCompassColors.Ink)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedButton(
                        onClick = onCopy,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        Icon(
                            imageVector = if (isCopied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                            contentDescription = "Copy",
                            modifier = Modifier.size(15.dp),
                            tint = CareCompassColors.Ink,
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (isCopied) "Copied" else "Copy",
                            style = MaterialTheme.typography.labelMedium,
                            color = CareCompassColors.Ink,
                        )
                    }
                    OutlinedButton(
                        onClick = onShare,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Share,
                            contentDescription = "Share",
                            modifier = Modifier.size(15.dp),
                            tint = CareCompassColors.Ink,
                        )
                        Spacer(Modifier.width(4.dp))
                        Text("Share", style = MaterialTheme.typography.labelMedium, color = CareCompassColors.Ink)
                    }
                }
            }

            Text(
                text = bodyText,
                style = MaterialTheme.typography.bodyMedium,
                color = CareCompassColors.Ink,
            )
        }
    }
}

private fun copyToClipboard(context: Context, label: String, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
}

private fun shareFlyerText(context: Context, subject: String, text: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    context.startActivity(Intent.createChooser(intent, subject))
}
