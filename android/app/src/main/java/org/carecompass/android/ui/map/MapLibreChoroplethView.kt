package org.carecompass.android.ui.map

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.ui.FocusRequest
import org.carecompass.android.ui.MapPointCallout
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource

private const val SRC_TRACTS = "tracts-source"
private const val SRC_CARE_SITES = "care-sites-source"
private const val SRC_SUBWAYS = "subways-source"
private const val SRC_STOPS = "stops-source"

private const val LAYER_TRACTS_FILL = "tracts-fill"
private const val LAYER_TRACTS_OUTLINE = "tracts-outline"
private const val LAYER_CARE_SITES = "care-sites-layer"
private const val LAYER_SUBWAYS = "subways-layer"
private const val LAYER_STOPS = "stops-layer"

@Composable
fun MapLibreChoroplethView(
    county: CountyKey,
    data: MapDataResponse?,
    metric: ChoroplethMetric,
    showSubways: Boolean,
    showClinics: Boolean,
    useOsmBasemap: Boolean,
    plan: AgentPlan?,
    audit: AgentAudit?,
    tractIndex: Map<String, TractProperties>,
    selectedTractId: String?,
    focusRequest: FocusRequest?,
    onSelectTractId: (String) -> Unit,
    onPointCallout: (MapPointCallout?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val currentOnSelectTractId by rememberUpdatedState(onSelectTractId)
    val currentOnPointCallout by rememberUpdatedState(onPointCallout)

    val mapView = remember {
        MapView(context).apply {
            onCreate(null)
        }
    }

    var mapInstance by remember { mutableStateOf<MapLibreMap?>(null) }
    var styleReadyVersion by remember { mutableStateOf(0) }
    var lastCameraCounty by remember { mutableStateOf<CountyKey?>(null) }

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                Lifecycle.Event.ON_DESTROY -> mapView.onDestroy()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            mapView.onStart()
        }
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            mapView.onResume()
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapView.onPause()
            mapView.onStop()
            mapView.onDestroy()
        }
    }

    // Initialize MapLibreMap once
    LaunchedEffect(mapView) {
        mapView.getMapAsync { map ->
            map.uiSettings.apply {
                isCompassEnabled = true
                isRotateGesturesEnabled = true
                isTiltGesturesEnabled = false
                isAttributionEnabled = true
                isLogoEnabled = false
            }

            map.cameraPosition = CameraPosition.Builder()
                .target(LatLng(county.defaultLat, county.defaultLon))
                .zoom(county.defaultZoom)
                .build()
            lastCameraCounty = county

            map.addOnMapClickListener { latLng ->
                val screenPt = map.projection.toScreenLocation(latLng)
                val pinBox = RectF(screenPt.x - 28f, screenPt.y - 28f, screenPt.x + 28f, screenPt.y + 28f)
                val dotBox = RectF(screenPt.x - 18f, screenPt.y - 18f, screenPt.x + 18f, screenPt.y + 18f)

                // 1. Check Saturday stop pins first
                val stopHits = map.queryRenderedFeatures(pinBox, LAYER_STOPS)
                if (stopHits.isNotEmpty()) {
                    val geoid = stopHits.first().getStringProperty("geo_id")
                    if (!geoid.isNullOrBlank()) {
                        currentOnSelectTractId(geoid)
                        return@addOnMapClickListener true
                    }
                }

                // 2. Check Subway stations (Bronx)
                val subwayHits = map.queryRenderedFeatures(dotBox, LAYER_SUBWAYS)
                if (subwayHits.isNotEmpty()) {
                    val f = subwayHits.first()
                    val name = f.getStringProperty("stop_name") ?: "MTA Subway"
                    val routes = f.getStringProperty("routes").orEmpty()
                    val ada = f.getNumberProperty("ada")?.toInt() ?: 0
                    currentOnPointCallout(
                        MapPointCallout(
                            title = name,
                            subtitle = if (routes.isNotBlank()) "Lines: $routes" else "Bronx MTA Subway Station",
                            badge = if (ada == 1) "ADA Elevator" else "Stairs Only",
                            isPositive = ada == 1,
                        ),
                    )
                    return@addOnMapClickListener true
                }

                // 3. Check Federal Care Sites
                val careHits = map.queryRenderedFeatures(dotBox, LAYER_CARE_SITES)
                if (careHits.isNotEmpty()) {
                    val f = careHits.first()
                    val name = f.getStringProperty("name") ?: "Federal Care Site"
                    val kind = f.getStringProperty("site_kind") ?: "Clinic"
                    val address = f.getStringProperty("address").orEmpty()
                    val hours = f.getNumberProperty("hours")?.toInt() ?: -1
                    val hrsSuffix = if (hours > 0) " · $hours hrs/wk" else ""
                    currentOnPointCallout(
                        MapPointCallout(
                            title = name,
                            subtitle = if (address.isNotBlank()) "$address$hrsSuffix" else "Federal CMS/HRSA Site$hrsSuffix",
                            badge = kind,
                            isPositive = true,
                        ),
                    )
                    return@addOnMapClickListener true
                }

                // 4. Check Census Tract polygons
                val tractHits = map.queryRenderedFeatures(screenPt, LAYER_TRACTS_FILL)
                if (tractHits.isNotEmpty()) {
                    val geoid = tractHits.first().getStringProperty("geo_id")
                    if (!geoid.isNullOrBlank()) {
                        currentOnSelectTractId(geoid)
                        return@addOnMapClickListener true
                    }
                }

                currentOnPointCallout(null)
                false
            }

            mapInstance = map
        }
    }

    // Load or reload style when basemap preference changes
    LaunchedEffect(mapInstance, useOsmBasemap) {
        val map = mapInstance ?: return@LaunchedEffect
        val styleJson = MapGeoJsonBuilder.buildBaseStyleJson(useOsmBasemap)
        map.setStyle(Style.Builder().fromJson(styleJson)) { style ->
            installCareCompassLayers(context, style)
            styleReadyVersion += 1
        }
    }

    // Fly camera when switching counties
    LaunchedEffect(mapInstance, county, data?.county) {
        val map = mapInstance ?: return@LaunchedEffect
        if (lastCameraCounty != county) {
            val targetLat = data?.center?.getOrNull(0) ?: county.defaultLat
            val targetLon = data?.center?.getOrNull(1) ?: county.defaultLon
            val targetZoom = county.defaultZoom
            map.animateCamera(
                CameraUpdateFactory.newCameraPosition(
                    CameraPosition.Builder()
                        .target(LatLng(targetLat, targetLon))
                        .zoom(targetZoom)
                        .build(),
                ),
                600,
            )
            lastCameraCounty = county
        }
    }

    // Update tracts choropleth source whenever data, metric, plan, or selection changes
    LaunchedEffect(mapInstance, styleReadyVersion, data, metric, plan, selectedTractId) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect
        val geoJson = MapGeoJsonBuilder.buildTractsGeoJson(data, metric, plan, selectedTractId)
        style.getSourceAs<GeoJsonSource>(SRC_TRACTS)?.setGeoJson(geoJson)
    }

    // Update Care Sites & Subways sources + visibility
    LaunchedEffect(mapInstance, styleReadyVersion, data, showClinics, showSubways, county) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect

        val careGeoJson = MapGeoJsonBuilder.buildCareSitesGeoJson(data?.careSites.orEmpty())
        style.getSourceAs<GeoJsonSource>(SRC_CARE_SITES)?.setGeoJson(careGeoJson)
        style.getLayer(LAYER_CARE_SITES)?.setProperties(
            PropertyFactory.visibility(if (showClinics) Property.VISIBLE else Property.NONE),
        )

        val subwayGeoJson = MapGeoJsonBuilder.buildSubwaysGeoJson(data?.subwayStations.orEmpty())
        style.getSourceAs<GeoJsonSource>(SRC_SUBWAYS)?.setGeoJson(subwayGeoJson)
        val subwaysVisible = showSubways && county == CountyKey.BRONX
        style.getLayer(LAYER_SUBWAYS)?.setProperties(
            PropertyFactory.visibility(if (subwaysVisible) Property.VISIBLE else Property.NONE),
        )
    }

    // Update Saturday Stop Pins
    LaunchedEffect(mapInstance, styleReadyVersion, plan, audit, tractIndex) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect
        val stopsGeoJson = MapGeoJsonBuilder.buildStopsGeoJson(plan, audit, tractIndex)
        style.getSourceAs<GeoJsonSource>(SRC_STOPS)?.setGeoJson(stopsGeoJson)
    }

    // Smooth camera focus when user taps a stop in Schedule or Audit
    LaunchedEffect(mapInstance, focusRequest) {
        val req = focusRequest ?: return@LaunchedEffect
        val map = mapInstance ?: return@LaunchedEffect
        val tract = tractIndex[req.geoid] ?: return@LaunchedEffect
        val lat = tract.latitude ?: return@LaunchedEffect
        val lon = tract.longitude ?: return@LaunchedEffect
        map.animateCamera(
            CameraUpdateFactory.newCameraPosition(
                CameraPosition.Builder()
                    .target(LatLng(lat, lon))
                    .zoom(13.6)
                    .build(),
            ),
            650,
        )
    }

    AndroidView(
        factory = { mapView },
        modifier = modifier,
    )
}

private fun installCareCompassLayers(context: Context, style: Style) {
    // Register crisp numbered Saturday stop badges (days 1..4 × pass/warn/fail/none)
    val severities = listOf("none", "pass", "warn", "fail")
    val density = context.resources.displayMetrics.density
    for (day in 1..4) {
        for (sev in severities) {
            val id = MapGeoJsonBuilder.stopIconId(day, sev)
            if (style.getImage(id) == null) {
                style.addImage(id, createStopBadgeBitmap(day, sev, density))
            }
        }
    }

    if (style.getSource(SRC_TRACTS) == null) {
        style.addSource(GeoJsonSource(SRC_TRACTS, MapGeoJsonBuilder.EMPTY_FEATURE_COLLECTION))
    }
    if (style.getSource(SRC_CARE_SITES) == null) {
        style.addSource(GeoJsonSource(SRC_CARE_SITES, MapGeoJsonBuilder.EMPTY_FEATURE_COLLECTION))
    }
    if (style.getSource(SRC_SUBWAYS) == null) {
        style.addSource(GeoJsonSource(SRC_SUBWAYS, MapGeoJsonBuilder.EMPTY_FEATURE_COLLECTION))
    }
    if (style.getSource(SRC_STOPS) == null) {
        style.addSource(GeoJsonSource(SRC_STOPS, MapGeoJsonBuilder.EMPTY_FEATURE_COLLECTION))
    }

    if (style.getLayer(LAYER_TRACTS_FILL) == null) {
        style.addLayer(
            FillLayer(LAYER_TRACTS_FILL, SRC_TRACTS).withProperties(
                PropertyFactory.fillColor(Expression.get("_fillColor")),
                PropertyFactory.fillOpacity(Expression.get("_fillOpacity")),
            ),
        )
    }

    if (style.getLayer(LAYER_TRACTS_OUTLINE) == null) {
        style.addLayer(
            LineLayer(LAYER_TRACTS_OUTLINE, SRC_TRACTS).withProperties(
                PropertyFactory.lineColor(Expression.get("_strokeColor")),
                PropertyFactory.lineWidth(Expression.get("_strokeWidth")),
            ),
        )
    }

    if (style.getLayer(LAYER_CARE_SITES) == null) {
        style.addLayer(
            CircleLayer(LAYER_CARE_SITES, SRC_CARE_SITES).withProperties(
                PropertyFactory.circleColor("#0284c7"),
                PropertyFactory.circleRadius(5.2f),
                PropertyFactory.circleStrokeColor("#ffffff"),
                PropertyFactory.circleStrokeWidth(1.5f),
            ),
        )
    }

    if (style.getLayer(LAYER_SUBWAYS) == null) {
        style.addLayer(
            CircleLayer(LAYER_SUBWAYS, SRC_SUBWAYS).withProperties(
                PropertyFactory.circleColor(Expression.get("_color")),
                PropertyFactory.circleRadius(4.6f),
                PropertyFactory.circleStrokeColor("#ffffff"),
                PropertyFactory.circleStrokeWidth(1.5f),
            ),
        )
    }

    if (style.getLayer(LAYER_STOPS) == null) {
        style.addLayer(
            SymbolLayer(LAYER_STOPS, SRC_STOPS).withProperties(
                PropertyFactory.iconImage(Expression.get("iconId")),
                PropertyFactory.iconAllowOverlap(true),
                PropertyFactory.iconIgnorePlacement(true),
            ),
        )
    }
}

private fun createStopBadgeBitmap(day: Int, severity: String, density: Float): Bitmap {
    val sizePx = (36f * density).toInt().coerceAtLeast(64)
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val cx = sizePx / 2f
    val cy = sizePx / 2f
    val outerRadius = sizePx * 0.44f
    val innerRadius = sizePx * 0.34f

    val ringColor = when (severity) {
        "fail" -> Color.parseColor("#DC2626")
        "warn" -> Color.parseColor("#D97706")
        "pass" -> Color.parseColor("#15803D")
        else -> Color.parseColor("#15171C")
    }
    val fillColor = if (severity == "fail") {
        Color.parseColor("#FEE2E2")
    } else {
        Color.parseColor("#F5C400")
    }

    val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(65, 21, 23, 28)
    }
    canvas.drawCircle(cx, cy + density * 1.5f, outerRadius, shadowPaint)

    val whiteHalo = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
    }
    canvas.drawCircle(cx, cy, outerRadius, whiteHalo)

    val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ringColor
    }
    canvas.drawCircle(cx, cy, outerRadius - density * 1.6f, ringPaint)

    val centerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = fillColor
    }
    canvas.drawCircle(cx, cy, innerRadius, centerPaint)

    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = if (severity == "fail") Color.parseColor("#991B1B") else Color.parseColor("#15171C")
        textSize = sizePx * 0.42f
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val baseline = cy - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText(day.toString(), cx, baseline, textPaint)

    return bitmap
}
