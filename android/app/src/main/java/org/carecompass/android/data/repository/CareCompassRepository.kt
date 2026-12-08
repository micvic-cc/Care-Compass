package org.carecompass.android.data.repository

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flow
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.ServerConfig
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
}
