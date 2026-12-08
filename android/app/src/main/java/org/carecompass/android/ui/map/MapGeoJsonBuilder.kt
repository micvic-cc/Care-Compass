package org.carecompass.android.ui.map

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.BasemapMode
import org.carecompass.android.data.model.CareSitePoint
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.StreetLineFeature
import org.carecompass.android.data.model.SubwayStationPoint
import org.carecompass.android.data.model.TractProperties

object MapGeoJsonBuilder {

    fun buildBaseStyleJson(mode: BasemapMode): String {
        val (tileUrl, attribution, maxZoom, saturation, opacity) = when (mode) {
            BasemapMode.USGS_AERIAL -> StyleParams(
                url = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
                attribution = "Aerial Orthoimagery: USGS The National Map (US Public Domain)",
                maxZoom = 16,
                saturation = -0.10,
                opacity = 1.0,
            )
            BasemapMode.OSM -> StyleParams(
                url = "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                attribution = "© OpenStreetMap contributors",
                maxZoom = 18,
                saturation = -0.45,
                opacity = 0.92,
            )
            BasemapMode.USGS_TOPO -> StyleParams(
                url = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}",
                attribution = "USGS The National Map (US Public Domain)",
                maxZoom = 16,
                saturation = -0.55,
                opacity = 0.90,
            )
        }
        return """
            {
              "version": 8,
              "name": "CareCompassBase",
              "sources": {
                "basemap": {
                  "type": "raster",
                  "tiles": ["$tileUrl"],
                  "tileSize": 256,
                  "maxzoom": $maxZoom,
                  "attribution": "$attribution"
                }
              },
              "layers": [
                {
                  "id": "background",
                  "type": "background",
                  "paint": { "background-color": "#f6f6f4" }
                },
                {
                  "id": "basemap-layer",
                  "type": "raster",
                  "source": "basemap",
                  "paint": {
                    "raster-saturation": $saturation,
                    "raster-opacity": $opacity
                  }
                }
              ]
            }
        """.trimIndent()
    }

    private data class StyleParams(
        val url: String,
        val attribution: String,
        val maxZoom: Int,
        val saturation: Double,
        val opacity: Double,
    )

    fun buildTractsGeoJson(
        data: MapDataResponse?,
        metric: ChoroplethMetric,
        plan: AgentPlan?,
        selectedTractId: String?,
        streetFocusGeoid: String? = null,
        aerialMode: Boolean = false,
    ): String {
        if (data == null || data.tracts.features.isEmpty()) {
            return EMPTY_FEATURE_COLLECTION
        }
        val plannedIds = plan?.stops?.map { it.tractGeoid }?.toSet().orEmpty()
        val inStreetMode = !streetFocusGeoid.isNullOrBlank()
        val features = buildJsonArray {
            for (feat in data.tracts.features) {
                val props = feat.properties
                val value = MetricConfig.metricValue(props, metric)
                val fillColor = MetricConfig.colorHexFor(metric, value)
                val isSelected = props.geoId == selectedTractId
                val isFocusedStreet = props.geoId == streetFocusGeoid
                val isPlanned = props.geoId in plannedIds

                val fillOpacity = when {
                    inStreetMode && isFocusedStreet -> if (aerialMode) 0.14 else 0.22
                    inStreetMode -> 0.06
                    isSelected -> 0.80
                    isPlanned -> 0.74
                    else -> 0.56
                }
                val strokeColor = when {
                    isFocusedStreet -> "#f5c400"
                    isSelected -> "#15171c"
                    isPlanned -> "#15171c"
                    inStreetMode -> if (aerialMode) "#ffffff" else "#94a3b8"
                    else -> "#57534e"
                }
                val strokeWidth = when {
                    isFocusedStreet -> 3.0
                    isSelected -> 3.0
                    isPlanned -> 2.1
                    inStreetMode -> 0.5
                    else -> 0.7
                }
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("id", props.geoId)
                        put("geometry", feat.geometry)
                        put(
                            "properties",
                            buildJsonObject {
                                put("geo_id", props.geoId)
                                put("_fillColor", fillColor)
                                put("_fillOpacity", fillOpacity)
                                put("_strokeColor", strokeColor)
                                put("_strokeWidth", strokeWidth)
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun buildCareSitesGeoJson(sites: List<CareSitePoint>): String {
        if (sites.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val features = buildJsonArray {
            for (site in sites) {
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("geometry", pointGeometry(site.longitude, site.latitude))
                        put(
                            "properties",
                            buildJsonObject {
                                put("name", site.name)
                                put("site_kind", site.siteKind)
                                put("address", site.address.orEmpty())
                                put("hours", site.hoursPerWeek?.toInt() ?: -1)
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun buildSubwaysGeoJson(stations: List<SubwayStationPoint>): String {
        if (stations.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val features = buildJsonArray {
            for (s in stations) {
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("geometry", pointGeometry(s.longitude, s.latitude))
                        put(
                            "properties",
                            buildJsonObject {
                                put("stop_name", s.stopName)
                                put("routes", s.daytimeRoutes.orEmpty())
                                put("ada", s.ada)
                                put("_color", if (s.ada == 1) "#15803d" else "#b91c1c")
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun buildStopsGeoJson(
        plan: AgentPlan?,
        audit: AgentAudit?,
        tractIndex: Map<String, TractProperties>,
        focusedDay: Int? = null,
    ): String {
        val stops = plan?.stops.orEmpty()
        if (stops.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val findingByTract = audit?.findings?.associateBy { it.tractGeoid }.orEmpty()

        val features = buildJsonArray {
            for (stop in stops) {
                val tract = tractIndex[stop.tractGeoid]
                val lat = stop.parking?.latitude ?: tract?.latitude ?: continue
                val lon = stop.parking?.longitude ?: tract?.longitude ?: continue
                val severity = findingByTract[stop.tractGeoid]?.severity ?: "none"
                val iconId = if (focusedDay == stop.saturday) {
                    vanPillIconId(stop.saturday)
                } else {
                    stopIconId(stop.saturday, severity)
                }
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("geometry", pointGeometry(lon, lat))
                        put(
                            "properties",
                            buildJsonObject {
                                put("geo_id", stop.tractGeoid)
                                put("saturday", stop.saturday)
                                put("severity", severity)
                                put("iconId", iconId)
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun buildStreetLinesGeoJson(
        streets: List<StreetLineFeature>,
        aerialMode: Boolean,
    ): String {
        if (streets.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val lineColor = if (aerialMode) "#ffffff" else "#1e293b"
        val features = buildJsonArray {
            for (road in streets) {
                val roadClass = road.properties["roadClass"]?.jsonPrimitive?.content.orEmpty()
                val isMajor = roadClass == "primary" || roadClass == "secondary"
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("geometry", road.geometry)
                        put(
                            "properties",
                            buildJsonObject {
                                put("_color", lineColor)
                                put("_width", if (isMajor) 2.4 else 1.3)
                                put("_opacity", if (aerialMode) 0.42 else 0.30)
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun buildParkingCandidatesGeoJson(
        candidates: List<ParkingSpot>,
        activeSpotId: String?,
    ): String {
        if (candidates.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val features = buildJsonArray {
            candidates.take(4).forEachIndexed { idx, spot ->
                if (spot.id == activeSpotId) return@forEachIndexed
                val isPartner = spot.kind == "partner_facility"
                add(
                    buildJsonObject {
                        put("type", "Feature")
                        put("geometry", pointGeometry(spot.longitude, spot.latitude))
                        put(
                            "properties",
                            buildJsonObject {
                                put("candidateId", spot.id)
                                put("label", spot.label)
                                put("iconId", candidatePinIconId(idx + 1, isPartner))
                            },
                        )
                    },
                )
            }
        }
        return buildFeatureCollection(features).toString()
    }

    fun stopIconId(saturday: Int, severity: String): String {
        val normalized = when (severity) {
            "pass", "warn", "fail" -> severity
            else -> "none"
        }
        return "stop-pin-$saturday-$normalized"
    }

    fun vanPillIconId(saturday: Int): String = "van-pill-$saturday"

    fun candidatePinIconId(index: Int, isPartner: Boolean): String =
        if (isPartner) "curb-p$index-blue" else "curb-p$index-green"

    private fun pointGeometry(lon: Double, lat: Double): JsonObject = buildJsonObject {
        put("type", "Point")
        put(
            "coordinates",
            JsonArray(listOf(JsonPrimitive(lon), JsonPrimitive(lat))),
        )
    }

    private fun buildFeatureCollection(features: JsonArray): JsonObject = buildJsonObject {
        put("type", "FeatureCollection")
        put("features", features)
    }

    const val EMPTY_FEATURE_COLLECTION = """{"type":"FeatureCollection","features":[]}"""
}
