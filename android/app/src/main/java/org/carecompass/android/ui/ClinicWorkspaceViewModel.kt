package org.carecompass.android.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.BilingualFlyer
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.PipelineStages
import org.carecompass.android.data.model.PlanStop
import org.carecompass.android.data.model.ServerConfig
import org.carecompass.android.data.model.StageState
import org.carecompass.android.data.model.StreamTurn
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.data.offline.OfflineSnapshotLoader
import org.carecompass.android.data.remote.CareCompassApiClient
import org.carecompass.android.data.repository.CareCompassRepository
import org.carecompass.android.data.repository.ServerPreferences
import java.util.Locale

data class FocusRequest(
    val geoid: String,
    val seq: Int,
)

data class MapPointCallout(
    val title: String,
    val subtitle: String,
    val badge: String,
    val isPositive: Boolean,
)

data class ClinicWorkspaceUiState(
    val county: CountyKey = CountyKey.BRONX,
    val metric: ChoroplethMetric = ChoroplethMetric.PCT_UNINSURED,
    val showSubways: Boolean = true,
    val showClinics: Boolean = true,
    val useOsmBasemap: Boolean = false,
    val mapData: MapDataResponse? = null,
    val mapLoading: Boolean = true,
    val mapFromLiveServer: Boolean = false,
    val mapNote: String? = null,
    val mapError: String? = null,
    val tractIndex: Map<String, TractProperties> = emptyMap(),
    val selectedTract: TractProperties? = null,
    val pointCallout: MapPointCallout? = null,
    val focusRequest: FocusRequest? = null,
    val sessionId: String? = null,
    val streamSource: String? = null, // "agent" | "mock"
    val pending: Boolean = false,
    val pendingElapsedSec: Int = 0,
    val streamError: String? = null,
    val stages: PipelineStages = PipelineStages(),
    val turns: List<StreamTurn> = emptyList(),
    val plan: AgentPlan? = null,
    val audit: AgentAudit? = null,
    val flyer: BilingualFlyer? = null,
    val serverConfig: ServerConfig = ServerConfig(),
) {
    val countyLabel: String
        get() = mapData?.countyName ?: county.displayName
}

class ClinicWorkspaceViewModel(application: Application) : AndroidViewModel(application) {

    private val repository = CareCompassRepository(
        apiClient = CareCompassApiClient(),
        snapshotLoader = OfflineSnapshotLoader(application.applicationContext),
        serverPreferences = ServerPreferences(application.applicationContext),
    )

    private val _uiState = MutableStateFlow(
        ClinicWorkspaceUiState(serverConfig = repository.loadServerConfig()),
    )
    val uiState: StateFlow<ClinicWorkspaceUiState> = _uiState.asStateFlow()

    private var mapJob: Job? = null
    private var streamJob: Job? = null
    private var timerJob: Job? = null
    private var focusSeq = 0

    init {
        loadCountyData(CountyKey.BRONX)
    }

    fun switchCounty(next: CountyKey) {
        if (next == _uiState.value.county) return
        streamJob?.cancel()
        timerJob?.cancel()

        val currentMetric = _uiState.value.metric
        val adjustedMetric = if (
            next == CountyKey.FULTON &&
            (currentMetric == ChoroplethMetric.ADA_SUBWAY_GAP_M || currentMetric == ChoroplethMetric.PCT_LACK_TRANSPORT)
        ) {
            ChoroplethMetric.KM_TO_SAFETY_NET
        } else {
            currentMetric
        }

        _uiState.update {
            it.copy(
                county = next,
                metric = adjustedMetric,
                selectedTract = null,
                pointCallout = null,
                plan = null,
                audit = null,
                flyer = null,
                turns = emptyList(),
                stages = PipelineStages(),
                sessionId = null,
                streamSource = null,
                streamError = null,
                pending = false,
                pendingElapsedSec = 0,
                mapNote = null,
                mapError = null,
            )
        }
        loadCountyData(next)
    }

    fun refreshMapData() {
        loadCountyData(_uiState.value.county, forceRefresh = true)
    }

    private fun loadCountyData(county: CountyKey, forceRefresh: Boolean = false) {
        mapJob?.cancel()
        _uiState.update { it.copy(mapLoading = true, mapError = null) }
        val config = _uiState.value.serverConfig

        mapJob = viewModelScope.launch {
            runCatching {
                repository.loadMapData(county, config, refresh = forceRefresh)
            }.onSuccess { result ->
                val index = result.data.tracts.features.associate { it.properties.geoId to it.properties }
                _uiState.update {
                    it.copy(
                        mapData = result.data,
                        mapLoading = false,
                        mapFromLiveServer = result.fromLiveServer,
                        mapNote = result.fallbackNote,
                        mapError = null,
                        tractIndex = index,
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        mapLoading = false,
                        mapError = err.message ?: "Failed loading county map data",
                    )
                }
            }
        }
    }

    fun selectMetric(metric: ChoroplethMetric) {
        _uiState.update { it.copy(metric = metric) }
    }

    fun toggleSubways() {
        _uiState.update { it.copy(showSubways = !it.showSubways) }
    }

    fun toggleClinics() {
        _uiState.update { it.copy(showClinics = !it.showClinics) }
    }

    fun toggleBasemap() {
        _uiState.update { it.copy(useOsmBasemap = !it.useOsmBasemap) }
    }

    fun selectTract(tract: TractProperties?) {
        _uiState.update { it.copy(selectedTract = tract, pointCallout = null) }
    }

    fun selectTractById(geoid: String) {
        val tract = _uiState.value.tractIndex[geoid] ?: return
        _uiState.update { it.copy(selectedTract = tract, pointCallout = null) }
    }

    fun showPointCallout(callout: MapPointCallout?) {
        _uiState.update { it.copy(pointCallout = callout) }
    }

    fun focusStop(geoid: String) {
        focusSeq += 1
        val match = _uiState.value.tractIndex[geoid]
        _uiState.update {
            it.copy(
                focusRequest = FocusRequest(geoid = geoid, seq = focusSeq),
                selectedTract = match ?: it.selectedTract,
                pointCallout = null,
            )
        }
    }

    fun assignTractToDay(day: Int, tract: TractProperties) {
        if (day !in 1..4) return
        val county = _uiState.value.county
        val label = tract.displayTitle
        val metrics = buildList {
            tract.pctUninsured?.let { add(String.format(Locale.US, "%.1f%% uninsured", it)) }
            tract.pctMobilityDifficulty?.let { add(String.format(Locale.US, "%.1f%% mobility difficulty", it)) }
            tract.kmToSafetyNet?.let { add(String.format(Locale.US, "%.2f km to safety-net clinic", it)) }
        }
        val detail = if (metrics.isNotEmpty()) " — ${metrics.joinToString(", ")}." else "."
        val reason = "Selected by operator for Day $day ($label)$detail"

        _uiState.update { state ->
            val existing = (state.plan?.stops ?: emptyList()).filter {
                it.saturday != day && it.tractGeoid != tract.geoId
            }
            val nextStop = PlanStop(
                saturday = day,
                tractGeoid = tract.geoId,
                reason = reason,
                resolution = "tract",
            )
            val merged = (existing + nextStop).sortedBy { it.saturday }
            state.copy(
                plan = AgentPlan(
                    status = "planned",
                    countyFips = state.plan?.countyFips ?: county.fips,
                    stops = merged,
                    problem = null,
                ),
            )
        }
    }

    fun swapStopDays(dayA: Int, dayB: Int) {
        _uiState.update { state ->
            val current = state.plan ?: return@update state
            val swapped = current.stops.map { stop ->
                when (stop.saturday) {
                    dayA -> stop.copy(saturday = dayB)
                    dayB -> stop.copy(saturday = dayA)
                    else -> stop
                }
            }.sortedBy { it.saturday }
            state.copy(plan = current.copy(stops = swapped))
        }
    }

    fun sendPrompt(message: String, onPlanOrAudit: (() -> Unit)? = null) {
        val trimmed = message.trim()
        if (trimmed.isEmpty() || _uiState.value.pending) return

        streamJob?.cancel()
        timerJob?.cancel()

        val stateSnapshot = _uiState.value
        val userTurn = StreamTurn(
            id = "user-${System.currentTimeMillis()}",
            author = "you",
            text = trimmed,
        )

        _uiState.update {
            it.copy(
                pending = true,
                pendingElapsedSec = 0,
                streamError = null,
                stages = PipelineStages(
                    planner = StageState.RUNNING,
                    auditor = StageState.IDLE,
                    explainer = StageState.IDLE,
                ),
                turns = it.turns + userTurn,
            )
        }

        timerJob = viewModelScope.launch {
            while (true) {
                delay(1000L)
                _uiState.update { it.copy(pendingElapsedSec = it.pendingElapsedSec + 1) }
            }
        }

        streamJob = viewModelScope.launch {
            try {
                repository.streamAgentChat(
                    county = stateSnapshot.county,
                    message = trimmed,
                    sessionId = stateSnapshot.sessionId,
                    config = stateSnapshot.serverConfig,
                ).collect { ev ->
                    handleStreamEvent(ev, onPlanOrAudit)
                }
            } catch (err: Exception) {
                _uiState.update {
                    it.copy(streamError = err.message ?: "Agent stream error")
                }
            } finally {
                timerJob?.cancel()
                _uiState.update { it.copy(pending = false) }
            }
        }
    }

    private fun handleStreamEvent(ev: ChatStreamEvent, onPlanOrAudit: (() -> Unit)?) {
        when (ev) {
            is ChatStreamEvent.Meta -> _uiState.update {
                it.copy(sessionId = ev.sessionId, streamSource = ev.source)
            }
            is ChatStreamEvent.Stage -> _uiState.update { state ->
                val updated = when (ev.agent.lowercase()) {
                    "planner" -> state.stages.copy(planner = ev.state)
                    "auditor" -> state.stages.copy(auditor = ev.state)
                    "explainer" -> state.stages.copy(explainer = ev.state)
                    else -> state.stages
                }
                state.copy(stages = updated)
            }
            is ChatStreamEvent.Turn -> _uiState.update {
                it.copy(turns = it.turns + ev.turn)
            }
            is ChatStreamEvent.Plan -> {
                _uiState.update { it.copy(plan = ev.plan) }
                onPlanOrAudit?.invoke()
            }
            is ChatStreamEvent.Audit -> {
                _uiState.update { it.copy(audit = ev.audit) }
                onPlanOrAudit?.invoke()
            }
            is ChatStreamEvent.Explanation -> _uiState.update {
                it.copy(flyer = ev.flyer)
            }
            is ChatStreamEvent.Error -> _uiState.update {
                it.copy(streamError = ev.message)
            }
            ChatStreamEvent.Done -> Unit
        }
    }

    fun resetSession() {
        streamJob?.cancel()
        timerJob?.cancel()
        _uiState.update {
            it.copy(
                sessionId = null,
                streamSource = null,
                plan = null,
                audit = null,
                flyer = null,
                turns = emptyList(),
                stages = PipelineStages(),
                streamError = null,
                pending = false,
                pendingElapsedSec = 0,
            )
        }
    }

    fun updateServerConfig(baseUrl: String, offlineOnly: Boolean) {
        val next = ServerConfig(baseUrl = baseUrl.trim(), offlineOnly = offlineOnly)
        repository.saveServerConfig(next)
        _uiState.update { it.copy(serverConfig = next, mapNote = null) }
        loadCountyData(_uiState.value.county, forceRefresh = true)
    }
}
