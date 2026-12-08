package org.carecompass.android.data.model

import java.util.Locale
import kotlin.math.roundToInt

data class MetricSpec(
    val metric: ChoroplethMetric,
    val label: String,
    val shortLabel: String,
    val unit: String,
    val scaleTag: String,
    val scaleWarning: String? = null,
    val bronxOnly: Boolean = false,
    val breaks: List<Double>,
    val colors: List<String>,
    val formatValue: (Double) -> String,
)

object MetricConfig {
    private val warmRamp = listOf(
        "#f4f1ea",
        "#fde68a",
        "#fbbf24",
        "#f97316",
        "#dc2626",
        "#7f1d1d",
    )

    private val tealRamp = listOf(
        "#f1f5f9",
        "#bae6fd",
        "#38bdf8",
        "#0284c7",
        "#1e40af",
        "#172554",
    )

    private val purpleRamp = listOf(
        "#f5f3ff",
        "#ddd6fe",
        "#a78bfa",
        "#7c3aed",
        "#5b21b6",
        "#2e1065",
    )

    val orderedMetrics: List<ChoroplethMetric> = listOf(
        ChoroplethMetric.PCT_UNINSURED,
        ChoroplethMetric.PCT_LACK_TRANSPORT,
        ChoroplethMetric.PCT_MOBILITY_DIFFICULTY,
        ChoroplethMetric.ADA_SUBWAY_GAP_M,
        ChoroplethMetric.KM_TO_SAFETY_NET,
        ChoroplethMetric.MEAN_PM,
    )

    val specs: Map<ChoroplethMetric, MetricSpec> = mapOf(
        ChoroplethMetric.PCT_UNINSURED to MetricSpec(
            metric = ChoroplethMetric.PCT_UNINSURED,
            label = "Uninsured (18–64)",
            shortLabel = "Uninsured %",
            unit = "%",
            scaleTag = "Census tract · modeled (CDC PLACES)",
            breaks = listOf(6.0, 12.0, 18.0, 24.0, 30.0),
            colors = warmRamp,
            formatValue = { String.format(Locale.US, "%.1f%%", it) },
        ),
        ChoroplethMetric.PCT_LACK_TRANSPORT to MetricSpec(
            metric = ChoroplethMetric.PCT_LACK_TRANSPORT,
            label = "Lack Reliable Transport",
            shortLabel = "Lack Transport %",
            unit = "%",
            scaleTag = "Census tract · modeled (CDC PLACES)",
            breaks = listOf(8.0, 14.0, 20.0, 26.0, 32.0),
            colors = warmRamp,
            formatValue = { String.format(Locale.US, "%.1f%%", it) },
        ),
        ChoroplethMetric.PCT_MOBILITY_DIFFICULTY to MetricSpec(
            metric = ChoroplethMetric.PCT_MOBILITY_DIFFICULTY,
            label = "Mobility Difficulty",
            shortLabel = "Mobility Diff %",
            unit = "%",
            scaleTag = "Census tract · modeled (CDC PLACES)",
            breaks = listOf(10.0, 16.0, 22.0, 27.0, 32.0),
            colors = purpleRamp,
            formatValue = { String.format(Locale.US, "%.1f%%", it) },
        ),
        ChoroplethMetric.ADA_SUBWAY_GAP_M to MetricSpec(
            metric = ChoroplethMetric.ADA_SUBWAY_GAP_M,
            label = "ADA Subway Gap",
            shortLabel = "ADA Subway Gap",
            unit = "m",
            scaleTag = "Tract centroid → MTA station (straight-line)",
            bronxOnly = true,
            breaks = listOf(1.0, 250.0, 500.0, 850.0, 1200.0),
            colors = purpleRamp,
            formatValue = { "+${it.roundToInt()} m" },
        ),
        ChoroplethMetric.KM_TO_SAFETY_NET to MetricSpec(
            metric = ChoroplethMetric.KM_TO_SAFETY_NET,
            label = "Safety-Net Clinic Distance",
            shortLabel = "Safety-Net km",
            unit = "km",
            scaleTag = "Tract centroid → federal clinic (upper bound)",
            breaks = listOf(0.6, 1.5, 3.0, 6.0, 12.0),
            colors = tealRamp,
            formatValue = { String.format(Locale.US, "%.2f km", it) },
        ),
        ChoroplethMetric.MEAN_PM to MetricSpec(
            metric = ChoroplethMetric.MEAN_PM,
            label = "PM2.5 — 12 km Grid (Trap)",
            shortLabel = "PM2.5 (Trap)",
            unit = "µg/m³",
            scaleTag = "12 km EPA modeling grid wearing tract ID",
            scaleWarning = "Notice the flat single-color map: a 12 km grid cannot separate neighborhoods.",
            breaks = listOf(6.0, 8.0, 10.0, 12.0, 15.0),
            colors = tealRamp,
            formatValue = { String.format(Locale.US, "%.2f µg/m³", it) },
        ),
    )

    fun specFor(metric: ChoroplethMetric): MetricSpec = specs.getValue(metric)

    fun metricValue(props: TractProperties, metric: ChoroplethMetric): Double? = when (metric) {
        ChoroplethMetric.PCT_UNINSURED -> props.pctUninsured
        ChoroplethMetric.PCT_LACK_TRANSPORT -> props.pctLackTransport
        ChoroplethMetric.PCT_MOBILITY_DIFFICULTY -> props.pctMobilityDifficulty
        ChoroplethMetric.ADA_SUBWAY_GAP_M -> props.adaSubwayGapM
        ChoroplethMetric.KM_TO_SAFETY_NET -> props.kmToSafetyNet
        ChoroplethMetric.MEAN_PM -> props.meanPm
    }

    fun colorHexFor(metric: ChoroplethMetric, value: Double?): String {
        if (value == null || !value.isFinite()) return "#e5e7eb"
        val spec = specFor(metric)
        for (i in spec.breaks.indices) {
            if (value < spec.breaks[i]) {
                return spec.colors[i]
            }
        }
        return spec.colors.last()
    }

    fun formatResolutionScale(scale: String): String = when (scale) {
        "grid_12km" -> "12 km grid"
        "health_service_area" -> "Multi-county HSA"
        "facility" -> "Facility point"
        else -> "Census tract"
    }

    fun demoPrompts(county: CountyKey): List<String> = when (county) {
        CountyKey.BRONX -> listOf(
            "Plan 4 Saturday mobile clinic stops in The Bronx.",
            "Plan 4 Saturday stops in The Bronx prioritizing mobility difficulty and ADA subway gaps.",
            "Plan 4 Saturday stops in The Bronx and document why 12 km PM2.5 and unavailable respiratory trends cannot rank neighborhoods.",
        )
        CountyKey.FULTON -> listOf(
            "Plan 4 Saturday mobile clinic stops in Fulton County, GA.",
            "Plan 4 Saturday stops in Fulton County, GA prioritizing safety-net clinic distance gaps and no-vehicle households.",
            "Plan 4 Saturday stops in Fulton County, GA and document empty federal HPSA shortage areas and 12 km PM2.5 limits.",
        )
    }
}
