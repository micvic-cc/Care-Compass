package org.carecompass.android.data.remote

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.BilingualFlyer
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.StageState
import org.carecompass.android.data.model.StreamTurn
import org.carecompass.android.data.model.StreetParkingResponse
import java.io.IOException
import java.util.concurrent.TimeUnit

@Serializable
private data class StreamRequestBody(
    val sessionId: String? = null,
    val message: String,
    val county: String,
)

@Serializable
private data class PinCurbRequestBody(
    val county: String,
    val lat: Double,
    val lon: Double,
)

@Serializable
private data class PinCurbResponse(
    val ok: Boolean = true,
    val spot: ParkingSpot,
)

class CareCompassApiClient(
    private val json: Json = DefaultJson,
) {
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .readTimeout(300, TimeUnit.SECONDS)
        .build()

    suspend fun fetchMapData(
        baseUrl: String,
        county: CountyKey,
        refresh: Boolean = false,
    ): MapDataResponse = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/')
        val refreshSuffix = if (refresh) "&refresh=1" else ""
        val request = Request.Builder()
            .url("$cleanBase/api/map-data?county=${county.apiValue}$refreshSuffix")
            .get()
            .build()

        httpClient.newCall(request).execute().use { response ->
            val body = response.body?.string() ?: throw IOException("Empty map-data response")
            if (!response.isSuccessful) {
                throw IOException("Map API returned HTTP ${response.code}")
            }
            json.decodeFromString<MapDataResponse>(body)
        }
    }

    suspend fun fetchStreetParking(
        baseUrl: String,
        county: CountyKey,
        geoid: String,
        lat: Double? = null,
        lon: Double? = null,
    ): StreetParkingResponse = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/')
        val params = buildList {
            add("county=${county.apiValue}")
            if (geoid.isNotBlank()) add("geoid=$geoid")
            if (lat != null && lon != null) {
                add("lat=$lat")
                add("lon=$lon")
            }
        }.joinToString("&")
        val request = Request.Builder()
            .url("$cleanBase/api/street-parking?$params")
            .get()
            .build()

        httpClient.newCall(request).execute().use { response ->
            val body = response.body?.string() ?: throw IOException("Empty street-parking response")
            if (!response.isSuccessful) {
                throw IOException("Street parking API returned HTTP ${response.code}")
            }
            json.decodeFromString<StreetParkingResponse>(body)
        }
    }

    suspend fun pinCustomCurb(
        baseUrl: String,
        county: CountyKey,
        lat: Double,
        lon: Double,
    ): ParkingSpot = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/')
        val payload = json.encodeToString(
            PinCurbRequestBody.serializer(),
            PinCurbRequestBody(county = county.apiValue, lat = lat, lon = lon),
        )
        val request = Request.Builder()
            .url("$cleanBase/api/street-parking")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        httpClient.newCall(request).execute().use { response ->
            val body = response.body?.string() ?: throw IOException("Empty custom-curb response")
            if (!response.isSuccessful) {
                throw IOException("Pin curb API returned HTTP ${response.code}")
            }
            json.decodeFromString<PinCurbResponse>(body).spot
        }
    }

    fun streamChat(
        baseUrl: String,
        sessionId: String?,
        message: String,
        county: CountyKey,
    ): Flow<ChatStreamEvent> = flow {
        val cleanBase = baseUrl.trim().trimEnd('/')
        val payload = json.encodeToString(
            StreamRequestBody.serializer(),
            StreamRequestBody(
                sessionId = sessionId,
                message = message,
                county = county.apiValue,
            ),
        )
        val request = Request.Builder()
            .url("$cleanBase/api/chat/stream")
            .header("Accept", "text/event-stream")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        val call = httpClient.newCall(request)
        call.execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException("Stream API returned HTTP ${response.code}")
            }
            val source = response.body?.source() ?: throw IOException("Missing SSE response stream")
            val dataLines = mutableListOf<String>()

            while (currentCoroutineContext().isActive && !source.exhausted()) {
                val line = source.readUtf8Line() ?: break
                when {
                    line.isBlank() -> {
                        if (dataLines.isNotEmpty()) {
                            parseSsePayload(dataLines.joinToString("\n"), json)?.let { emit(it) }
                            dataLines.clear()
                        }
                    }
                    line.startsWith("data:") -> {
                        dataLines.add(line.removePrefix("data:").trim())
                    }
                }
            }
            if (dataLines.isNotEmpty()) {
                parseSsePayload(dataLines.joinToString("\n"), json)?.let { emit(it) }
            }
        }
    }.flowOn(Dispatchers.IO)

    companion object {
        val DefaultJson: Json = Json {
            ignoreUnknownKeys = true
            isLenient = true
            coerceInputValues = true
        }

        fun parseSsePayload(rawJson: String, json: Json = DefaultJson): ChatStreamEvent? {
            val obj = runCatching { json.decodeFromString<JsonObject>(rawJson) }.getOrNull() ?: return null
            val type = obj["type"]?.jsonPrimitive?.content ?: return null
            return runCatching {
                when (type) {
                    "meta" -> ChatStreamEvent.Meta(
                        sessionId = obj["sessionId"]?.jsonPrimitive?.content.orEmpty(),
                        source = obj["source"]?.jsonPrimitive?.content ?: "agent",
                    )
                    "stage" -> ChatStreamEvent.Stage(
                        agent = obj["agent"]?.jsonPrimitive?.content.orEmpty(),
                        state = StageState.fromApi(obj["state"]?.jsonPrimitive?.content),
                    )
                    "turn" -> obj["turn"]?.let {
                        ChatStreamEvent.Turn(json.decodeFromJsonElement<StreamTurn>(it))
                    }
                    "plan" -> obj["plan"]?.let {
                        ChatStreamEvent.Plan(json.decodeFromJsonElement<AgentPlan>(it))
                    }
                    "audit" -> obj["audit"]?.let {
                        ChatStreamEvent.Audit(json.decodeFromJsonElement<AgentAudit>(it))
                    }
                    "explanation" -> obj["flyer"]?.let {
                        ChatStreamEvent.Explanation(json.decodeFromJsonElement<BilingualFlyer>(it))
                    }
                    "done" -> ChatStreamEvent.Done
                    "error" -> ChatStreamEvent.Error(
                        obj["message"]?.jsonPrimitive?.content ?: "Unknown stream error",
                    )
                    else -> null
                }
            }.getOrNull()
        }
    }
}
