package org.carecompass.android.ui

import android.app.Activity
import android.view.WindowManager
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import org.carecompass.android.ui.map.MapWorkspaceScreen
import org.carecompass.android.ui.screens.AgentChatSheet
import org.carecompass.android.ui.screens.AgentSheetTab
import org.carecompass.android.ui.screens.AuditScreen
import org.carecompass.android.ui.screens.FlyerScreen
import org.carecompass.android.ui.screens.ScheduleScreen
import org.carecompass.android.ui.screens.ServerSettingsSheet
import org.carecompass.android.ui.theme.CareCompassColors

enum class MainDestination(val label: String, val icon: ImageVector) {
    MAP("Map", Icons.Rounded.Map),
    SCHEDULE("Schedule", Icons.Rounded.CalendarMonth),
    AUDIT("Audit", Icons.Rounded.VerifiedUser),
    FLYERS("Flyers", Icons.Rounded.Campaign),
}

@Composable
fun CareCompassApp(
    viewModel: ClinicWorkspaceViewModel = viewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var currentTab by remember { mutableStateOf(MainDestination.MAP) }
    var agentSheetOpen by remember { mutableStateOf(false) }
    var agentSheetTab by remember { mutableStateOf(AgentSheetTab.CHAT) }
    var settingsOpen by remember { mutableStateOf(false) }

    // Keep the screen awake while the 3-agent ADK workflow is actively streaming
    DisposableEffect(state.pending) {
        val window = (context as? Activity)?.window
        if (state.pending) {
            window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    Scaffold(
        containerColor = CareCompassColors.Surface,
        bottomBar = {
            NavigationBar(
                containerColor = CareCompassColors.Paper,
                tonalElevation = 4.dp,
            ) {
                MainDestination.entries.forEach { dest ->
                    val selected = dest == currentTab
                    NavigationBarItem(
                        selected = selected,
                        onClick = { currentTab = dest },
                        icon = {
                            val badgeText = when (dest) {
                                MainDestination.SCHEDULE -> state.plan?.stops?.size?.takeIf { it > 0 }?.toString()
                                MainDestination.AUDIT -> when (state.audit?.verdict) {
                                    "revise" -> "!"
                                    "approve" -> "✓"
                                    else -> null
                                }
                                else -> null
                            }
                            if (badgeText != null) {
                                BadgedBox(
                                    badge = {
                                        Badge(
                                            containerColor = if (badgeText == "!") {
                                                CareCompassColors.FailRed
                                            } else {
                                                CareCompassColors.Accent
                                            },
                                            contentColor = if (badgeText == "!") {
                                                CareCompassColors.Paper
                                            } else {
                                                CareCompassColors.Ink
                                            },
                                        ) {
                                            Text(badgeText)
                                        }
                                    },
                                ) {
                                    Icon(dest.icon, contentDescription = dest.label)
                                }
                            } else {
                                Icon(dest.icon, contentDescription = dest.label)
                            }
                        },
                        label = { Text(dest.label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = CareCompassColors.Ink,
                            selectedTextColor = CareCompassColors.Ink,
                            indicatorColor = CareCompassColors.Accent,
                            unselectedIconColor = CareCompassColors.InkMuted,
                            unselectedTextColor = CareCompassColors.InkMuted,
                        ),
                    )
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(bottom = innerPadding.calculateBottomPadding()),
        ) {
            // Keep MapLibre mounted so returning to Map is instant and preserves camera state
            MapWorkspaceScreen(
                state = state,
                onSwitchCounty = viewModel::switchCounty,
                onSelectMetric = viewModel::selectMetric,
                onToggleSubways = viewModel::toggleSubways,
                onToggleClinics = viewModel::toggleClinics,
                onCycleBasemap = viewModel::cycleBasemap,
                onToggleAerial = viewModel::toggleAerialView,
                onSelectTractId = viewModel::selectTractById,
                onCloseTract = { viewModel.selectTract(null) },
                onPointCallout = viewModel::showPointCallout,
                onAssignToDay = viewModel::assignTractToDay,
                onDrillStreet = viewModel::openStreetDrilldown,
                onCloseStreet = viewModel::closeStreetDrilldown,
                onSelectParking = viewModel::selectParkingForDay,
                onToggleDropPin = viewModel::toggleDropCustomPin,
                onDropCustomPin = viewModel::dropCustomCurbPin,
                onReplanAroundTract = { tract ->
                    val label = tract.displayTitle
                    val prompt = "Plan 4 Saturday mobile clinic stops in ${state.countyLabel} and evaluate whether census tract ${tract.geoId} ($label) belongs in the schedule."
                    agentSheetTab = AgentSheetTab.CHAT
                    agentSheetOpen = true
                    viewModel.sendPrompt(prompt) {
                        agentSheetTab = AgentSheetTab.PLAN
                    }
                },
                onOpenAgentSheet = { openPlan ->
                    agentSheetTab = if (openPlan) AgentSheetTab.PLAN else AgentSheetTab.CHAT
                    agentSheetOpen = true
                },
                onOpenSettings = { settingsOpen = true },
                onRefreshData = viewModel::refreshMapData,
                modifier = Modifier.fillMaxSize(),
            )

            if (currentTab != MainDestination.MAP) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = CareCompassColors.Surface,
                ) {
                    when (currentTab) {
                        MainDestination.SCHEDULE -> ScheduleScreen(
                            state = state,
                            onSwitchCounty = viewModel::switchCounty,
                            onRunPlan = { prompt -> viewModel.sendPrompt(prompt) },
                            onSwapDays = viewModel::swapStopDays,
                            onInspectOnMap = { geoid ->
                                viewModel.focusStop(geoid)
                                currentTab = MainDestination.MAP
                            },
                            onDrillStreet = { day, geoid ->
                                viewModel.openStreetDrilldown(day, geoid)
                                currentTab = MainDestination.MAP
                            },
                            onOpenAudit = { currentTab = MainDestination.AUDIT },
                            onOpenFlyers = { currentTab = MainDestination.FLYERS },
                        )

                        MainDestination.AUDIT -> AuditScreen(
                            state = state,
                            onSwitchCounty = viewModel::switchCounty,
                            onRunAudit = { prompt -> viewModel.sendPrompt(prompt) },
                            onInspectOnMap = { geoid ->
                                viewModel.focusStop(geoid)
                                currentTab = MainDestination.MAP
                            },
                            onOpenSchedule = { currentTab = MainDestination.SCHEDULE },
                        )

                        MainDestination.FLYERS -> FlyerScreen(
                            state = state,
                            onSwitchCounty = viewModel::switchCounty,
                            onGenerateFlyers = { prompt -> viewModel.sendPrompt(prompt) },
                            onOpenSchedule = { currentTab = MainDestination.SCHEDULE },
                        )

                        MainDestination.MAP -> Unit
                    }
                }
            }
        }
    }

    if (agentSheetOpen) {
        AgentChatSheet(
            state = state,
            initialTab = agentSheetTab,
            onDismiss = { agentSheetOpen = false },
            onSendPrompt = { msg ->
                viewModel.sendPrompt(msg) {
                    agentSheetTab = AgentSheetTab.PLAN
                }
            },
            onFocusStop = { geoid ->
                viewModel.focusStop(geoid)
                currentTab = MainDestination.MAP
            },
            onReset = viewModel::resetSession,
        )
    }

    if (settingsOpen) {
        ServerSettingsSheet(
            current = state.serverConfig,
            mapFromLiveServer = state.mapFromLiveServer,
            fallbackNote = state.mapNote,
            onSave = viewModel::updateServerConfig,
            onDismiss = { settingsOpen = false },
        )
    }
}
