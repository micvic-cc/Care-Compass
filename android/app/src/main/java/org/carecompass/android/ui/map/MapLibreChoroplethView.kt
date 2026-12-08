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
import org.carecompass.android.data.model.BasemapMode
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.ui.FocusRequest
import org.carecompass.android.ui.MapPointCallout
import org.carecompass.android.ui.StreetFocusState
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
private const val SRC_STREET_LINES = "street-lines-source"
private const val SRC_CARE_SITES = "care-sites-source"
private const val SRC_SUBWAYS = "subways-source"
private const val SRC_PARKING_CANDIDATES = "parking-candidates-source"
private const val SRC_STOPS = "stops-source"

private const val LAYER_TRACTS_FILL = "tracts-fill"
private const val LAYER_TRACTS_OUTLINE = "tracts-outline"
private const val LAYER_STREET_LINES = "street-lines-layer"
private const val LAYER_CARE_SITES = "care-sites-layer"
private const val LAYER_SUBWAYS = "subways-layer"
private const val LAYER_PARKING_CANDIDATES = "parking-candidates-layer"
private const val LAYER_STOPS = "stops-layer"

@Composable
fun MapLibreChoroplethView(
    county: CountyKey,
    data: MapDataResponse?,
    metric: ChoroplethMetric,
    showSubways: Boolean,
    showClinics: Boolean,
    basemapMode: BasemapMode,
    plan: AgentPlan?,
    audit: AgentAudit?,
    tractIndex: Map<String, TractProperties>,
    selectedTractId: String?,
    streetFocus: StreetFocusState?,
    activeStreetSpot: ParkingSpot?,
    droppingCustomPin: Boolean,
    focusRequest: FocusRequest?,
    overviewSeq: Int,
    onSelectTractId: (String) -> Unit,
    onSelectParkingCandidate: (String) -> Unit,
    onDropCustomPin: (Double, Double) -> Unit,
    onPointCallout: (MapPointCallout?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val currentOnSelectTractId by rememberUpdatedState(onSelectTractId)
    val currentOnSelectParking by rememberUpdatedState(onSelectParkingCandidate)
    val currentOnDropPin by rememberUpdatedState(onDropCustomPin)
    val currentOnPointCallout by rememberUpdatedState(onPointCallout)
    val currentDroppingPin by rememberUpdatedState(droppingCustomPin)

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
                // 0. Custom Curb Pin drop mode takes top priority
                if (currentDroppingPin) {
                    currentOnDropPin(latLng.latitude, latLng.longitude)
                    return@addOnMapClickListener true
                }

                val screenPt = map.projection.toScreenLocation(latLng)
                val pinBox = RectF(screenPt.x - 30f, screenPt.y - 30f, screenPt.x + 30f, screenPt.y + 30f)
                val dotBox = RectF(screenPt.x - 18f, screenPt.y - 18f, screenPt.x + 18f, screenPt.y + 18f)

                // 1. Check P1..P4 street curb candidate markers
                val curbHits = map.queryRenderedFeatures(pinBox, LAYER_PARKING_CANDIDATES)
                if (curbHits.isNotEmpty()) {
                    val candId = curbHits.first().getStringProperty("candidateId")
                    if (!candId.isNullOrBlank()) {
                        currentOnSelectParking(candId)
                        return@addOnMapClickListener true
                    }
                }

                // 2. Check Saturday stop pins
                val stopHits = map.queryRenderedFeatures(pinBox, LAYER_STOPS)
                if (stopHits.isNotEmpty()) {
                    val geoid = stopHits.first().getStringProperty("geo_id")
                    if (!geoid.isNullOrBlank()) {
                        currentOnSelectTractId(geoid)
                        return@addOnMapClickListener true
                    }
                }

                // 3. Check Subway stations (Bronx)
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

                // 4. Check Federal Care Sites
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

                // 5. Check Census Tract polygons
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

    // Load or reload style when basemap mode changes
    LaunchedEffect(mapInstance, basemapMode) {
        val map = mapInstance ?: return@LaunchedEffect
        val styleJson = MapGeoJsonBuilder.buildBaseStyleJson(basemapMode)
        map.setStyle(Style.Builder().fromJson(styleJson)) { style ->
            installCareCompassLayers(context, style)
            styleReadyVersion += 1
        }
    }

    // Fly camera when switching counties
    LaunchedEffect(mapInstance, county, data?.county) {
        val map = mapInstance ?: return@LaunchedEffect
        if (lastCameraCounty != county) {
            val targetLat = if (county == CountyKey.BRONX) county.defaultLat else (data?.center?.getOrNull(0) ?: county.defaultLat)
            val targetLon = if (county == CountyKey.BRONX) county.defaultLon else (data?.center?.getOrNull(1) ?: county.defaultLon)
            map.animateCamera(
                CameraUpdateFactory.newCameraPosition(
                    CameraPosition.Builder()
                        .target(LatLng(targetLat, targetLon))
                        .zoom(county.defaultZoom)
                        .build(),
                ),
                600,
            )
            lastCameraCounty = county
        }
    }

    // Return to county overview when exiting Street Drill-Down
    LaunchedEffect(mapInstance, overviewSeq) {
        if (overviewSeq == 0) return@LaunchedEffect
        val map = mapInstance ?: return@LaunchedEffect
        map.animateCamera(
            CameraUpdateFactory.newCameraPosition(
                CameraPosition.Builder()
                    .target(LatLng(county.defaultLat, county.defaultLon))
                    .zoom(county.defaultZoom)
                    .build(),
            ),
            650,
        )
    }

    // Update tracts choropleth source
    LaunchedEffect(mapInstance, styleReadyVersion, data, metric, plan, selectedTractId, streetFocus?.geoid, basemapMode) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect
        val geoJson = MapGeoJsonBuilder.buildTractsGeoJson(
            data = data,
            metric = metric,
            plan = plan,
            selectedTractId = selectedTractId,
            streetFocusGeoid = streetFocus?.geoid,
            aerialMode = basemapMode == BasemapMode.USGS_AERIAL,
        )
        style.getSourceAs<GeoJsonSource>(SRC_TRACTS)?.setGeoJson(geoJson)
    }

    // Update Care Sites & Subways sources + visibility (auto-dimmed during street drill-down)
    LaunchedEffect(mapInstance, styleReadyVersion, data, showClinics, showSubways, county, streetFocus != null) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect

        val careGeoJson = MapGeoJsonBuilder.buildCareSitesGeoJson(data?.careSites.orEmpty())
        style.getSourceAs<GeoJsonSource>(SRC_CARE_SITES)?.setGeoJson(careGeoJson)
        style.getLayer(LAYER_CARE_SITES)?.setProperties(
            PropertyFactory.visibility(if (showClinics && streetFocus == null) Property.VISIBLE else Property.NONE),
        )

        val subwayGeoJson = MapGeoJsonBuilder.buildSubwaysGeoJson(data?.subwayStations.orEmpty())
        style.getSourceAs<GeoJsonSource>(SRC_SUBWAYS)?.setGeoJson(subwayGeoJson)
        val subwaysVisible = showSubways && county == CountyKey.BRONX && streetFocus == null
        style.getLayer(LAYER_SUBWAYS)?.setProperties(
            PropertyFactory.visibility(if (subwaysVisible) Property.VISIBLE else Property.NONE),
        )
    }

    // Update TIGERweb street lines & P1..P4 curb candidate pins
    LaunchedEffect(mapInstance, styleReadyVersion, streetFocus, activeStreetSpot?.id, basemapMode) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect

        val streetsGeoJson = MapGeoJsonBuilder.buildStreetLinesGeoJson(
            streets = streetFocus?.streets.orEmpty(),
            aerialMode = basemapMode == BasemapMode.USGS_AERIAL,
        )
        style.getSourceAs<GeoJsonSource>(SRC_STREET_LINES)?.setGeoJson(streetsGeoJson)

        val candidatesGeoJson = MapGeoJsonBuilder.buildParkingCandidatesGeoJson(
            candidates = streetFocus?.candidates.orEmpty(),
            activeSpotId = activeStreetSpot?.id,
        )
        style.getSourceAs<GeoJsonSource>(SRC_PARKING_CANDIDATES)?.setGeoJson(candidatesGeoJson)
    }

    // Update Saturday Stop Pins (including VAN · D# pill on active street curb)
    LaunchedEffect(mapInstance, styleReadyVersion, plan, audit, tractIndex, streetFocus?.day) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect
        val stopsGeoJson = MapGeoJsonBuilder.buildStopsGeoJson(
            plan = plan,
            audit = audit,
            tractIndex = tractIndex,
            focusedDay = streetFocus?.day,
        )
        style.getSourceAs<GeoJsonSource>(SRC_STOPS)?.setGeoJson(stopsGeoJson)
    }

    // Smooth camera focus when jumping to a stop or zooming into street curb level
    LaunchedEffect(mapInstance, focusRequest) {
        val req = focusRequest ?: return@LaunchedEffect
        val map = mapInstance ?: return@LaunchedEffect
        val tract = tractIndex[req.geoid]
        val lat = req.lat ?: tract?.latitude ?: return@LaunchedEffect
        val lon = req.lon ?: tract?.longitude ?: return@LaunchedEffect
        map.animateCamera(
            CameraUpdateFactory.newCameraPosition(
                CameraPosition.Builder()
                    .target(LatLng(lat, lon))
                    .zoom(req.zoom)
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
    val density = context.resources.displayMetrics.density
    val severities = listOf("none", "pass", "warn", "fail")

    for (day in 1..4) {
        for (sev in severities) {
            val id = MapGeoJsonBuilder.stopIconId(day, sev)
            if (style.getImage(id) == null) {
                style.addImage(id, createStopBadgeBitmap(day, sev, density))
            }
        }
        val pillId = MapGeoJsonBuilder.vanPillIconId(day)
        if (style.getImage(pillId) == null) {
            style.addImage(pillId, createVanPillBitmap(day, density))
        }
        for (isPartner in listOf(false, true)) {
            val candId = MapGeoJsonBuilder.candidatePinIconId(day, isPartner)
            if (style.getImage(candId) == null) {
                style.addImage(candId, createCandidatePinBitmap(day, isPartner, density))
            }
        }
    }

    listOf(SRC_TRACTS, SRC_STREET_LINES, SRC_CARE_SITES, SRC_SUBWAYS, SRC_PARKING_CANDIDATES, SRC_STOPS).forEach { src ->
        if (style.getSource(src) == null) {
            style.addSource(GeoJsonSource(src, MapGeoJsonBuilder.EMPTY_FEATURE_COLLECTION))
        }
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

    if (style.getLayer(LAYER_STREET_LINES) == null) {
        style.addLayer(
            LineLayer(LAYER_STREET_LINES, SRC_STREET_LINES).withProperties(
                PropertyFactory.lineColor(Expression.get("_color")),
                PropertyFactory.lineWidth(Expression.get("_width")),
                PropertyFactory.lineOpacity(Expression.get("_opacity")),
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

    if (style.getLayer(LAYER_PARKING_CANDIDATES) == null) {
        style.addLayer(
            SymbolLayer(LAYER_PARKING_CANDIDATES, SRC_PARKING_CANDIDATES).withProperties(
                PropertyFactory.iconImage(Expression.get("iconId")),
                PropertyFactory.iconAllowOverlap(true),
                PropertyFactory.iconIgnorePlacement(true),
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
    val fillColor = if (severity == "fail") Color.parseColor("#FEE2E2") else Color.parseColor("#F5C400")

    val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(65, 21, 23, 28) }
    canvas.drawCircle(cx, cy + density * 1.5f, outerRadius, shadowPaint)

    val whiteHalo = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    canvas.drawCircle(cx, cy, outerRadius, whiteHalo)

    val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ringColor }
    canvas.drawCircle(cx, cy, outerRadius - density * 1.6f, ringPaint)

    val centerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fillColor }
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

private fun createVanPillBitmap(day: Int, density: Float): Bitmap {
    val widthPx = (78f * density).toInt().coerceAtLeast(140)
    val heightPx = (34f * density).toInt().coerceAtLeast(64)
    val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val pad = density * 2.5f
    val rect = RectF(pad, pad, widthPx - pad, heightPx - pad)
    val radius = heightPx / 2f

    val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#15171C") }
    canvas.drawRoundRect(rect, radius, radius, borderPaint)

    val innerPad = pad + density * 2.5f
    val innerRect = RectF(innerPad, innerPad, widthPx - innerPad, heightPx - innerPad)
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#F5C400") }
    canvas.drawRoundRect(innerRect, radius, radius, fillPaint)

    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#15171C")
        textSize = heightPx * 0.39f
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val cy = heightPx / 2f
    val baseline = cy - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText("VAN · D$day", widthPx / 2f, baseline, textPaint)
    return bitmap
}

private fun createCandidatePinBitmap(index: Int, isPartner: Boolean, density: Float): Bitmap {
    val sizePx = (28f * density).toInt().coerceAtLeast(52)
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val cx = sizePx / 2f
    val cy = sizePx / 2f
    val outer = sizePx * 0.45f
    val inner = sizePx * 0.37f

    val whitePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    canvas.drawCircle(cx, cy, outer, whitePaint)

    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor(if (isPartner) "#0284C7" else "#15803D")
    }
    canvas.drawCircle(cx, cy, inner, bgPaint)

    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = sizePx * 0.36f
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val baseline = cy - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText("P$index", cx, baseline, textPaint)
    return bitmap
}
