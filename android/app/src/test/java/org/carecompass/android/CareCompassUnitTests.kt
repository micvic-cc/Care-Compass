package org.carecompass.android

import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.AuditFinding
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.ChoroplethMetric
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.MetricConfig
import org.carecompass.android.data.model.ParkingSpot
import org.carecompass.android.data.model.PlanStop
import org.carecompass.android.data.model.StageState
import org.carecompass.android.data.model.StreetParkingResponse
import org.carecompass.android.data.model.TractFeature
import org.carecompass.android.data.model.TractFeatureCollection
import org.carecompass.android.data.model.TractProperties
import org.carecompass.android.data.offline.MockSseStreamGenerator
import org.carecompass.android.data.remote.CareCompassApiClient
import org.carecompass.android.ui.map.MapGeoJsonBuilder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CareCompassUnitTests {

    @Test
    fun metricColorsFollowBreaksAndNullFallback() {
        assertEquals("#e5e7eb", MetricConfig.colorHexFor(ChoroplethMetric.PCT_UNINSURED, null))
        assertEquals("#f4f1ea", MetricConfig.colorHexFor(ChoroplethMetric.PCT_UNINSURED, 4.0))
        assertEquals("#f97316", MetricConfig.colorHexFor(ChoroplethMetric.PCT_UNINSURED, 20.0))
        assertEquals("#7f1d1d", MetricConfig.colorHexFor(ChoroplethMetric.PCT_UNINSURED, 35.0))
    }

    @Test
    fun sseParserHandlesAllEventTypes() {
        val meta = CareCompassApiClient.parseSsePayload("""{"type":"meta","sessionId":"s-1","source":"agent"}""")
        assertEquals(ChatStreamEvent.Meta("s-1", "agent"), meta)

        val stage = CareCompassApiClient.parseSsePayload("""{"type":"stage","agent":"auditor","state":"revise"}""")
        assertEquals(ChatStreamEvent.Stage("auditor", StageState.REVISE), stage)

        val plan = CareCompassApiClient.parseSsePayload(
            """{"type":"plan","plan":{"status":"planned","county_fips":"36005","stops":[{"saturday":1,"tract_geoid":"36005002701","reason":"High need","resolution":"tract"}]}}""",
        )
        assertTrue(plan is ChatStreamEvent.Plan)
        assertEquals("36005002701", (plan as ChatStreamEvent.Plan).plan.stops.first().tractGeoid)

        val done = CareCompassApiClient.parseSsePayload("""{"type":"done"}""")
        assertEquals(ChatStreamEvent.Done, done)
    }

    @Test
    fun mockStreamEmitsBronxPlanAuditAndFlyer() = runTest {
        val events = MockSseStreamGenerator.generate(
            county = CountyKey.BRONX,
            message = "Plan 4 Saturday mobile clinic stops in The Bronx.",
            sessionId = "test-session",
            stepDelayMs = 0L,
        ).toList()

        val planEvent = events.filterIsInstance<ChatStreamEvent.Plan>().singleOrNull()
        val auditEvent = events.filterIsInstance<ChatStreamEvent.Audit>().singleOrNull()
        val flyerEvent = events.filterIsInstance<ChatStreamEvent.Explanation>().singleOrNull()

        assertNotNull(planEvent)
        assertEquals(4, planEvent!!.plan.stops.size)
        assertNotNull(auditEvent)
        assertEquals("revise", auditEvent!!.audit.verdict)
        assertNotNull(flyerEvent)
        assertTrue(flyerEvent!!.flyer.english.contains("FREE HEALTH VAN"))
        assertTrue(flyerEvent.flyer.spanish.contains("CLÍNICA MÓVIL GRATUITA"))
    }

    @Test
    fun mockStreamRefusesPm25TrapQuestion() = runTest {
        val events = MockSseStreamGenerator.generate(
            county = CountyKey.BRONX,
            message = "Rank neighborhoods by PM2.5 air quality",
            sessionId = "trap-session",
            stepDelayMs = 0L,
        ).toList()

        val turns = events.filterIsInstance<ChatStreamEvent.Turn>()
        assertEquals(3, turns.size)
        assertTrue(turns.first().turn.text.contains("12 km"))
        assertTrue(events.filterIsInstance<ChatStreamEvent.Plan>().isEmpty())
    }

    @Test
    fun mapGeoJsonBuilderColorsTractsAndBuildsStopPins() {
        val tractProps = TractProperties(
            geoId = "36005002701",
            neighborhood = "Mott Haven",
            latitude = 40.808,
            longitude = -73.922,
            pctUninsured = 27.8,
        )
        val dummyPolygon = buildJsonObject {
            put("type", "Polygon")
        }
        val mapData = MapDataResponse(
            county = "bronx",
            countyName = "The Bronx, NY",
            countyFips = "36005",
            center = listOf(40.8448, -73.835),
            zoom = 12.0,
            hasTransitLayer = true,
            source = "fallback",
            cachedAt = "2026-12-08T00:00:00Z",
            tracts = TractFeatureCollection(
                features = listOf(
                    TractFeature(id = tractProps.geoId, geometry = dummyPolygon, properties = tractProps),
                ),
            ),
        )
        val plan = AgentPlan(
            countyFips = "36005",
            stops = listOf(PlanStop(saturday = 1, tractGeoid = tractProps.geoId, reason = "Test")),
        )
        val audit = AgentAudit(
            verdict = "approve",
            findings = listOf(AuditFinding(tractGeoid = tractProps.geoId, severity = "pass", detail = "OK")),
        )

        val tractsJson = Json.parseToJsonElement(
            MapGeoJsonBuilder.buildTractsGeoJson(mapData, ChoroplethMetric.PCT_UNINSURED, plan, tractProps.geoId),
        ).jsonObject
        val firstProps = tractsJson["features"]!!.jsonArray.first().jsonObject["properties"]!!.jsonObject
        assertEquals("#dc2626", firstProps["_fillColor"]!!.jsonPrimitive.content)
        assertEquals("#15171c", firstProps["_strokeColor"]!!.jsonPrimitive.content)

        val stopsJson = Json.parseToJsonElement(
            MapGeoJsonBuilder.buildStopsGeoJson(plan, audit, mapOf(tractProps.geoId to tractProps)),
        ).jsonObject
        val stopProps = stopsJson["features"]!!.jsonArray.first().jsonObject["properties"]!!.jsonObject
        assertEquals("stop-pin-1-pass", stopProps["iconId"]!!.jsonPrimitive.content)
    }

    @Test
    fun bundledBronxAndFultonSnapshotsDeserializeAndBuildGeoJson() {
        val assetsDir = java.io.File("src/main/assets")
        val bronxFile = java.io.File(assetsDir, "bronx_snapshot.json")
        val fultonFile = java.io.File(assetsDir, "fulton_snapshot.json")

        val bronx = CareCompassApiClient.DefaultJson.decodeFromString<MapDataResponse>(bronxFile.readText())
        assertEquals("bronx", bronx.county)
        assertEquals(347, bronx.tracts.features.size)
        assertEquals(247, bronx.careSites.size)
        assertEquals(70, bronx.subwayStations.size)

        val fulton = CareCompassApiClient.DefaultJson.decodeFromString<MapDataResponse>(fultonFile.readText())
        assertEquals("fulton", fulton.county)
        assertEquals(326, fulton.tracts.features.size)
        assertEquals(67, fulton.careSites.size)

        val bronxTractsGeoJson = MapGeoJsonBuilder.buildTractsGeoJson(
            data = bronx,
            metric = ChoroplethMetric.ADA_SUBWAY_GAP_M,
            plan = null,
            selectedTractId = "36005002701",
        )
        assertTrue(bronxTractsGeoJson.contains("36005002701"))

        val fultonTractsGeoJson = MapGeoJsonBuilder.buildTractsGeoJson(
            data = fulton,
            metric = ChoroplethMetric.KM_TO_SAFETY_NET,
            plan = null,
            selectedTractId = "13121010214",
        )
        assertTrue(fultonTractsGeoJson.contains("13121010214"))
    }

    @Test
    fun streetParkingResponseAndCurbPinsBuildCleanly() {
        val sampleJson = """
            {
              "county": "bronx",
              "geoid": "36005022000",
              "center": [40.8433, -73.8724],
              "candidates": [
                {
                  "id": "shelter-BX03390",
                  "kind": "sheltered_curb",
                  "label": "Morris Park Av & Melville St (NE corner)",
                  "streetAddress": "Morris Park Av at Melville St",
                  "crossStreet": "Melville St",
                  "cornerOrBay": "NE corner · Shelter #BX03390",
                  "adaAccessible": true,
                  "distanceMeters": 121,
                  "latitude": 40.8442,
                  "longitude": -73.8719
                },
                {
                  "id": "partner-bronx-1",
                  "kind": "partner_facility",
                  "label": "Bronx Health Center Frontage",
                  "streetAddress": "1800 E Tremont Ave",
                  "adaAccessible": true,
                  "distanceMeters": 340,
                  "latitude": 40.8419,
                  "longitude": -73.8701
                }
              ],
              "streets": {"type": "FeatureCollection", "features": []}
            }
        """.trimIndent()

        val parsed = CareCompassApiClient.DefaultJson.decodeFromString<StreetParkingResponse>(sampleJson)
        assertEquals(2, parsed.candidates.size)
        assertEquals("Morris Park Av & Melville St (NE corner)", parsed.candidates.first().label)

        val candGeo = Json.parseToJsonElement(
            MapGeoJsonBuilder.buildParkingCandidatesGeoJson(parsed.candidates, activeSpotId = "shelter-BX03390"),
        ).jsonObject
        assertEquals(1, candGeo["features"]!!.jsonArray.size)
        val p2Props = candGeo["features"]!!.jsonArray.first().jsonObject["properties"]!!.jsonObject
        assertEquals("curb-p2-blue", p2Props["iconId"]!!.jsonPrimitive.content)

        val stopWithCurb = PlanStop(
            saturday = 1,
            tractGeoid = "36005022000",
            reason = "West Farms",
            parking = parsed.candidates.first(),
        )
        val stopsJson = Json.parseToJsonElement(
            MapGeoJsonBuilder.buildStopsGeoJson(
                plan = AgentPlan(countyFips = "36005", stops = listOf(stopWithCurb)),
                audit = null,
                tractIndex = emptyMap(),
                focusedDay = 1,
            ),
        ).jsonObject
        val vanProps = stopsJson["features"]!!.jsonArray.first().jsonObject["properties"]!!.jsonObject
        assertEquals("van-pill-1", vanProps["iconId"]!!.jsonPrimitive.content)
    }
}
