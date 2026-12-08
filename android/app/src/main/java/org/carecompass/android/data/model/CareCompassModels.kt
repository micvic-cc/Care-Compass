package org.carecompass.android.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

enum class CountyKey(
    val apiValue: String,
    val displayName: String,
    val shortLabel: String,
    val fips: String,
    val defaultLat: Double,
    val defaultLon: Double,
    val defaultZoom: Double,
    val hasTransitLayer: Boolean,
) {
    BRONX(
        apiValue = "bronx",
        displayName = "The Bronx, NY",
        shortLabel = "Bronx",
        fips = "36005",
        defaultLat = 40.848,
        defaultLon = -73.868,
        defaultZoom = 10.9,
        hasTransitLayer = true,
    ),
    FULTON(
        apiValue = "fulton",
        displayName = "Fulton County, GA",
        shortLabel = "Fulton",
        fips = "13121",
        defaultLat = 33.7903,
        defaultLon = -84.4277,
        defaultZoom = 9.4,
        hasTransitLayer = false,
    );

    companion object {
        fun fromApi(raw: String?): CountyKey =
            if (raw.equals("fulton", ignoreCase = true)) FULTON else BRONX
    }
}

enum class ChoroplethMetric(val key: String) {
    PCT_UNINSURED("pct_uninsured"),
    PCT_LACK_TRANSPORT("pct_lack_transport"),
    PCT_MOBILITY_DIFFICULTY("pct_mobility_difficulty"),
    ADA_SUBWAY_GAP_M("ada_subway_gap_m"),
    KM_TO_SAFETY_NET("km_to_safety_net"),
    MEAN_PM("mean_pm"),
}

enum class BasemapMode(val label: String) {
    USGS_TOPO("USGS Topo"),
    USGS_AERIAL("Aerial"),
    OSM("OSM Map"),
}

@Serializable
data class ParkingSpot(
    val id: String,
    val kind: String = "sheltered_curb",
    val label: String,
    val streetAddress: String = "",
    val crossStreet: String = "",
    val cornerOrBay: String = "",
    val adaAccessible: Boolean = true,
    val distanceMeters: Int? = null,
    val vanClearanceNote: String = "",
    val permitNote: String = "",
    val latitude: Double,
    val longitude: Double,
    val source: String = "",
)

@Serializable
data class StreetLineFeature(
    val type: String = "Feature",
    val geometry: JsonObject,
    val properties: JsonObject,
)

@Serializable
data class StreetFeatureCollection(
    val type: String = "FeatureCollection",
    val features: List<StreetLineFeature> = emptyList(),
)

@Serializable
data class StreetParkingResponse(
    val county: String,
    val geoid: String = "",
    val center: List<Double> = emptyList(),
    val candidates: List<ParkingSpot> = emptyList(),
    val streets: StreetFeatureCollection = StreetFeatureCollection(),
)

@Serializable
data class PlanStop(
    val saturday: Int,
    @SerialName("tract_geoid") val tractGeoid: String,
    val reason: String,
    val resolution: String = "tract",
    val parking: ParkingSpot? = null,
)

@Serializable
data class AgentPlan(
    val status: String = "planned",
    @SerialName("county_fips") val countyFips: String,
    val stops: List<PlanStop> = emptyList(),
    val problem: String? = null,
)

@Serializable
data class AuditFinding(
    @SerialName("tract_geoid") val tractGeoid: String,
    val severity: String, // "pass" | "warn" | "fail"
    val detail: String,
)

@Serializable
data class AuditGroupRow(
    val group: String,
    @SerialName("share_of_county") val shareOfCounty: Double? = null,
    @SerialName("share_of_catchment") val shareOfCatchment: Double? = null,
    @SerialName("share_of_high_need") val shareOfHighNeed: Double? = null,
    @SerialName("share_of_reached") val shareOfReached: Double? = null,
    @SerialName("high_need_residents") val highNeedResidents: Double? = null,
    @SerialName("high_need_residents_reached") val highNeedResidentsReached: Double? = null,
    val coverage: Double? = null,
    val representation: Double? = null,
    val judged: Boolean = false,
)

@Serializable
data class AuditAttemptSummary(
    @SerialName("ranking_id") val rankingId: String,
    val label: String,
    val verdict: String, // "accept" | "reject"
    val finding: String,
    @SerialName("worst_group") val worstGroup: String? = null,
    @SerialName("worst_representation") val worstRepresentation: Double? = null,
)

@Serializable
data class AuditCommunication(
    @SerialName("pct_limited_english_near_stops") val pctLimitedEnglishNearStops: Double? = null,
    @SerialName("pct_limited_english_county") val pctLimitedEnglishCounty: Double? = null,
    @SerialName("pct_no_internet_near_stops") val pctNoInternetNearStops: Double? = null,
    @SerialName("pct_no_internet_county") val pctNoInternetCounty: Double? = null,
)

@Serializable
data class AgentAudit(
    val verdict: String, // "approve" | "revise"
    val findings: List<AuditFinding> = emptyList(),
    val rankingLabel: String? = null,
    val summary: String? = null,
    val catchmentKm: Double? = null,
    val catchmentResidents: Double? = null,
    val highNeedResidents: Double? = null,
    val highNeedReached: Double? = null,
    val overallCoverage: Double? = null,
    val guideRule: String? = null,
    val worstGroup: String? = null,
    val worstRepresentation: Double? = null,
    val breached: Boolean? = null,
    val groups: List<AuditGroupRow>? = null,
    val communication: AuditCommunication? = null,
    val attempts: List<AuditAttemptSummary>? = null,
    val caveats: List<String>? = null,
)

@Serializable
data class BilingualFlyer(
    val english: String,
    val spanish: String,
    val raw: String = "",
)

@Serializable
data class TractProperties(
    @SerialName("geo_id") val geoId: String,
    @SerialName("tract_name") val tractName: String? = null,
    val neighborhood: String? = null,
    @SerialName("total_pop") val totalPop: Double? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("pct_uninsured") val pctUninsured: Double? = null,
    @SerialName("pct_uninsured_all_ages") val pctUninsuredAllAges: Double? = null,
    @SerialName("pct_checkup") val pctCheckup: Double? = null,
    @SerialName("pct_asthma") val pctAsthma: Double? = null,
    @SerialName("pct_copd") val pctCopd: Double? = null,
    @SerialName("pct_diabetes") val pctDiabetes: Double? = null,
    @SerialName("pct_high_bp") val pctHighBp: Double? = null,
    @SerialName("pct_mobility_difficulty") val pctMobilityDifficulty: Double? = null,
    @SerialName("pct_lack_transport") val pctLackTransport: Double? = null,
    @SerialName("pct_no_vehicle") val pctNoVehicle: Double? = null,
    @SerialName("pct_no_vehicle_acs2024") val pctNoVehicleAcs2024: Double? = null,
    @SerialName("pct_age_65_plus") val pctAge65Plus: Double? = null,
    @SerialName("pct_limited_english") val pctLimitedEnglish: Double? = null,
    @SerialName("pct_no_internet") val pctNoInternet: Double? = null,
    @SerialName("km_to_any_care") val kmToAnyCare: Double? = null,
    @SerialName("km_to_safety_net") val kmToSafetyNet: Double? = null,
    @SerialName("extra_km_if_uninsured") val extraKmIfUninsured: Double? = null,
    @SerialName("mean_pm") val meanPm: Double? = null,
    @SerialName("max_hpsa_score") val maxHpsaScore: Double? = null,
    @SerialName("meters_to_nearest_subway") val metersToNearestSubway: Double? = null,
    @SerialName("nearest_subway_name") val nearestSubwayName: String? = null,
    @SerialName("nearest_subway_ada") val nearestSubwayAda: Double? = null,
    @SerialName("meters_to_nearest_ada_subway") val metersToNearestAdaSubway: Double? = null,
    @SerialName("nearest_ada_subway_name") val nearestAdaSubwayName: String? = null,
    @SerialName("ada_subway_gap_m") val adaSubwayGapM: Double? = null,
    @SerialName("bus_stops_400m") val busStops400m: Double? = null,
    @SerialName("bus_shelters_400m") val busShelters400m: Double? = null,
    @SerialName("pct_commute_public_transit") val pctCommutePublicTransit: Double? = null,
    @SerialName("pct_commute_60_plus_min") val pctCommute60PlusMin: Double? = null,
) {
    val displayTitle: String
        get() = neighborhood?.takeIf { it.isNotBlank() }
            ?: tractName?.takeIf { it.isNotBlank() }
            ?: "Census Tract $geoId"

    val effectiveNoVehiclePct: Double?
        get() = pctNoVehicleAcs2024 ?: pctNoVehicle

    val totalPopInt: Int?
        get() = totalPop?.toInt()
}

@Serializable
data class TractFeature(
    val type: String = "Feature",
    val id: String = "",
    val geometry: JsonObject,
    val properties: TractProperties,
)

@Serializable
data class TractFeatureCollection(
    val type: String = "FeatureCollection",
    val features: List<TractFeature> = emptyList(),
)

@Serializable
data class CareSitePoint(
    val name: String,
    @SerialName("site_kind") val siteKind: String,
    val address: String? = null,
    val city: String? = null,
    @SerialName("zip_code") val zipCode: String? = null,
    @SerialName("hours_per_week") val hoursPerWeek: Double? = null,
    val latitude: Double,
    val longitude: Double,
)

@Serializable
data class SubwayStationPoint(
    @SerialName("stop_name") val stopName: String,
    val line: String? = null,
    @SerialName("daytime_routes") val daytimeRoutes: String? = null,
    val structure: String? = null,
    val ada: Int = 0,
    val latitude: Double,
    val longitude: Double,
)

@Serializable
data class CountyCaveats(
    @SerialName("tract_count") val tractCount: Int = 0,
    @SerialName("total_population") val totalPopulation: Double = 0.0,
    @SerialName("pm25_min") val pm25Min: Double? = null,
    @SerialName("pm25_max") val pm25Max: Double? = null,
    @SerialName("pm25_p90_to_p10") val pm25P90ToP10: Double? = null,
    @SerialName("disease_total_weeks") val diseaseTotalWeeks: Int = 0,
    @SerialName("disease_usable_weeks") val diseaseUsableWeeks: Int = 0,
    @SerialName("health_service_area") val healthServiceArea: String? = null,
    @SerialName("hsa_counties") val hsaCounties: String? = null,
    @SerialName("live_shortage_areas") val liveShortageAreas: Int = 0,
    @SerialName("shortage_facilities") val shortageFacilities: Int = 0,
    @SerialName("ada_subway_total") val adaSubwayTotal: Int = 0,
    @SerialName("ada_subway_accessible") val adaSubwayAccessible: Int = 0,
    @SerialName("tracts_with_ada_gap") val tractsWithAdaGap: Int = 0,
    @SerialName("tracts_with_safety_net_gap") val tractsWithSafetyNetGap: Int = 0,
    @SerialName("max_km_to_safety_net") val maxKmToSafetyNet: Double? = null,
)

@Serializable
data class MapDataResponse(
    val county: String,
    val countyName: String,
    val countyFips: String,
    val center: List<Double>,
    val zoom: Double,
    val hasTransitLayer: Boolean,
    val source: String, // "bigquery" | "fallback"
    val cachedAt: String,
    val tracts: TractFeatureCollection,
    val careSites: List<CareSitePoint> = emptyList(),
    val subwayStations: List<SubwayStationPoint> = emptyList(),
    val caveats: CountyCaveats = CountyCaveats(),
    val warning: String? = null,
)

enum class StageState {
    IDLE,
    RUNNING,
    DONE,
    REVISE;

    companion object {
        fun fromApi(raw: String?): StageState = when (raw?.lowercase()) {
            "running" -> RUNNING
            "done" -> DONE
            "revise" -> REVISE
            else -> IDLE
        }
    }
}

data class PipelineStages(
    val planner: StageState = StageState.IDLE,
    val auditor: StageState = StageState.IDLE,
    val explainer: StageState = StageState.IDLE,
)

@Serializable
data class StreamToolCall(
    val name: String,
    val args: Map<String, JsonElement> = emptyMap(),
)

@Serializable
data class StreamTurn(
    val id: String,
    val author: String,
    val text: String,
    val toolCalls: List<StreamToolCall> = emptyList(),
)

sealed interface ChatStreamEvent {
    data class Meta(val sessionId: String, val source: String) : ChatStreamEvent
    data class Stage(val agent: String, val state: StageState) : ChatStreamEvent
    data class Turn(val turn: StreamTurn) : ChatStreamEvent
    data class Plan(val plan: AgentPlan) : ChatStreamEvent
    data class Audit(val audit: AgentAudit) : ChatStreamEvent
    data class Explanation(val flyer: BilingualFlyer) : ChatStreamEvent
    data object Done : ChatStreamEvent
    data class Error(val message: String) : ChatStreamEvent
}

data class ServerConfig(
    val baseUrl: String = DEFAULT_LIVE_URL,
    val offlineOnly: Boolean = false,
) {
    val normalizedBaseUrl: String
        get() = baseUrl.trim().trimEnd('/')

    val hasLiveServer: Boolean
        get() = !offlineOnly && normalizedBaseUrl.isNotBlank()

    companion object {
        const val CLOUD_RUN_URL = "https://ui-r3e6hsawkq-ue.a.run.app"
        const val DEFAULT_LIVE_URL = CLOUD_RUN_URL
    }
}
