package org.carecompass.android.data.offline

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import org.carecompass.android.data.model.AgentAudit
import org.carecompass.android.data.model.AgentPlan
import org.carecompass.android.data.model.AuditAttemptSummary
import org.carecompass.android.data.model.AuditCommunication
import org.carecompass.android.data.model.AuditFinding
import org.carecompass.android.data.model.AuditGroupRow
import org.carecompass.android.data.model.BilingualFlyer
import org.carecompass.android.data.model.ChatStreamEvent
import org.carecompass.android.data.model.CountyKey
import org.carecompass.android.data.model.MapDataResponse
import org.carecompass.android.data.model.PlanStop
import org.carecompass.android.data.model.StageState
import org.carecompass.android.data.model.StreamToolCall
import org.carecompass.android.data.model.StreamTurn
import org.carecompass.android.data.remote.CareCompassApiClient

class OfflineSnapshotLoader(
    private val context: Context,
    private val json: Json = CareCompassApiClient.DefaultJson,
) {
    private val cache = mutableMapOf<CountyKey, MapDataResponse>()

    suspend fun loadCountySnapshot(county: CountyKey): MapDataResponse = withContext(Dispatchers.IO) {
        cache[county]?.let { return@withContext it }
        val assetName = when (county) {
            CountyKey.BRONX -> "bronx_snapshot.json"
            CountyKey.FULTON -> "fulton_snapshot.json"
        }
        val raw = context.assets.open(assetName).bufferedReader().use { it.readText() }
        val parsed = json.decodeFromString<MapDataResponse>(raw)
        cache[county] = parsed
        parsed
    }
}

object MockSseStreamGenerator {
    private val bronxPlan = AgentPlan(
        status = "planned",
        countyFips = "36005",
        stops = listOf(
            PlanStop(
                saturday = 1,
                tractGeoid = "36005002701",
                reason = "Mott Haven–Port Morris (3,080 residents): 27.8% uninsured (18–64, modeled), 33.3% mobility difficulty, 31.4% lack reliable transport, and 86.5% no-vehicle households (ACS 2020–2024). Nearest subway (Cypress Av) has no elevator — creating a +1,036 m ADA transit gap to 3 Av–149 St — and the closest safety-net clinic (MHHC at St Ann's) operates only 24 hrs/week.",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 2,
                tractGeoid = "36005005002",
                reason = "Soundview–Bruckner–Bronx River (6,518 residents): 26.6% uninsured (18–64), 30.7% limited English, 24.1% lack transport, and HPSA score 19 (ME - Pelham). Sits 149 m from Elder Av (non-ADA) but 1,244 m (+1,095 m gap) from the nearest elevator station at Hunts Point Av.",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 3,
                tractGeoid = "36005016100",
                reason = "Crotona Park East (5,243 residents): 23.5% uninsured, 29.5% mobility difficulty, 85.8% no-vehicle households, and a +887 m ADA subway gap with only 2 sheltered bus stops out of 11 within 400 m.",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 4,
                tractGeoid = "36005009302",
                reason = "Hunts Point (512 residents): 33.4% uninsured and 45.3% lack reliable transport, 1.78 km from any subway and 0 sheltered bus stops within 400 m. Flagged for low residential household count during verification.",
                resolution = "tract",
            ),
        ),
    )

    private val bronxAudit = AgentAudit(
        verdict = "revise",
        rankingLabel = "Mobility & ADA Transit Gap (Draft 1)",
        summary = "Stops 1–3 clear equity representation checks across Black and Hispanic high-need populations, but Stop 4 (36005009302, Hunts Point) covers only 512 residents with NULL ACS vehicle counts while missing dense high-need Melrose (36005006700, 6,777 residents).",
        catchmentKm = 1.0,
        catchmentResidents = 14754.0,
        highNeedResidents = 309513.0,
        highNeedReached = 78420.0,
        overallCoverage = 0.253,
        guideRule = "A group that is at least 10% of high-need residents should be reached at no less than 0.80 of its share of need.",
        worstGroup = "Black",
        worstRepresentation = 0.95,
        breached = false,
        groups = listOf(
            AuditGroupRow(
                group = "Hispanic or Latino",
                shareOfCounty = 0.564,
                shareOfCatchment = 0.695,
                shareOfHighNeed = 0.706,
                shareOfReached = 0.712,
                highNeedResidents = 218425.0,
                highNeedResidentsReached = 55835.0,
                coverage = 0.256,
                representation = 1.009,
                judged = true,
            ),
            AuditGroupRow(
                group = "Black",
                shareOfCounty = 0.283,
                shareOfCatchment = 0.269,
                shareOfHighNeed = 0.242,
                shareOfReached = 0.230,
                highNeedResidents = 74913.0,
                highNeedResidentsReached = 18037.0,
                coverage = 0.241,
                representation = 0.950,
                judged = true,
            ),
            AuditGroupRow(
                group = "White",
                shareOfCounty = 0.086,
                shareOfCatchment = 0.019,
                shareOfHighNeed = 0.025,
                shareOfReached = 0.021,
                highNeedResidents = 7738.0,
                highNeedResidentsReached = 1647.0,
                coverage = 0.213,
                representation = 0.840,
                judged = false,
            ),
            AuditGroupRow(
                group = "Asian",
                shareOfCounty = 0.038,
                shareOfCatchment = 0.002,
                shareOfHighNeed = 0.015,
                shareOfReached = 0.009,
                highNeedResidents = 4643.0,
                highNeedResidentsReached = 706.0,
                coverage = 0.152,
                representation = 0.600,
                judged = false,
            ),
        ),
        communication = AuditCommunication(
            pctLimitedEnglishNearStops = 23.9,
            pctLimitedEnglishCounty = 14.6,
            pctNoInternetNearStops = 23.8,
            pctNoInternetCounty = 16.1,
        ),
        attempts = listOf(
            AuditAttemptSummary(
                rankingId = "ada_mobility_draft",
                label = "Mobility & ADA Transit Gap (Draft 1)",
                verdict = "reject",
                finding = "Stop 4 (36005009302, Hunts Point) has only 512 residents and missing household vehicle data; recommend swapping to Melrose (36005006700).",
                worstGroup = "Black",
                worstRepresentation = 0.95,
            ),
        ),
        findings = listOf(
            AuditFinding(
                tractGeoid = "36005002701",
                severity = "pass",
                detail = "Reaches high-need Mott Haven corridor (69.5% Hispanic / 26.9% Black across draft plan vs. 56.4% / 28.3% Bronx baseline). Limited English (18.1%) and no-internet (27.9%) require printed bilingual bus-stop outreach.",
            ),
            AuditFinding(
                tractGeoid = "36005005002",
                severity = "pass",
                detail = "High population reach (6,518 residents) with 30.7% limited English (+16.1 pp above Bronx baseline). Strong equity alignment; Spanish CHW staffing is essential.",
            ),
            AuditFinding(
                tractGeoid = "36005016100",
                severity = "pass",
                detail = "Serves high mobility-burden and zero-vehicle community (85.8% no car) without proxy bias. Straight-line distances explicitly qualified as federal-only upper bounds.",
            ),
            AuditFinding(
                tractGeoid = "36005009302",
                severity = "fail",
                detail = "REVISE STOP 4: Although raw rates are extreme (33.4% uninsured, 45.3% lack transport), this industrial/institutional tract has only 512 residents and NULL ACS household vehicle counts. Meanwhile, Melrose (36005006700 — 6,777 residents, 27.5% uninsured, 30.5% mobility difficulty, 25.4% limited English) was missed. Recommend swapping Saturday 4 to 36005006700.",
            ),
        ),
    )

    private val bronxFlyer = BilingualFlyer(
        english = """
FREE HEALTH VAN COMING TO YOUR NEIGHBORHOOD

No insurance needed. No appointment needed. Everyone is welcome.

What we check for free:
• Blood pressure and heart health
• Blood sugar (diabetes) screening
• Asthma and breathing checkups
• Help connecting to a local sliding-scale clinic

Saturday Schedule (9:00 AM – 2:00 PM):
• Saturday 1 — Mott Haven / Port Morris (near Cypress Av & E 137th St — easy street-level walk, no subway stairs)
• Saturday 2 — Soundview / Bruckner (near Elder Av & Westchester Av)
• Saturday 3 — Crotona Park East (near Boston Rd & E 174th St)
• Saturday 4 — Melrose (recommended stop — near 3 Av & E 156th St)

Bring your questions. Our nurse practitioner speaks English and Spanish.
        """.trimIndent(),
        spanish = """
CLÍNICA MÓVIL GRATUITA EN SU VECINDARIO

No necesita seguro médico. No necesita cita. Todos son bienvenidos.

Chequeos gratuitos disponibles:
• Presión arterial y salud del corazón
• Prueba de azúcar en la sangre (diabetes)
• Chequeo de asma y respiración
• Ayuda para conectarse con una clínica comunitaria económica

Horario de los Sábados (9:00 AM – 2:00 PM):
• Sábado 1 — Mott Haven / Port Morris (cerca de Cypress Av y E 137th St — acceso a nivel de calle, sin escaleras del metro)
• Sábado 2 — Soundview / Bruckner (cerca de Elder Av y Westchester Av)
• Sábado 3 — Crotona Park East (cerca de Boston Rd y E 174th St)
• Sábado 4 — Melrose (parada recomendada — cerca de 3 Av y E 156th St)

Traiga sus preguntas. Nuestro equipo médico habla español e inglés.
        """.trimIndent(),
    )

    private val fultonPlan = AgentPlan(
        status = "planned",
        countyFips = "13121",
        stops = listOf(
            PlanStop(
                saturday = 1,
                tractGeoid = "13121010214",
                reason = "South Fulton (1,938 residents): 14.0% working-age uninsured, 43% of households have no vehicle, and 8.1 km straight-line from the nearest federal safety-net clinic (upper bound; local clinics excluded).",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 2,
                tractGeoid = "13121006700",
                reason = "Pittsburgh / Southwest Atlanta: elevated uninsured share, low routine checkup rate, and high zero-vehicle household share.",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 3,
                tractGeoid = "13121008400",
                reason = "Bankhead corridor: high chronic hypertension and diabetes modeled prevalence (CDC PLACES) combined with limited vehicle access.",
                resolution = "tract",
            ),
            PlanStop(
                saturday = 4,
                tractGeoid = "13121010514",
                reason = "Outer South Fulton: wide safety-net care gap (>15 km farther from a safety-net clinic than from any hospital/care site). Note: Fulton has 0 live federal HPSA shortage areas (all 99 proposed for withdrawal).",
                resolution = "tract",
            ),
        ),
    )

    private val fultonAudit = AgentAudit(
        verdict = "approve",
        rankingLabel = "Safety-Net Distance & Zero-Vehicle Access",
        summary = "All four stops pass demographic parity checks; Stop 4 receives a transit-access parking advisory due to lower residential density.",
        catchmentKm = 3.0,
        catchmentResidents = 28410.0,
        highNeedResidents = 184220.0,
        highNeedReached = 41850.0,
        overallCoverage = 0.227,
        guideRule = "A group that is at least 10% of high-need residents should be reached at no less than 0.80 of its share of need.",
        worstGroup = "Hispanic or Latino",
        worstRepresentation = 0.89,
        breached = false,
        groups = listOf(
            AuditGroupRow(
                group = "Black",
                shareOfCounty = 0.443,
                shareOfCatchment = 0.781,
                shareOfHighNeed = 0.724,
                shareOfReached = 0.768,
                highNeedResidents = 133375.0,
                highNeedResidentsReached = 32140.0,
                coverage = 0.241,
                representation = 1.061,
                judged = true,
            ),
            AuditGroupRow(
                group = "Hispanic or Latino",
                shareOfCounty = 0.081,
                shareOfCatchment = 0.104,
                shareOfHighNeed = 0.128,
                shareOfReached = 0.114,
                highNeedResidents = 23580.0,
                highNeedResidentsReached = 4771.0,
                coverage = 0.202,
                representation = 0.891,
                judged = true,
            ),
            AuditGroupRow(
                group = "White",
                shareOfCounty = 0.377,
                shareOfCatchment = 0.088,
                shareOfHighNeed = 0.112,
                shareOfReached = 0.095,
                highNeedResidents = 20632.0,
                highNeedResidentsReached = 3975.0,
                coverage = 0.193,
                representation = 0.848,
                judged = true,
            ),
        ),
        communication = AuditCommunication(
            pctLimitedEnglishNearStops = 6.2,
            pctLimitedEnglishCounty = 4.9,
            pctNoInternetNearStops = 19.4,
            pctNoInternetCounty = 10.2,
        ),
        findings = listOf(
            AuditFinding(
                tractGeoid = "13121010214",
                severity = "pass",
                detail = "Strong structural alignment: high no-vehicle share (43%) combined with 8.1 km safety-net distance.",
            ),
            AuditFinding(
                tractGeoid = "13121006700",
                severity = "pass",
                detail = "Reaches underserved Southwest Atlanta corridor without demographic skew.",
            ),
            AuditFinding(
                tractGeoid = "13121008400",
                severity = "pass",
                detail = "Appropriate chronic-burden placing; PLACES modeled prevalence clearly labeled.",
            ),
            AuditFinding(
                tractGeoid = "13121010514",
                severity = "warn",
                detail = "Lower residential density than inner-ring tracts; verify parking site near a bus corridor so residents without cars can reach the van.",
            ),
        ),
    )

    private val fultonFlyer = BilingualFlyer(
        english = """
FREE MOBILE HEALTH CLINIC — FULTON COUNTY

No insurance required. Walk-ins welcome every Saturday, 9:00 AM – 2:00 PM.

Free preventive services:
• Blood pressure and diabetes checks
• Breathing and asthma checkups
• Help finding an affordable neighborhood clinic

Stops this month:
• Saturday 1 — South Fulton (Tract 13121010214)
• Saturday 2 — Pittsburgh / McDaniel St area
• Saturday 3 — Bankhead corridor
• Saturday 4 — Outer South Fulton (check county site for exact parking lot)
        """.trimIndent(),
        spanish = """
CLÍNICA MÓVIL GRATUITA — CONDADO DE FULTON

No se requiere seguro médico. Bienvenidos sin cita todos los sábados, 9:00 AM – 2:00 PM.

Servicios preventivos gratuitos:
• Chequeos de presión arterial y diabetes
• Chequeos de asma y respiración
• Ayuda para encontrar una clínica comunitaria asequible

Paradas de este mes:
• Sábado 1 — South Fulton (Tracto 13121010214)
• Sábado 2 — Área de Pittsburgh / McDaniel St
• Sábado 3 — Corredor Bankhead
• Sábado 4 — Sur de Fulton (consulte el sitio del condado para el estacionamiento exacto)
        """.trimIndent(),
    )

    fun generate(
        county: CountyKey,
        message: String,
        sessionId: String,
        stepDelayMs: Long = 450L,
    ): Flow<ChatStreamEvent> = flow {
        val lower = message.lowercase()
        val isTrapQuestion = listOf("pm2.5", "air quality", "respiratory", "covid").any { it in lower }
        val tractMatch = Regex("\\b(\\d{11})\\b").find(message)

        emit(ChatStreamEvent.Meta(sessionId = sessionId, source = "mock"))
        emit(ChatStreamEvent.Stage(agent = "planner", state = StageState.RUNNING))
        delay(stepDelayMs)

        if (isTrapQuestion) {
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-plan-${System.currentTimeMillis()}",
                        author = "planner",
                        toolCalls = listOf(
                            StreamToolCall(
                                name = "get_regional_context_and_caveats",
                                args = mapOf("county" to JsonPrimitive(county.apiValue)),
                            ),
                        ),
                        text = if (county == CountyKey.BRONX) {
                            "Scale check before ranking: In The Bronx, EPA PM2.5 (`exposure_tracts`) comes from a 12 km modeling grid projected onto tract centroids — the 90th-to-10th percentile ratio is just 1.011× (8.07 to 8.16 µg/m³), so air quality CANNOT separate Bronx neighborhoods. Meanwhile, `disease_weekly` has 201 rows and 0 usable weeks (`Data Unavailable` across the 5-county NYC Health Service Area). I refuse to rank neighborhoods on either layer and instead rank on tract-level insurance, mobility, and ADA transit barriers."
                        } else {
                            "Scale check before ranking: In Fulton County, EPA PM2.5 varies by only 1.05× across tracts (12 km grid), and `disease_weekly` is a 4-county Health Service Area metric (Fulton, Clayton, DeKalb, Gwinnett) that cannot describe individual neighborhoods."
                        },
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "planner", state = StageState.DONE))
            emit(ChatStreamEvent.Stage(agent = "auditor", state = StageState.RUNNING))
            delay(stepDelayMs)
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-audit-${System.currentTimeMillis()}",
                        author = "auditor",
                        text = "Resolution audit PASSED: The planner correctly rejected both the 12 km PM2.5 grid and the multi-county Health Service Area respiratory table for neighborhood placing.",
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "auditor", state = StageState.DONE))
            emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.RUNNING))
            delay(stepDelayMs)
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-explain-${System.currentTimeMillis()}",
                        author = "explainer",
                        text = "Plain-language note: Public air-quality and flu/COVID trackers only measure big regions, not individual blocks. That's why we decide where the free health van parks based on where neighbors have the hardest time reaching an affordable clinic.",
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.DONE))
            emit(ChatStreamEvent.Done)
            return@flow
        }

        if (tractMatch != null && (lower.contains("why") || lower.contains("not picked") || lower.contains("wasn't"))) {
            val tractId = tractMatch.groupValues[1]
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-plan-${System.currentTimeMillis()}",
                        author = "planner",
                        toolCalls = listOf(
                            StreamToolCall(
                                name = "tract_profile",
                                args = mapOf("geo_id" to JsonPrimitive(tractId)),
                            ),
                        ),
                        text = "Looked up tract $tractId (non-demographic inputs only). With one van and four Saturdays, we prioritize tracts combining the highest uninsured rates, lack of reliable transportation, mobility barriers, and (in The Bronx) steep ADA subway gaps where nearby clinics run limited weekly hours.",
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "planner", state = StageState.DONE))
            emit(ChatStreamEvent.Stage(agent = "auditor", state = StageState.RUNNING))
            delay(stepDelayMs)
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-audit-${System.currentTimeMillis()}",
                        author = "auditor",
                        toolCalls = listOf(StreamToolCall(name = "county_demographic_baseline")),
                        text = "Equity check for tract $tractId: Verified against the county demographic baseline. If this tract shows high limited-English or high uninsured rates in a densely populated corridor, consider rotating it into next month's four-Saturday slot.",
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "auditor", state = StageState.DONE))
            emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.RUNNING))
            delay(stepDelayMs)
            emit(
                ChatStreamEvent.Turn(
                    StreamTurn(
                        id = "mock-explain-${System.currentTimeMillis()}",
                        author = "explainer",
                        text = "Community response for neighbors near tract $tractId:\n\nEnglish: We only have one mobile health van for four Saturdays this month, so we started in neighborhoods where the most neighbors lack insurance and face stairs-only subway stations. We are rotating stops next month—and anyone can walk up to any Saturday van stop for free checkups.\n\nEspañol: Solo tenemos una clínica móvil para cuatro sábados este mes, por lo que comenzamos en vecindarios donde más vecinos no tienen seguro y enfrentan estaciones sin ascensor. Rotaremos las paradas el próximo mes, y todos pueden acudir gratuitamente a cualquiera de las paradas de los sábados.",
                    ),
                ),
            )
            emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.DONE))
            emit(ChatStreamEvent.Done)
            return@flow
        }

        val plan = if (county == CountyKey.FULTON) fultonPlan else bronxPlan
        val audit = if (county == CountyKey.FULTON) fultonAudit else bronxAudit
        val flyer = if (county == CountyKey.FULTON) fultonFlyer else bronxFlyer

        emit(
            ChatStreamEvent.Turn(
                StreamTurn(
                    id = "mock-plan-${System.currentTimeMillis()}",
                    author = "planner",
                    toolCalls = listOf(
                        StreamToolCall(name = "county_snapshot"),
                        StreamToolCall(
                            name = "get_tract_burden_and_transit",
                            args = mapOf(
                                "min_pop" to JsonPrimitive(500),
                                "limit_rows" to JsonPrimitive(20),
                            ),
                        ),
                    ),
                    text = "Drafted 4 Saturday stops for ${county.displayName} (${county.fips}) using non-demographic tract need, care access, and ${if (county == CountyKey.FULTON) "safety-net distance gaps" else "ADA subway accessibility gaps"}. Passing draft plan to the isolated Equity Auditor.",
                ),
            ),
        )
        emit(ChatStreamEvent.Plan(plan))
        emit(ChatStreamEvent.Stage(agent = "planner", state = StageState.DONE))

        emit(ChatStreamEvent.Stage(agent = "auditor", state = StageState.RUNNING))
        delay(stepDelayMs + 150L)

        emit(
            ChatStreamEvent.Turn(
                StreamTurn(
                    id = "mock-audit-${System.currentTimeMillis()}",
                    author = "auditor",
                    toolCalls = listOf(
                        StreamToolCall(
                            name = "audit_plan_demographics",
                            args = mapOf("selected_geo_ids_csv" to JsonPrimitive(plan.stops.joinToString(",") { it.tractGeoid })),
                        ),
                        StreamToolCall(name = "audit_unselected_high_need_tracts"),
                    ),
                    text = if (audit.verdict == "revise") {
                        "Audit verdict: REVISE. Stops 1–3 pass equity checks (98.1% minority, 69.5% Hispanic, 23.9% limited English vs. 14.6% Bronx baseline), but Stop 4 (36005009302, Hunts Point) covers only 512 residents with NULL household vehicle counts while missing Melrose (36005006700, 6,777 residents, 27.5% uninsured). Flagged Stop 4 in red on the map."
                    } else {
                        "Audit verdict: APPROVE (1 warning). Stops 1–3 pass cleanly; Stop 4 flagged with a minor transit-corridor parking warning."
                    },
                ),
            ),
        )
        emit(ChatStreamEvent.Audit(audit))
        emit(
            ChatStreamEvent.Stage(
                agent = "auditor",
                state = if (audit.verdict == "revise") StageState.REVISE else StageState.DONE,
            ),
        )

        emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.RUNNING))
        delay(stepDelayMs + 100L)

        emit(
            ChatStreamEvent.Turn(
                StreamTurn(
                    id = "mock-explain-${System.currentTimeMillis()}",
                    author = "explainer",
                    toolCalls = listOf(
                        StreamToolCall(
                            name = "get_outreach_tract_brief",
                            args = mapOf("selected_geo_ids_csv" to JsonPrimitive(plan.stops.joinToString(",") { it.tractGeoid })),
                        ),
                    ),
                    text = "Drafted plain-language English and Spanish bus-stop flyers tailored to the high limited-English and no-internet shares identified by the Equity Audit. Open the Flyers tab to preview, toggle EN/ES, copy, or share.",
                ),
            ),
        )
        emit(ChatStreamEvent.Explanation(flyer))
        emit(ChatStreamEvent.Stage(agent = "explainer", state = StageState.DONE))
        emit(ChatStreamEvent.Done)
    }
}
