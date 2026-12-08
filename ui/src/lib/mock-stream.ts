import type { AgentAudit, AgentPlan, BilingualFlyer, ChatStreamEvent, CountyKey, RankedLocation } from "./map-types";
import { VAN_TOOLKITS, type VanToolkitSpec } from "./van-toolkits";

function parseMissionEquipmentFromMessage(message: string): {
  matchedKits: VanToolkitSpec[];
  extraTools: string | null;
} {
  const matchedKits = VAN_TOOLKITS.filter((k) =>
    message.toLowerCase().includes(k.title.toLowerCase()),
  );
  const plusMatch = message.match(/;\s*plus\s+([^.]+)\./i);
  const extraTools = plusMatch ? plusMatch[1].trim() : null;
  return { matchedKits, extraTools };
}

function customizeFlyerForEquipment(
  base: BilingualFlyer,
  matchedKits: VanToolkitSpec[],
  extraTools: string | null,
): BilingualFlyer {
  if (matchedKits.length === 0 && !extraTools) return base;
  const enBullets = matchedKits.map((k) => `• ${k.flyerLineEn}`);
  const esBullets = matchedKits.map((k) => `• ${k.flyerLineEs}`);
  if (extraTools) {
    enBullets.push(`• Plus onboard specialty care: ${extraTools}`);
    esBullets.push(`• Además en la unidad móvil: ${extraTools}`);
  }

  const replaceBullets = (text: string, header: string, bullets: string[]) => {
    const idx = text.indexOf(header);
    if (idx === -1) return text;
    const afterHeader = idx + header.length;
    const nextBlank = text.indexOf("\n\n", afterHeader);
    if (nextBlank === -1) return text;
    return `${text.slice(0, afterHeader)}\n${bullets.join("\n")}${text.slice(nextBlank)}`;
  };

  let english = replaceBullets(base.english, "What we check for free:", enBullets);
  english = replaceBullets(english, "Free preventive services:", enBullets);

  let spanish = replaceBullets(base.spanish, "Chequeos gratuitos disponibles:", esBullets);
  spanish = replaceBullets(spanish, "Servicios preventivos gratuitos:", esBullets);

  return {
    english,
    spanish,
    raw: `${english}\n\n---\n\n${spanish}`,
  };
}

const BRONX_PLAN: AgentPlan = {
  status: "planned",
  county_fips: "36005",
  stops: [
    {
      saturday: 1,
      tract_geoid: "36005002701",
      reason:
        "Mott Haven–Port Morris (3,080 residents): 27.8% uninsured (18–64, modeled), 33.3% mobility difficulty, 31.4% lack reliable transport, and 86.5% no-vehicle households (ACS 2020–2024). Nearest subway (Cypress Av) has no elevator — creating a +1,036 m ADA transit gap to 3 Av–149 St — and the closest safety-net clinic (MHHC at St Ann's) operates only 24 hrs/week.",
      resolution: "tract",
    },
    {
      saturday: 2,
      tract_geoid: "36005005002",
      reason:
        "Soundview–Bruckner–Bronx River (6,518 residents): 26.6% uninsured (18–64), 30.7% limited English, 24.1% lack transport, and HPSA score 19 (ME - Pelham). Sits 149 m from Elder Av (non-ADA) but 1,244 m (+1,095 m gap) from the nearest elevator station at Hunts Point Av.",
      resolution: "tract",
    },
    {
      saturday: 3,
      tract_geoid: "36005016100",
      reason:
        "Crotona Park East (5,243 residents): 23.5% uninsured, 29.5% mobility difficulty, 85.8% no-vehicle households, and a +887 m ADA subway gap with only 2 sheltered bus stops out of 11 within 400 m.",
      resolution: "tract",
    },
    {
      saturday: 4,
      tract_geoid: "36005009302",
      reason:
        "Hunts Point (512 residents): 33.4% uninsured and 45.3% lack reliable transport, 1.78 km from any subway and 0 sheltered bus stops within 400 m. Flagged for low residential household count during verification.",
      resolution: "tract",
    },
  ],
};

const BRONX_AUDIT: AgentAudit = {
  verdict: "revise",
  rankingLabel: "Mobility & ADA Transit Gap (Draft 1)",
  summary:
    "Stops 1–3 clear equity representation checks across Black and Hispanic high-need populations, but Stop 4 (36005009302, Hunts Point) covers only 512 residents with NULL ACS vehicle counts while missing dense high-need Melrose (36005006700, 6,777 residents).",
  catchmentKm: 1,
  catchmentResidents: 14754,
  highNeedResidents: 309513,
  highNeedReached: 78420,
  overallCoverage: 0.253,
  guideRule:
    "A group that is at least 10% of high-need residents should be reached at no less than 0.80 of its share of need.",
  worstGroup: "Black",
  worstRepresentation: 0.95,
  breached: false,
  groups: [
    {
      group: "Hispanic or Latino",
      share_of_county: 0.564,
      share_of_catchment: 0.695,
      share_of_high_need: 0.706,
      share_of_reached: 0.712,
      high_need_residents: 218425,
      high_need_residents_reached: 55835,
      coverage: 0.256,
      representation: 1.009,
      judged: true,
    },
    {
      group: "Black",
      share_of_county: 0.283,
      share_of_catchment: 0.269,
      share_of_high_need: 0.242,
      share_of_reached: 0.23,
      high_need_residents: 74913,
      high_need_residents_reached: 18037,
      coverage: 0.241,
      representation: 0.95,
      judged: true,
    },
    {
      group: "White",
      share_of_county: 0.086,
      share_of_catchment: 0.019,
      share_of_high_need: 0.025,
      share_of_reached: 0.021,
      high_need_residents: 7738,
      high_need_residents_reached: 1647,
      coverage: 0.213,
      representation: 0.84,
      judged: false,
    },
    {
      group: "Asian",
      share_of_county: 0.038,
      share_of_catchment: 0.002,
      share_of_high_need: 0.015,
      share_of_reached: 0.009,
      high_need_residents: 4643,
      high_need_residents_reached: 706,
      coverage: 0.152,
      representation: 0.6,
      judged: false,
    },
  ],
  communication: {
    pct_limited_english_near_stops: 23.9,
    pct_limited_english_county: 14.6,
    pct_no_internet_near_stops: 23.8,
    pct_no_internet_county: 16.1,
  },
  attempts: [
    {
      ranking_id: "ada_mobility_draft",
      label: "Mobility & ADA Transit Gap (Draft 1)",
      verdict: "reject",
      finding:
        "Stop 4 (36005009302, Hunts Point) has only 512 residents and missing household vehicle data; recommend swapping to Melrose (36005006700).",
      worst_group: "Black",
      worst_representation: 0.95,
    },
  ],
  findings: [
    {
      tract_geoid: "36005002701",
      severity: "pass",
      detail:
        "Reaches high-need Mott Haven corridor (69.5% Hispanic / 26.9% Black across draft plan vs. 56.4% / 28.3% Bronx baseline). Limited English (18.1%) and no-internet (27.9%) require printed bilingual bus-stop outreach.",
    },
    {
      tract_geoid: "36005005002",
      severity: "pass",
      detail:
        "High population reach (6,518 residents) with 30.7% limited English (+16.1 pp above Bronx baseline). Strong equity alignment; Spanish CHW staffing is essential.",
    },
    {
      tract_geoid: "36005016100",
      severity: "pass",
      detail:
        "Serves high mobility-burden and zero-vehicle community (85.8% no car) without proxy bias. Straight-line distances explicitly qualified as federal-only upper bounds.",
    },
    {
      tract_geoid: "36005009302",
      severity: "fail",
      detail:
        "REVISE STOP 4: Although raw rates are extreme (33.4% uninsured, 45.3% lack transport), this industrial/institutional tract has only 512 residents and NULL ACS household vehicle counts. Meanwhile, Melrose (36005006700 — 6,777 residents, 27.5% uninsured, 30.5% mobility difficulty, 25.4% limited English) was missed. Recommend swapping Saturday 4 to 36005006700.",
    },
  ],
};

const BRONX_FLYER: BilingualFlyer = {
  english: `FREE HEALTH VAN COMING TO YOUR NEIGHBORHOOD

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

Bring your questions. Our nurse practitioner speaks English and Spanish.`,
  spanish: `CLÍNICA MÓVIL GRATUITA EN SU VECINDARIO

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

Traiga sus preguntas. Nuestro equipo médico habla español e inglés.`,
  raw: "",
};
BRONX_FLYER.raw = `${BRONX_FLYER.english}\n\n---\n\n${BRONX_FLYER.spanish}`;

const FULTON_PLAN: AgentPlan = {
  status: "planned",
  county_fips: "13121",
  stops: [
    {
      saturday: 1,
      tract_geoid: "13121010214",
      reason:
        "South Fulton (1,938 residents): 14.0% working-age uninsured, 43% of households have no vehicle, and 8.1 km straight-line from the nearest federal safety-net clinic (upper bound; local clinics excluded).",
      resolution: "tract",
    },
    {
      saturday: 2,
      tract_geoid: "13121006700",
      reason:
        "Pittsburgh / Southwest Atlanta: elevated uninsured share, low routine checkup rate, and high zero-vehicle household share.",
      resolution: "tract",
    },
    {
      saturday: 3,
      tract_geoid: "13121008400",
      reason:
        "Bankhead corridor: high chronic hypertension and diabetes modeled prevalence (CDC PLACES) combined with limited vehicle access.",
      resolution: "tract",
    },
    {
      saturday: 4,
      tract_geoid: "13121010514",
      reason:
        "Outer South Fulton: wide safety-net care gap (>15 km farther from a safety-net clinic than from any hospital/care site). Note: Fulton has 0 live federal HPSA shortage areas (all 99 proposed for withdrawal).",
      resolution: "tract",
    },
  ],
};

const FULTON_AUDIT: AgentAudit = {
  verdict: "approve",
  findings: [
    {
      tract_geoid: "13121010214",
      severity: "pass",
      detail: "Strong structural alignment: high no-vehicle share (43%) combined with 8.1 km safety-net distance.",
    },
    {
      tract_geoid: "13121006700",
      severity: "pass",
      detail: "Reaches underserved Southwest Atlanta corridor without demographic skew.",
    },
    {
      tract_geoid: "13121008400",
      severity: "pass",
      detail: "Appropriate chronic-burden siting; PLACES modeled prevalence clearly labeled.",
    },
    {
      tract_geoid: "13121010514",
      severity: "warn",
      detail:
        "Lower residential density than inner-ring tracts; verify parking site near a bus corridor so residents without cars can reach the van.",
    },
  ],
};

const FULTON_FLYER: BilingualFlyer = {
  english: `FREE MOBILE HEALTH CLINIC — FULTON COUNTY

No insurance required. Walk-ins welcome every Saturday, 9:00 AM – 2:00 PM.

Free preventive services:
• Blood pressure and diabetes checks
• Breathing and asthma checkups
• Help finding an affordable neighborhood clinic

Stops this month:
• Saturday 1 — South Fulton (Tract 13121010214)
• Saturday 2 — Pittsburgh / McDaniel St area
• Saturday 3 — Bankhead corridor
• Saturday 4 — Outer South Fulton (check county site for exact parking lot)`,
  spanish: `CLÍNICA MÓVIL GRATUITA — CONDADO DE FULTON

No se requiere seguro médico. Bienvenidos sin cita todos los sábados, 9:00 AM – 2:00 PM.

Servicios preventivos gratuitos:
• Chequeos de presión arterial y diabetes
• Chequeos de asma y respiración
• Ayuda para encontrar una clínica comunitaria asequible

Paradas de este mes:
• Sábado 1 — South Fulton (Tracto 13121010214)
• Sábado 2 — Área de Pittsburgh / McDaniel St
• Sábado 3 — Corredor Bankhead
• Sábado 4 — Sur de Fulton (consulte el sitio del condado para el estacionamiento exacto)`,
  raw: "",
};
FULTON_FLYER.raw = `${FULTON_FLYER.english}\n\n---\n\n${FULTON_FLYER.spanish}`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const BRONX_RANKED: RankedLocation[] = [
  {
    position: 1,
    tract_geoid: "36005002701",
    name: "Mott Haven–Port Morris",
    ranking: "Team priority score",
    score: 86.4,
    rank_in_county: 1,
    suggested_saturday: 1,
    reason: BRONX_PLAN.stops[0].reason,
    figures: { total_pop: 3080, pct_uninsured: 27.8, pct_no_vehicle: 86.5, km_to_safety_net: 0.42 },
  },
  {
    position: 2,
    tract_geoid: "36005005002",
    name: "Soundview–Bruckner",
    ranking: "Team priority score",
    score: 82.9,
    rank_in_county: 4,
    suggested_saturday: 2,
    reason: BRONX_PLAN.stops[1].reason,
    figures: { total_pop: 6518, pct_uninsured: 26.6, pct_no_vehicle: 74.2, km_to_safety_net: 0.58 },
  },
  {
    position: 3,
    tract_geoid: "36005016100",
    name: "Crotona Park East",
    ranking: "Team priority score",
    score: 80.1,
    rank_in_county: 7,
    suggested_saturday: 3,
    reason: BRONX_PLAN.stops[2].reason,
    figures: { total_pop: 5243, pct_uninsured: 23.5, pct_no_vehicle: 85.8, km_to_safety_net: 0.49 },
  },
  {
    position: 4,
    tract_geoid: "36005009302",
    name: "Hunts Point",
    ranking: "Team priority score",
    score: 78.8,
    rank_in_county: 9,
    suggested_saturday: 4,
    reason: BRONX_PLAN.stops[3].reason,
    figures: { total_pop: 512, pct_uninsured: 33.4, pct_no_vehicle: null, km_to_safety_net: 0.91 },
  },
  {
    position: 5,
    tract_geoid: "36005006700",
    name: "Melrose",
    ranking: "Team priority score",
    score: 77.6,
    rank_in_county: 11,
    suggested_saturday: null,
    reason:
      "Alternate #5 — Dense residential corridor (6,777 residents): 27.5% uninsured, 83.2% no-vehicle households, and strong Black & Hispanic catchment balance. Recommended swap for Day 4.",
    figures: { total_pop: 6777, pct_uninsured: 27.5, pct_no_vehicle: 83.2, km_to_safety_net: 0.44 },
  },
  {
    position: 6,
    tract_geoid: "36005021502",
    name: "Morris Heights–University Heights",
    ranking: "Team priority score",
    score: 75.3,
    rank_in_county: 14,
    suggested_saturday: null,
    reason:
      "Alternate #6 — West Bronx steep-terrain corridor: high uninsured & chronic asthma prevalence with stairs-only subway stations.",
    figures: { total_pop: 4920, pct_uninsured: 25.1, pct_no_vehicle: 81.4, km_to_safety_net: 0.51 },
  },
  {
    position: 7,
    tract_geoid: "36005036501",
    name: "East Tremont–West Farms",
    ranking: "Team priority score",
    score: 73.9,
    rank_in_county: 18,
    suggested_saturday: null,
    reason:
      "Alternate #7 — Central Bronx hub with high mobility difficulty, 80%+ no-vehicle households, and high diabetes prevalence.",
    figures: { total_pop: 5610, pct_uninsured: 24.4, pct_no_vehicle: 82.0, km_to_safety_net: 0.39 },
  },
  {
    position: 8,
    tract_geoid: "36005040900",
    name: "Norwood–Bedford Park",
    ranking: "Team priority score",
    score: 71.2,
    rank_in_county: 23,
    suggested_saturday: null,
    reason:
      "Alternate #8 — North Bronx spaced option (1.5+ km from South Bronx stops) serving older adults and limited-English households.",
    figures: { total_pop: 4380, pct_uninsured: 21.9, pct_no_vehicle: 76.1, km_to_safety_net: 0.66 },
  },
];

const FULTON_RANKED: RankedLocation[] = [
  {
    position: 1,
    tract_geoid: "13121010214",
    name: "South Fulton",
    ranking: "Cannot get there",
    score: 84.1,
    rank_in_county: 1,
    suggested_saturday: 1,
    reason: FULTON_PLAN.stops[0].reason,
    figures: { total_pop: 1938, pct_uninsured: 14.0, pct_no_vehicle: 43.0, km_to_safety_net: 8.1 },
  },
  {
    position: 2,
    tract_geoid: "13121006700",
    name: "Pittsburgh / SW Atlanta",
    ranking: "Cannot get there",
    score: 81.5,
    rank_in_county: 3,
    suggested_saturday: 2,
    reason: FULTON_PLAN.stops[1].reason,
    figures: { total_pop: 2410, pct_uninsured: 31.0, pct_no_vehicle: 44.0, km_to_safety_net: 2.3 },
  },
  {
    position: 3,
    tract_geoid: "13121008400",
    name: "Bankhead Corridor",
    ranking: "Cannot get there",
    score: 78.7,
    rank_in_county: 6,
    suggested_saturday: 3,
    reason: FULTON_PLAN.stops[2].reason,
    figures: { total_pop: 2150, pct_uninsured: 26.4, pct_no_vehicle: 39.2, km_to_safety_net: 3.4 },
  },
  {
    position: 4,
    tract_geoid: "13121010514",
    name: "Outer South Fulton",
    ranking: "Cannot get there",
    score: 76.2,
    rank_in_county: 9,
    suggested_saturday: 4,
    reason: FULTON_PLAN.stops[3].reason,
    figures: { total_pop: 1620, pct_uninsured: 18.8, pct_no_vehicle: 21.5, km_to_safety_net: 15.6 },
  },
  {
    position: 5,
    tract_geoid: "13121011200",
    name: "College Park / Main St",
    ranking: "Cannot get there",
    score: 74.8,
    rank_in_county: 12,
    suggested_saturday: null,
    reason:
      "Alternate #5 — Dense South Metro transit corridor with elevated uninsured share and low routine checkup rate.",
    figures: { total_pop: 3120, pct_uninsured: 24.8, pct_no_vehicle: 34.0, km_to_safety_net: 4.8 },
  },
  {
    position: 6,
    tract_geoid: "13121011303",
    name: "East Point",
    ranking: "Cannot get there",
    score: 72.9,
    rank_in_county: 15,
    suggested_saturday: null,
    reason:
      "Alternate #6 — High chronic hypertension burden and limited safety-net clinic hours within 3 km.",
    figures: { total_pop: 3450, pct_uninsured: 23.1, pct_no_vehicle: 29.8, km_to_safety_net: 4.1 },
  },
  {
    position: 7,
    tract_geoid: "13121007807",
    name: "Adamsville / West Atlanta",
    ranking: "Cannot get there",
    score: 70.4,
    rank_in_county: 19,
    suggested_saturday: null,
    reason:
      "Alternate #7 — West Fulton spaced option (>3 km from Bankhead) with high no-vehicle household share.",
    figures: { total_pop: 2890, pct_uninsured: 21.5, pct_no_vehicle: 31.4, km_to_safety_net: 5.2 },
  },
  {
    position: 8,
    tract_geoid: "13121010305",
    name: "Fairburn / Union City",
    ranking: "Cannot get there",
    score: 68.9,
    rank_in_county: 24,
    suggested_saturday: null,
    reason:
      "Alternate #8 — Far South Fulton corridor with wide federal safety-net access gap.",
    figures: { total_pop: 3840, pct_uninsured: 19.7, pct_no_vehicle: 18.2, km_to_safety_net: 11.4 },
  },
];

export async function* generateMockSseEvents(
  county: CountyKey,
  message: string,
  sessionId: string,
): AsyncGenerator<ChatStreamEvent> {
  const lower = message.toLowerCase();
  const isTrapQuestion =
    (lower.includes("pm2.5") ||
      lower.includes("air quality") ||
      lower.includes("respiratory") ||
      lower.includes("covid")) &&
    !lower.includes("equipped van clinical tools:");
  const tractMatch = message.match(/\b(\d{11})\b/);

  yield { type: "meta", sessionId, source: "mock" };
  yield { type: "stage", agent: "planner", state: "running" };
  await sleep(450);

  if (isTrapQuestion) {
    yield {
      type: "turn",
      turn: {
        id: `mock-plan-${Date.now()}`,
        author: "planner",
        toolCalls: [{ name: "get_regional_context_and_caveats", args: { county } }],
        text:
          county === "bronx"
            ? "Scale check before ranking: In The Bronx, EPA PM2.5 (`exposure_tracts`) comes from a 12 km modeling grid projected onto tract centroids — the 90th-to-10th percentile ratio is just 1.011× (8.07 to 8.16 µg/m³), so air quality CANNOT separate Bronx neighborhoods. Meanwhile, `disease_weekly` has 201 rows and 0 usable weeks (`Data Unavailable` across the 5-county NYC Health Service Area). I refuse to rank neighborhoods on either layer and instead rank on tract-level insurance, mobility, and ADA transit barriers."
            : "Scale check before ranking: In Fulton County, EPA PM2.5 varies by only 1.05× across tracts (12 km grid), and `disease_weekly` is a 4-county Health Service Area metric (Fulton, Clayton, DeKalb, Gwinnett) that cannot describe individual neighborhoods.",
      },
    };
    yield { type: "stage", agent: "planner", state: "done" };
    yield { type: "stage", agent: "auditor", state: "running" };
    await sleep(350);
    yield {
      type: "turn",
      turn: {
        id: `mock-audit-${Date.now()}`,
        author: "auditor",
        toolCalls: [],
        text: "Resolution audit PASSED: The planner correctly rejected both the 12 km PM2.5 grid and the multi-county Health Service Area respiratory table for neighborhood siting.",
      },
    };
    yield { type: "stage", agent: "auditor", state: "done" };
    yield { type: "stage", agent: "explainer", state: "running" };
    await sleep(300);
    yield {
      type: "turn",
      turn: {
        id: `mock-explain-${Date.now()}`,
        author: "explainer",
        toolCalls: [],
        text: "Plain-language note: Public air-quality and flu/COVID trackers only measure big regions, not individual blocks. That's why we decide where the free health van parks based on where neighbors have the hardest time reaching an affordable clinic.",
      },
    };
    yield { type: "stage", agent: "explainer", state: "done" };
    yield { type: "done" };
    return;
  }

  if (tractMatch && (lower.includes("why") || lower.includes("not picked") || lower.includes("wasn't"))) {
    const tractId = tractMatch[1];
    yield {
      type: "turn",
      turn: {
        id: `mock-plan-${Date.now()}`,
        author: "planner",
        toolCalls: [{ name: "tract_profile", args: { geo_id: tractId } }],
        text: `Looked up tract ${tractId} (non-demographic inputs only). With one van and four Saturdays, we prioritize tracts combining the highest uninsured rates, lack of reliable transportation, mobility barriers, and (in The Bronx) steep ADA subway gaps where nearby clinics run limited weekly hours.`,
      },
    };
    yield { type: "stage", agent: "planner", state: "done" };
    yield { type: "stage", agent: "auditor", state: "running" };
    await sleep(350);
    yield {
      type: "turn",
      turn: {
        id: `mock-audit-${Date.now()}`,
        author: "auditor",
        toolCalls: [{ name: "county_demographic_baseline", args: {} }],
        text: `Equity check for tract ${tractId}: Verified against the county demographic baseline. If this tract shows high limited-English or high uninsured rates in a densely populated corridor, consider rotating it into next month's four-Saturday slot.`,
      },
    };
    yield { type: "stage", agent: "auditor", state: "done" };
    yield { type: "stage", agent: "explainer", state: "running" };
    await sleep(350);
    yield {
      type: "turn",
      turn: {
        id: `mock-explain-${Date.now()}`,
        author: "explainer",
        toolCalls: [],
        text: `Community response for neighbors near tract ${tractId}:\n\nEnglish: We only have one mobile health van for four Saturdays this month, so we started in neighborhoods where the most neighbors lack insurance and face stairs-only subway stations. We are rotating stops next month—and anyone can walk up to any Saturday van stop for free checkups.\n\nEspañol: Solo tenemos una clínica móvil para cuatro sábados este mes, por lo que comenzamos en vecindarios donde más vecinos no tienen seguro y enfrentan estaciones sin ascensor. Rotaremos las paradas el próximo mes, y todos pueden acudir gratuitamente a cualquiera de las paradas de los sábados.`,
      },
    };
    yield { type: "stage", agent: "explainer", state: "done" };
    yield { type: "done" };
    return;
  }

  const { matchedKits, extraTools } = parseMissionEquipmentFromMessage(message);
  const plan = county === "fulton" ? FULTON_PLAN : BRONX_PLAN;
  const rankedLocations = county === "fulton" ? FULTON_RANKED : BRONX_RANKED;
  const audit = county === "fulton" ? FULTON_AUDIT : BRONX_AUDIT;
  const baseFlyer = county === "fulton" ? FULTON_FLYER : BRONX_FLYER;
  const flyer = customizeFlyerForEquipment(baseFlyer, matchedKits, extraTools);
  const kitSummary =
    matchedKits.length > 0
      ? ` Matched your equipped van clinical kits (${matchedKits.map((k) => k.shortTag).join(", ")}${extraTools ? ` + ${extraTools}` : ""}) to tract burden and transit access.`
      : "";

  yield {
    type: "turn",
    turn: {
      id: `mock-plan-${Date.now()}`,
      author: "planner",
      toolCalls: [
        { name: "county_snapshot", args: {} },
        { name: "get_tract_burden_and_transit", args: { min_pop: 500, limit_rows: 20 } },
      ],
      text: `Ranked 8 spaced locations for ${county === "fulton" ? "Fulton County, GA (13121)" : "The Bronx, NY (36005)"} using non-demographic tract need, care access, and ${county === "fulton" ? "safety-net distance gaps" : "ADA subway accessibility gaps"}.${kitSummary} Suggested the top 4 for Saturdays 1–4 and kept 4 alternates ready for the operator to swap in.`,
    },
  };
  yield { type: "plan", plan };
  yield { type: "ranked_locations", locations: rankedLocations };
  yield { type: "stage", agent: "planner", state: "done" };

  yield { type: "stage", agent: "auditor", state: "running" };
  await sleep(650);

  yield {
    type: "turn",
    turn: {
      id: `mock-audit-${Date.now()}`,
      author: "auditor",
      toolCalls: [
        { name: "audit_plan_demographics", args: { selected_geo_ids_csv: plan.stops.map((s) => s.tract_geoid).join(",") } },
        { name: "audit_unselected_high_need_tracts", args: { limit_rows: 5 } },
      ],
      text:
        audit.verdict === "revise"
          ? "Audit verdict: REVISE. Stops 1–3 pass equity checks (98.1% minority, 69.5% Hispanic, 23.9% limited English vs. 14.6% Bronx baseline), but Stop 4 (36005009302, Hunts Point) covers only 512 residents with NULL household vehicle counts while missing Melrose (36005006700, 6,777 residents, 27.5% uninsured). Flagged Stop 4 in red on the map."
          : "Audit verdict: APPROVE (1 warning). Stops 1–3 pass cleanly; Stop 4 flagged with a minor transit-corridor parking warning.",
    },
  };
  yield { type: "audit", audit };
  yield { type: "stage", agent: "auditor", state: audit.verdict === "revise" ? "revise" : "done" };

  yield { type: "stage", agent: "explainer", state: "running" };
  await sleep(550);

  yield {
    type: "turn",
    turn: {
      id: `mock-explain-${Date.now()}`,
      author: "explainer",
      toolCalls: [{ name: "get_outreach_tract_brief", args: { selected_geo_ids_csv: plan.stops.map((s) => s.tract_geoid).join(",") } }],
      text: "Drafted plain-language English and Spanish bus-stop flyers tailored to the high limited-English and no-internet shares identified by the Equity Audit. Open the Resident Flyer tab to preview, toggle EN/ES, or print.",
    },
  };
  yield { type: "explanation", flyer };
  yield { type: "stage", agent: "explainer", state: "done" };
  yield { type: "done" };
}
