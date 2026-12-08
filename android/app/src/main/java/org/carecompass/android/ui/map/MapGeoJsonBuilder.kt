package org.carecompass.android.ui.map

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.CareSitePoint
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.SubwayStationPoint
import org.carecompass.android.data.model.TractProperties

object MapGeoJsonBuilder {

    fun buildBaseStyleJson(useOsm: Boolean): String {
        val tileUrl = if (useOsm) {
            "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        } else {
            "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}"
        }
        val attribution = if (useOsm) {
            "© OpenStreetMap contributors"
        } else {
            "USGS The National Map (US Public Domain)"
        }
        val maxZoom = if (useOsm) 18 else 16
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
                    "raster-saturation": -0.55,
                    "raster-opacity": 0.90
                  }
                }
              ]
            }
        """.trimIndent()
    }

    fun buildTractsGeoJson(
        data: MapDataResponse?,
        metric: ChoroplethMetric,
        plan: AgentPlan?,
        selectedTractId: String?,
    ): String {
        if (data == null || data.tracts.features.isEmpty()) {
            return EMPTY_FEATURE_COLLECTION
        }
        val plannedIds = plan?.stops?.map { it.tractGeoid }?.toSet().orEmpty()
        val features = buildJsonArray {
            for (feat in data.tracts.features) {
                val props = feat.properties
                val value = MetricConfig.metricValue(props, metric)
                val fillColor = MetricConfig.colorHexFor(metric, value)
                val isSelected = props.geoId == selectedTractId
                val isPlanned = props.geoId in plannedIds
                val fillOpacity = when {
                    isSelected -> 0.80
                    isPlanned -> 0.74
                    else -> 0.56
                }
                val strokeColor = when {
                    isSelected -> "#15171c"
                    isPlanned -> "#15171c"
                    else -> "#57534e"
                }
                val strokeWidth = when {
                    isSelected -> 3.0
                    isPlanned -> 2.1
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
    ): String {
        val stops = plan?.stops.orEmpty()
        if (stops.isEmpty()) return EMPTY_FEATURE_COLLECTION
        val findingByTract = audit?.findings?.associateBy { it.tractGeoid }.orEmpty()

        val features = buildJsonArray {
            for (stop in stops) {
                val tract = tractIndex[stop.tractGeoid] ?: continue
                val lat = tract.latitude ?: continue
                val lon = tract.longitude ?: continue
                val severity = findingByTract[stop.tractGeoid]?.severity ?: "none"
                val iconId = stopIconId(stop.saturday, severity)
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

    fun stopIconId(saturday: Int, severity: String): String {
        val normalized = when (severity) {
            "pass", "warn", "fail" -> severity
            else -> "none"
        }
        return "stop-pin-$saturday-$normalized"
    }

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
