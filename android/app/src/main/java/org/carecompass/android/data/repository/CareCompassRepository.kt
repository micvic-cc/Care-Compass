package org.carecompass.android.data.repository

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flow
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.ServerConfig
import org.carecompass.android.data.model.StreetParkingResponse
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.data.offline.MockSseStreamGenerator
import org.carecompass.android.data.offline.OfflineSnapshotLoader
import org.carecompass.android.data.remote.CareCompassApiClient
import java.util.UUID

data class MapLoadResult(
    val data: MapDataResponse,
    val fromLiveServer: Boolean,
    val fallbackNote: String? = null,
)

class CareCompassRepository(
    private val apiClient: CareCompassApiClient,
    private val snapshotLoader: OfflineSnapshotLoader,
    private val serverPreferences: ServerPreferences,
) {
    fun loadServerConfig(): ServerConfig = serverPreferences.load()

    fun saveServerConfig(config: ServerConfig) = serverPreferences.save(config)

    suspend fun loadMapData(
        county: CountyKey,
        config: ServerConfig,
        refresh: Boolean = false,
    ): MapLoadResult {
        if (config.hasLiveServer) {
            val liveResult = runCatching {
                apiClient.fetchMapData(config.normalizedBaseUrl, county, refresh)
            }
            val liveData = liveResult.getOrNull()
            if (liveData != null && liveData.tracts.features.isNotEmpty()) {
                return MapLoadResult(
                    data = liveData,
                    fromLiveServer = true,
                    fallbackNote = liveData.warning,
                )
            }
            val errMsg = liveResult.exceptionOrNull()?.message ?: "Server returned no tracts"
            val offline = snapshotLoader.loadCountySnapshot(county)
            return MapLoadResult(
                data = offline,
                fromLiveServer = false,
                fallbackNote = "Using bundled BigQuery snapshot (live server unreachable: $errMsg)",
            )
        }

        val offline = snapshotLoader.loadCountySnapshot(county)
        return MapLoadResult(
            data = offline,
            fromLiveServer = false,
            fallbackNote = null,
        )
    }

    fun streamAgentChat(
        county: CountyKey,
        message: String,
        sessionId: String?,
        config: ServerConfig,
    ): Flow<ChatStreamEvent> {
        val effectiveSession = sessionId ?: "android-${UUID.randomUUID().toString().take(8)}"
        if (!config.hasLiveServer) {
            return MockSseStreamGenerator.generate(
                county = county,
                message = message,
                sessionId = effectiveSession,
            )
        }
        return flow {
            apiClient.streamChat(
                baseUrl = config.normalizedBaseUrl,
                sessionId = sessionId,
                message = message,
                county = county,
            ).catch { err ->
                emit(
                    ChatStreamEvent.Error(
                        "Live agents unreachable at ${config.normalizedBaseUrl}: ${err.message ?: "connection failed"}. Ensure `adb reverse tcp:3000 tcp:3000` is active or switch URL in Settings.",
                    ),
                )
            }.collect { ev ->
                emit(ev)
            }
        }
    }

    suspend fun loadStreetParking(
        county: CountyKey,
        geoid: String,
        tract: TractProperties?,
        config: ServerConfig,
    ): StreetParkingResponse {
        if (config.hasLiveServer) {
            return apiClient.fetchStreetParking(
                baseUrl = config.normalizedBaseUrl,
                county = county,
                geoid = geoid,
                lat = tract?.latitude,
                lon = tract?.longitude,
            )
        }
        val lat = tract?.latitude ?: county.defaultLat
        val lon = tract?.longitude ?: county.defaultLon
        val label = tract?.displayTitle ?: "Tract $geoid"
        return StreetParkingResponse(
            county = county.apiValue,
            geoid = geoid,
            center = listOf(lat, lon),
            candidates = listOf(
                ParkingSpot(
                    id = "offline-$geoid-1",
                    kind = "sheltered_curb",
                    label = "$label — Primary Curb",
                    streetAddress = "$label (${county.displayName})",
                    cornerOrBay = "Offline fallback pin — connect to live server for exact TIGERweb & BigQuery curbs",
                    adaAccessible = true,
                    distanceMeters = 0,
                    permitNote = if (county == CountyKey.FULTON) {
                        "Coordinate City of Atlanta / Fulton County mobile clinic permit."
                    } else {
                        "Requires NYC DOT Street Activity / Mobile Health Unit Curb Permit."
                    },
                    latitude = lat,
                    longitude = lon,
                    source = "Offline fallback",
                ),
            ),
        )
    }

    suspend fun pinCustomCurb(
        county: CountyKey,
        lat: Double,
        lon: Double,
        config: ServerConfig,
    ): ParkingSpot {
        if (config.hasLiveServer) {
            return apiClient.pinCustomCurb(
                baseUrl = config.normalizedBaseUrl,
                county = county,
                lat = lat,
                lon = lon,
            )
        }
        return ParkingSpot(
            id = "custom-${"%.5f".format(lat)}-${"%.5f".format(lon)}",
            kind = "custom_curb",
            label = "Custom Curb Pin",
            streetAddress = "${"%.5f".format(lat)}, ${"%.5f".format(lon)} (${county.displayName})",
            cornerOrBay = "Operator-pinned curb · verify 45-ft van clearance",
            adaAccessible = true,
            distanceMeters = 0,
            permitNote = if (county == CountyKey.FULTON) {
                "Coordinate City of Atlanta / Fulton County right-of-way permit."
            } else {
                "Requires NYC DOT Street Activity / Mobile Health Unit Curb Permit."
            },
            latitude = lat,
            longitude = lon,
            source = "Operator Pin",
        )
    }
}
