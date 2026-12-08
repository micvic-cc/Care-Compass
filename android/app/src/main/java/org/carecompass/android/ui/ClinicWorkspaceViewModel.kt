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
import org.carecompass.android.data.model.BasemapMode
import org.carecompass.android.data.model.BilingualFlyer
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.PipelineStages
import org.carecompass.android.data.model.PlanStop
import org.carecompass.android.data.model.ServerConfig
import org.carecompass.android.data.model.StageState
import org.carecompass.android.data.model.StreamTurn
import org.carecompass.android.data.model.StreetLineFeature
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.data.offline.OfflineSnapshotLoader
import org.carecompass.android.data.remote.CareCompassApiClient
import org.carecompass.android.data.repository.CareCompassRepository
import org.carecompass.android.data.repository.ServerPreferences
import java.util.Locale

data class FocusRequest(
    val geoid: String,
    val seq: Int,
    val lat: Double? = null,
    val lon: Double? = null,
    val zoom: Double = 13.6,
)

data class StreetFocusState(
    val day: Int,
    val geoid: String,
    val loading: Boolean = true,
    val candidates: List<ParkingSpot> = emptyList(),
    val streets: List<StreetLineFeature> = emptyList(),
    val previewSpot: ParkingSpot? = null,
    val error: String? = null,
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
    val basemapMode: BasemapMode = BasemapMode.USGS_TOPO,
    val mapData: MapDataResponse? = null,
    val mapLoading: Boolean = true,
    val mapFromLiveServer: Boolean = false,
    val mapNote: String? = null,
    val mapError: String? = null,
    val tractIndex: Map<String, TractProperties> = emptyMap(),
    val selectedTract: TractProperties? = null,
    val pointCallout: MapPointCallout? = null,
    val focusRequest: FocusRequest? = null,
    val overviewSeq: Int = 0,
    val streetFocus: StreetFocusState? = null,
    val droppingCustomPin: Boolean = false,
    val pinningCurb: Boolean = false,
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

    val activeStreetSpot: ParkingSpot?
        get() {
            val sf = streetFocus ?: return null
            if (sf.day in 1..4) {
                return plan?.stops?.find { it.saturday == sf.day }?.parking
                    ?: sf.candidates.firstOrNull()
            }
            return sf.previewSpot ?: sf.candidates.firstOrNull()
        }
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
    private var streetJob: Job? = null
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
                streetFocus = null,
                droppingCustomPin = false,
                pinningCurb = false,
                basemapMode = if (it.basemapMode == BasemapMode.USGS_AERIAL) BasemapMode.USGS_TOPO else it.basemapMode,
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
        streetJob?.cancel()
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

    fun cycleBasemap() {
        _uiState.update { state ->
            val next = when (state.basemapMode) {
                BasemapMode.USGS_TOPO -> BasemapMode.USGS_AERIAL
                BasemapMode.USGS_AERIAL -> BasemapMode.OSM
                BasemapMode.OSM -> BasemapMode.USGS_TOPO
            }
            state.copy(basemapMode = next)
        }
    }

    fun toggleAerialView() {
        _uiState.update { state ->
            val next = if (state.basemapMode == BasemapMode.USGS_AERIAL) {
                BasemapMode.USGS_TOPO
            } else {
                BasemapMode.USGS_AERIAL
            }
            state.copy(basemapMode = next)
        }
    }

    fun openStreetDrilldown(day: Int, geoid: String) {
        val state = _uiState.value
        val tract = state.tractIndex[geoid]
        val existingSpot = state.plan?.stops?.find { it.saturday == day }?.parking
        val targetLat = existingSpot?.latitude ?: tract?.latitude
        val targetLon = existingSpot?.longitude ?: tract?.longitude
        focusSeq += 1

        _uiState.update {
            it.copy(
                selectedTract = null,
                pointCallout = null,
                droppingCustomPin = false,
                streetFocus = StreetFocusState(day = day, geoid = geoid, loading = true),
                focusRequest = FocusRequest(
                    geoid = geoid,
                    seq = focusSeq,
                    lat = targetLat,
                    lon = targetLon,
                    zoom = 16.0,
                ),
            )
        }

        streetJob?.cancel()
        streetJob = viewModelScope.launch {
            runCatching {
                repository.loadStreetParking(
                    county = state.county,
                    geoid = geoid,
                    tract = tract,
                    config = state.serverConfig,
                )
            }.onSuccess { resp ->
                _uiState.update { cur ->
                    val currentStop = cur.plan?.stops?.find { it.saturday == day }
                    val topSpot = currentStop?.parking ?: resp.candidates.firstOrNull()
                    val updatedPlan = if (currentStop != null && currentStop.parking == null && topSpot != null) {
                        cur.plan.copy(
                            stops = cur.plan.stops.map { s ->
                                if (s.saturday == day) s.copy(parking = topSpot) else s
                            },
                        )
                    } else {
                        cur.plan
                    }
                    focusSeq += 1
                    cur.copy(
                        plan = updatedPlan,
                        streetFocus = StreetFocusState(
                            day = day,
                            geoid = geoid,
                            loading = false,
                            candidates = resp.candidates,
                            streets = resp.streets.features,
                        ),
                        focusRequest = if (topSpot != null) {
                            FocusRequest(
                                geoid = geoid,
                                seq = focusSeq,
                                lat = topSpot.latitude,
                                lon = topSpot.longitude,
                                zoom = 16.4,
                            )
                        } else {
                            cur.focusRequest
                        },
                    )
                }
            }.onFailure { err ->
                _uiState.update { cur ->
                    cur.copy(
                        streetFocus = cur.streetFocus?.copy(
                            loading = false,
                            error = err.message ?: "Failed to load street curbs",
                        ),
                    )
                }
            }
        }
    }

    fun closeStreetDrilldown() {
        streetJob?.cancel()
        _uiState.update {
            it.copy(
                streetFocus = null,
                droppingCustomPin = false,
                pinningCurb = false,
                basemapMode = if (it.basemapMode == BasemapMode.USGS_AERIAL) BasemapMode.USGS_TOPO else it.basemapMode,
                overviewSeq = it.overviewSeq + 1,
            )
        }
    }

    fun selectParkingForDay(day: Int, spot: ParkingSpot) {
        focusSeq += 1
        _uiState.update { state ->
            val updatedPlan = if (day in 1..4) {
                state.plan?.copy(
                    stops = state.plan.stops.map { s ->
                        if (s.saturday == day) s.copy(parking = spot) else s
                    },
                )
            } else {
                state.plan
            }
            state.copy(
                plan = updatedPlan,
                streetFocus = state.streetFocus?.copy(previewSpot = spot),
                droppingCustomPin = false,
                focusRequest = FocusRequest(
                    geoid = state.streetFocus?.geoid.orEmpty(),
                    seq = focusSeq,
                    lat = spot.latitude,
                    lon = spot.longitude,
                    zoom = 16.8,
                ),
            )
        }
    }

    fun toggleDropCustomPin() {
        _uiState.update { it.copy(droppingCustomPin = !it.droppingCustomPin) }
    }

    fun dropCustomCurbPin(lat: Double, lon: Double) {
        val state = _uiState.value
        val sf = state.streetFocus ?: return
        if (state.pinningCurb) return
        _uiState.update { it.copy(droppingCustomPin = false, pinningCurb = true) }

        viewModelScope.launch {
            runCatching {
                repository.pinCustomCurb(
                    county = state.county,
                    lat = lat,
                    lon = lon,
                    config = state.serverConfig,
                )
            }.onSuccess { spot ->
                focusSeq += 1
                _uiState.update { cur ->
                    val updatedPlan = if (sf.day in 1..4) {
                        cur.plan?.copy(
                            stops = cur.plan.stops.map { s ->
                                if (s.saturday == sf.day) s.copy(parking = spot) else s
                            },
                        )
                    } else {
                        cur.plan
                    }
                    val mergedCandidates = listOf(spot) + cur.streetFocus?.candidates.orEmpty().filterNot { it.id == spot.id }
                    cur.copy(
                        plan = updatedPlan,
                        pinningCurb = false,
                        streetFocus = cur.streetFocus?.copy(
                            candidates = mergedCandidates,
                            previewSpot = spot,
                            error = null,
                        ),
                        focusRequest = FocusRequest(
                            geoid = sf.geoid,
                            seq = focusSeq,
                            lat = spot.latitude,
                            lon = spot.longitude,
                            zoom = 17.0,
                        ),
                    )
                }
            }.onFailure { err ->
                _uiState.update { cur ->
                    cur.copy(
                        pinningCurb = false,
                        streetFocus = cur.streetFocus?.copy(
                            error = "Could not snap curb pin: ${err.message ?: "error"}",
                        ),
                    )
                }
            }
        }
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
        streetJob?.cancel()
        _uiState.update {
            it.copy(
                sessionId = null,
                streamSource = null,
                plan = null,
                audit = null,
                flyer = null,
                streetFocus = null,
                droppingCustomPin = false,
                pinningCurb = false,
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
