package org.carecompass.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.carecompass.android.data.model.ServerConfig
import org.carecompass.android.ui.theme.CareCompassColors

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ServerSettingsSheet(
    current: ServerConfig,
    mapFromLiveServer: Boolean,
    fallbackNote: String?,
    onSave: (baseUrl: String, offlineOnly: Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    var baseUrl by remember(current) { mutableStateOf(current.baseUrl) }
    var offlineOnly by remember(current) { mutableStateOf(current.offlineOnly) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = CareCompassColors.Paper,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Backend & Offline Data Settings",
                style = MaterialTheme.typography.titleLarge,
                color = CareCompassColors.Ink,
            )
            Text(
                text = "Connect to your deployed Cloud Run URL or laptop Next.js server over USB (adb reverse), or run standalone using bundled BigQuery snapshots.",
                style = MaterialTheme.typography.bodySmall,
                color = CareCompassColors.InkMuted,
            )

            Surface(
                shape = RoundedCornerShape(12.dp),
                color = if (mapFromLiveServer) CareCompassColors.PassGreenBg else CareCompassColors.Surface,
                border = BorderStroke(1.dp, CareCompassColors.InkLine),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = if (mapFromLiveServer) {
                            "Status: Connected to Live Backend"
                        } else {
                            "Status: Using Bundled BigQuery Snapshots (Offline Ready)"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = CareCompassColors.Ink,
                    )
                    if (!fallbackNote.isNullOrBlank()) {
                        Text(fallbackNote, style = MaterialTheme.typography.bodySmall, color = CareCompassColors.InkMuted)
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Standalone Offline Mode", style = MaterialTheme.typography.titleMedium, color = CareCompassColors.Ink)
                    Text(
                        text = "Skip network calls; always use bundled Bronx/Fulton snapshots + local 3-agent demo.",
                        style = MaterialTheme.typography.bodySmall,
                        color = CareCompassColors.InkMuted,
                    )
                }
                Switch(checked = offlineOnly, onCheckedChange = { offlineOnly = it })
            }

            OutlinedTextField(
                value = baseUrl,
                onValueChange = { baseUrl = it },
                enabled = !offlineOnly,
                label = { Text("Care Compass Server URL") },
                placeholder = { Text("http://127.0.0.1:3000 or https://...") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                FilterChip(
                    selected = baseUrl == ServerConfig.CLOUD_RUN_URL && !offlineOnly,
                    onClick = {
                        offlineOnly = false
                        baseUrl = ServerConfig.CLOUD_RUN_URL
                    },
                    label = { Text("Cloud Run (Live)") },
                )
                FilterChip(
                    selected = baseUrl == "http://127.0.0.1:3000" && !offlineOnly,
                    onClick = {
                        offlineOnly = false
                        baseUrl = "http://127.0.0.1:3000"
                    },
                    label = { Text("Pixel USB (127.0.0.1:3000)") },
                )
                FilterChip(
                    selected = baseUrl == "http://10.0.2.2:3000" && !offlineOnly,
                    onClick = {
                        offlineOnly = false
                        baseUrl = "http://10.0.2.2:3000"
                    },
                    label = { Text("Emulator (10.0.2.2:3000)") },
                )
                FilterChip(
                    selected = offlineOnly || baseUrl.isBlank(),
                    onClick = {
                        offlineOnly = true
                    },
                    label = { Text("Bundled Offline") },
                )
            }

            Surface(
                shape = RoundedCornerShape(12.dp),
                color = CareCompassColors.Surface,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("USB Pixel tip:", style = MaterialTheme.typography.labelSmall, color = CareCompassColors.InkMuted)
                    Text(
                        text = "adb reverse tcp:3000 tcp:3000",
                        style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                        color = CareCompassColors.Ink,
                    )
                }
            }

            Button(
                onClick = {
                    onSave(baseUrl, offlineOnly)
                    onDismiss()
                },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = CareCompassColors.Accent,
                    contentColor = CareCompassColors.Ink,
                ),
            ) {
                Text("Save & Reload Map", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
