import { BigQuery } from "@google-cloud/bigquery";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  CareSitePoint,
  CountyCaveats,
  CountyKey,
  GeoJsonGeometry,
  MapDataResponse,
  SubwayStationPoint,
  TractFeature,
} from "./map-types";

const execFileAsync = promisify(execFile);

type CountyMeta = {
  key: CountyKey;
  name: string;
  fips: string;
  dataset: string;
  center: [number, number];
  zoom: number;
  transitView: string | null;
  hasTransitLayer: boolean;
  hasLackTransportCol: boolean;
  hasShortageGeoId: boolean;
  hasScheduledTable?: boolean;
  hasWorstRiskTable?: boolean;
};

export const COUNTIES: Record<CountyKey, CountyMeta> = {
  bronx: {
    key: "bronx",
    name: "The Bronx, NY",
    fips: "36005",
    dataset: process.env.A4I_BRONX_DATASET ?? "a4i_health_bronx",
    center: [40.8448, -73.835],
    zoom: 12,
    transitView: "tract_transit",
    hasTransitLayer: true,
    hasLackTransportCol: true,
    hasShortageGeoId: true,
    hasScheduledTable: true,
    hasWorstRiskTable: true,
  },
  fulton: {
    key: "fulton",
    name: "Fulton County, GA",
    fips: "13121",
    dataset: process.env.A4I_FULTON_DATASET ?? "a4i_health_fulton",
    center: [33.7903, -84.4277],
    zoom: 10,
    transitView: "tract_transit",
    hasTransitLayer: false,
    hasLackTransportCol: true,
    hasShortageGeoId: true,
    hasScheduledTable: true,
    hasWorstRiskTable: true,
  },
};

export const DEFAULT_PROJECT = process.env.GOOGLE_CLOUD_PROJECT ?? "qwiklabs-gcp-00-dc5cd3908e91";
const CACHE_TTL_MS = 5 * 60 * 1000;

const cache = new Map<CountyKey, { expiresAt: number; data: MapDataResponse }>();

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const s = String(value).trim();
  return s ? s : null;
}

async function runBigQueryViaSdk(project: string, query: string): Promise<Record<string, unknown>[]> {
  const bq = new BigQuery({ projectId: project, location: "US" });
  const [rows] = await bq.query({ query, location: "US" });
  return rows as Record<string, unknown>[];
}

let cachedGcloudToken: { token: string; expiresAt: number } | null = null;
let inflightGcloudToken: Promise<string> | null = null;

async function getGcloudAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedGcloudToken && cachedGcloudToken.expiresAt > now) {
    return cachedGcloudToken.token;
  }
  if (!inflightGcloudToken) {
    inflightGcloudToken = (async () => {
      const { stdout } =
        process.platform === "win32"
          ? await execFileAsync("cmd.exe", ["/d", "/s", "/c", "gcloud auth print-access-token"], {
              timeout: 30_000,
              windowsHide: true,
            })
          : await execFileAsync("gcloud", ["auth", "print-access-token"], {
              timeout: 30_000,
            });
      const token = stdout.trim();
      if (!token) {
        throw new Error("Empty access token from gcloud auth print-access-token");
      }
      cachedGcloudToken = { token, expiresAt: Date.now() + 45 * 60 * 1000 };
      return token;
    })().finally(() => {
      inflightGcloudToken = null;
    });
  }
  return inflightGcloudToken;
}

type BqRestField = { name: string };
type BqRestRow = { f: Array<{ v: unknown }> };
type BqRestQueryResponse = {
  jobComplete?: boolean;
  jobReference?: { jobId: string; location?: string };
  schema?: { fields?: BqRestField[] };
  rows?: BqRestRow[];
  pageToken?: string;
  error?: { message?: string };
};

function decodeBqRows(fields: BqRestField[], rows: BqRestRow[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (let i = 0; i < fields.length; i += 1) {
      out[fields[i].name] = row.f[i]?.v ?? null;
    }
    return out;
  });
}

/**
 * Fallback to the BigQuery REST API using `gcloud auth print-access-token`
 * when Application Default Credentials are missing or expired locally.
 */
async function runBigQueryViaGcloudRest(project: string, query: string): Promise<Record<string, unknown>[]> {
  const token = await getGcloudAccessToken();
  const base = `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project)}`;
  const res = await fetch(`${base}/queries`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      useLegacySql: false,
      location: "US",
      maxResults: 5000,
      timeoutMs: 30_000,
    }),
  });
  const body = (await res.json()) as BqRestQueryResponse;
  if (!res.ok || body.error) {
    throw new Error(body.error?.message ?? `BigQuery REST HTTP ${res.status}`);
  }

  let fields = body.schema?.fields ?? [];
  const allRows: Record<string, unknown>[] = [];
  if (body.rows && fields.length > 0) {
    allRows.push(...decodeBqRows(fields, body.rows));
  }

  let pageToken = body.pageToken;
  const jobId = body.jobReference?.jobId;
  let jobComplete = body.jobComplete !== false;

  while (jobId && (!jobComplete || pageToken)) {
    const params = new URLSearchParams({ location: "US", maxResults: "5000" });
    if (pageToken) {
      params.set("pageToken", pageToken);
    }
    const pageRes = await fetch(`${base}/queries/${encodeURIComponent(jobId)}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const pageBody = (await pageRes.json()) as BqRestQueryResponse;
    if (!pageRes.ok || pageBody.error) {
      throw new Error(pageBody.error?.message ?? `BigQuery REST page HTTP ${pageRes.status}`);
    }
    if (pageBody.schema?.fields && pageBody.schema.fields.length > 0) {
      fields = pageBody.schema.fields;
    }
    if (pageBody.rows && fields.length > 0) {
      allRows.push(...decodeBqRows(fields, pageBody.rows));
    }
    jobComplete = pageBody.jobComplete !== false;
    pageToken = pageBody.pageToken;
  }

  return allRows;
}

export async function runQuery(project: string, query: string): Promise<Record<string, unknown>[]> {
  try {
    return await runBigQueryViaSdk(project, query);
  } catch (sdkErr) {
    try {
      return await runBigQueryViaGcloudRest(project, query);
    } catch (restErr) {
      throw restErr instanceof Error ? restErr : sdkErr;
    }
  }
}

function buildTractsSql(project: string, meta: CountyMeta): string {
  const ds = `\`${project}.${meta.dataset}\``;
  const hpsaCte = meta.hasShortageGeoId
    ? `
      WITH hpsa AS (
        SELECT GEO_ID AS geo_id, MAX(HPSA_SCORE) AS max_hpsa_score
        FROM ${ds}.\`shortage_areas\`
        WHERE HPSA_STATUS_DESC = 'Designated' AND LENGTH(GEO_ID) = 11
        GROUP BY GEO_ID
      )
    `
    : "";
  const hpsaSelect = meta.hasShortageGeoId ? "h.max_hpsa_score" : "CAST(NULL AS INT64) AS max_hpsa_score";
  const hpsaJoin = meta.hasShortageGeoId ? "LEFT JOIN hpsa AS h USING (geo_id)" : "";
  const lackTrptSelect = meta.hasLackTransportCol
    ? "ROUND(b.pct_lack_transport, 1) AS pct_lack_transport"
    : "CAST(NULL AS FLOAT64) AS pct_lack_transport";

  const transitSelect = meta.transitView
    ? `
      t.nearest_nta_name AS neighborhood,
      ROUND(t.pct_hh_no_vehicle_acs2024, 1) AS pct_no_vehicle_acs2024,
      t.meters_to_nearest_subway,
      t.nearest_subway_name,
      t.nearest_subway_ada,
      t.meters_to_nearest_ada_subway,
      t.nearest_ada_subway_name,
      t.ada_subway_gap_m,
      t.bus_stops_400m,
      t.bus_shelters_400m,
      t.pct_commute_public_transit,
      t.pct_commute_60_plus_min
    `
    : `
      CAST(NULL AS STRING) AS neighborhood,
      CAST(NULL AS FLOAT64) AS pct_no_vehicle_acs2024,
      CAST(NULL AS FLOAT64) AS meters_to_nearest_subway,
      CAST(NULL AS STRING) AS nearest_subway_name,
      CAST(NULL AS INT64) AS nearest_subway_ada,
      CAST(NULL AS FLOAT64) AS meters_to_nearest_ada_subway,
      CAST(NULL AS STRING) AS nearest_ada_subway_name,
      CAST(NULL AS FLOAT64) AS ada_subway_gap_m,
      CAST(NULL AS INT64) AS bus_stops_400m,
      CAST(NULL AS INT64) AS bus_shelters_400m,
      CAST(NULL AS FLOAT64) AS pct_commute_public_transit,
      CAST(NULL AS FLOAT64) AS pct_commute_60_plus_min
    `;
  const transitJoin = meta.transitView
    ? `LEFT JOIN ${ds}.\`${meta.transitView}\` AS t USING (geo_id)`
    : "";

  const scheduledSelect = meta.hasScheduledTable
    ? `
      s.schedule_rank,
      s.scheduled_week,
      FORMAT_DATE('%Y-%m-%d', s.target_saturday_date) AS target_saturday_date,
      s.resident_explanation,
      ROUND(s.priority_score, 2) AS priority_score
    `
    : `
      CAST(NULL AS INT64) AS schedule_rank,
      CAST(NULL AS STRING) AS scheduled_week,
      CAST(NULL AS STRING) AS target_saturday_date,
      CAST(NULL AS STRING) AS resident_explanation,
      CAST(NULL AS FLOAT64) AS priority_score
    `;
  const scheduledJoin = meta.hasScheduledTable
    ? `LEFT JOIN ${ds}.\`agent_scheduled_table\` AS s USING (geo_id)`
    : "";

  const worstRiskSelect = meta.hasWorstRiskTable
    ? `
      w.pollution_rank,
      w.shortage_rank,
      w.access_rank,
      ROUND(w.composite_bad_score, 2) AS composite_bad_score
    `
    : `
      CAST(NULL AS INT64) AS pollution_rank,
      CAST(NULL AS INT64) AS shortage_rank,
      CAST(NULL AS INT64) AS access_rank,
      CAST(NULL AS FLOAT64) AS composite_bad_score
    `;
  const worstRiskJoin = meta.hasWorstRiskTable
    ? `LEFT JOIN ${ds}.\`agent_loc_worst_risk_areas\` AS w USING (geo_id)`
    : "";

  return `
    ${hpsaCte}
    SELECT
      b.geo_id,
      g.tract_name,
      ST_ASGEOJSON(ST_SIMPLIFY(g.geom, 15)) AS geom_json,
      b.total_pop,
      b.latitude,
      b.longitude,
      ROUND(b.pct_uninsured, 1) AS pct_uninsured,
      ROUND(b.pct_uninsured_all_ages, 1) AS pct_uninsured_all_ages,
      ROUND(b.pct_checkup, 1) AS pct_checkup,
      ROUND(b.pct_asthma, 1) AS pct_asthma,
      ROUND(b.pct_copd, 1) AS pct_copd,
      ROUND(b.pct_diabetes, 1) AS pct_diabetes,
      ROUND(b.pct_high_bp, 1) AS pct_high_bp,
      ROUND(b.pct_mobility_difficulty, 1) AS pct_mobility_difficulty,
      ${lackTrptSelect},
      ROUND(b.pct_no_vehicle, 1) AS pct_no_vehicle,
      ROUND(b.pct_age_65_plus, 1) AS pct_age_65_plus,
      ROUND(b.pct_limited_english, 1) AS pct_limited_english,
      ROUND(b.pct_no_internet, 1) AS pct_no_internet,
      ROUND(a.km_to_any_care, 2) AS km_to_any_care,
      ROUND(a.km_to_safety_net, 2) AS km_to_safety_net,
      ROUND(a.extra_km_if_uninsured, 2) AS extra_km_if_uninsured,
      ROUND(e.mean_pm, 2) AS mean_pm,
      ${hpsaSelect},
      ${transitSelect},
      ${scheduledSelect},
      ${worstRiskSelect}
    FROM ${ds}.\`burden_tracts\` AS b
    LEFT JOIN ${ds}.\`tract_geometries\` AS g USING (geo_id)
    LEFT JOIN ${ds}.\`tract_access\` AS a USING (geo_id)
    LEFT JOIN ${ds}.\`exposure_tracts\` AS e USING (geo_id)
    ${hpsaJoin}
    ${transitJoin}
    ${scheduledJoin}
    ${worstRiskJoin}
    WHERE g.geom IS NOT NULL
  `;
}

function buildCareSitesSql(project: string, meta: CountyMeta): string {
  return `
    SELECT
      FACILITY_NM AS name,
      site_kind,
      CMS_PROVIDER_ADDRESS AS address,
      CMS_PROVIDER_CITY AS city,
      CMS_PROVIDER_ZIP_CD AS zip_code,
      TOT_OPER_HR_PER_WEEK AS hours_per_week,
      latitude,
      longitude
    FROM \`${project}.${meta.dataset}.care_sites\`
    WHERE latitude IS NOT NULL AND longitude IS NOT NULL
  `;
}

function buildSubwaySql(project: string, meta: CountyMeta): string {
  return `
    SELECT
      stop_name,
      line,
      daytime_routes,
      structure,
      ada,
      latitude,
      longitude
    FROM \`${project}.${meta.dataset}.bronx_subway_stations\`
    WHERE latitude IS NOT NULL AND longitude IS NOT NULL
  `;
}

function buildCaveatsSql(project: string, meta: CountyMeta): string {
  const ds = `\`${project}.${meta.dataset}\``;
  return `
    SELECT
      (SELECT COUNT(*) FROM ${ds}.\`burden_tracts\`) AS tract_count,
      (SELECT SUM(total_pop) FROM ${ds}.\`burden_tracts\`) AS total_population,
      (SELECT ROUND(MIN(mean_pm), 2) FROM ${ds}.\`exposure_tracts\`) AS pm25_min,
      (SELECT ROUND(MAX(mean_pm), 2) FROM ${ds}.\`exposure_tracts\`) AS pm25_max,
      (SELECT ROUND(SAFE_DIVIDE(
        APPROX_QUANTILES(mean_pm, 100)[OFFSET(90)],
        APPROX_QUANTILES(mean_pm, 100)[OFFSET(10)]
      ), 3) FROM ${ds}.\`exposure_tracts\`) AS pm25_p90_to_p10,
      (SELECT COUNT(*) FROM ${ds}.\`disease_weekly\`) AS disease_total_weeks,
      (SELECT COUNTIF(percent_visits_combined IS NOT NULL) FROM ${ds}.\`disease_weekly\`) AS disease_usable_weeks,
      (SELECT ANY_VALUE(hsa) FROM ${ds}.\`disease_weekly\`) AS health_service_area,
      (SELECT ANY_VALUE(hsa_counties) FROM ${ds}.\`disease_weekly\`) AS hsa_counties,
      (SELECT COUNT(*) FROM ${ds}.\`shortage_areas\`) AS live_shortage_areas,
      (SELECT COUNT(*) FROM ${ds}.\`shortage_facilities\`) AS shortage_facilities,
      (SELECT COUNTIF(extra_km_if_uninsured > 0) FROM ${ds}.\`tract_access\`) AS tracts_with_safety_net_gap,
      (SELECT ROUND(MAX(km_to_safety_net), 1) FROM ${ds}.\`tract_access\`) AS max_km_to_safety_net
  `;
}

export async function loadCountyMapData(county: CountyKey, bypassCache = false): Promise<MapDataResponse> {
  const now = Date.now();
  const hit = cache.get(county);
  if (!bypassCache && hit && hit.expiresAt > now) {
    return hit.data;
  }

  const meta = COUNTIES[county];
  const project = DEFAULT_PROJECT;

  const queries: [
    Promise<Record<string, unknown>[]>,
    Promise<Record<string, unknown>[]>,
    Promise<Record<string, unknown>[]>,
    Promise<Record<string, unknown>[]>,
  ] = [
    runQuery(project, buildTractsSql(project, meta)),
    runQuery(project, buildCareSitesSql(project, meta)),
    meta.hasTransitLayer ? runQuery(project, buildSubwaySql(project, meta)) : Promise.resolve([]),
    runQuery(project, buildCaveatsSql(project, meta)),
  ];

  const [tractRows, careRows, subwayRows, caveatRows] = await Promise.all(queries);

  const features: TractFeature[] = [];
  let tractsWithAdaGap = 0;

  for (const row of tractRows) {
    const rawGeom = str(row.geom_json);
    const geoId = str(row.geo_id);
    if (!rawGeom || !geoId) {
      continue;
    }
    let geometry: GeoJsonGeometry;
    try {
      geometry = JSON.parse(rawGeom) as GeoJsonGeometry;
    } catch {
      continue;
    }
    const adaGap = num(row.ada_subway_gap_m);
    if (adaGap !== null && adaGap > 0) {
      tractsWithAdaGap += 1;
    }
    features.push({
      type: "Feature",
      id: geoId,
      geometry,
      properties: {
        geo_id: geoId,
        tract_name: str(row.tract_name),
        neighborhood: str(row.neighborhood),
        total_pop: num(row.total_pop),
        latitude: num(row.latitude),
        longitude: num(row.longitude),
        pct_uninsured: num(row.pct_uninsured),
        pct_uninsured_all_ages: num(row.pct_uninsured_all_ages),
        pct_checkup: num(row.pct_checkup),
        pct_asthma: num(row.pct_asthma),
        pct_copd: num(row.pct_copd),
        pct_diabetes: num(row.pct_diabetes),
        pct_high_bp: num(row.pct_high_bp),
        pct_mobility_difficulty: num(row.pct_mobility_difficulty),
        pct_lack_transport: num(row.pct_lack_transport),
        pct_no_vehicle: num(row.pct_no_vehicle),
        pct_no_vehicle_acs2024: num(row.pct_no_vehicle_acs2024),
        pct_age_65_plus: num(row.pct_age_65_plus),
        pct_limited_english: num(row.pct_limited_english),
        pct_no_internet: num(row.pct_no_internet),
        km_to_any_care: num(row.km_to_any_care),
        km_to_safety_net: num(row.km_to_safety_net),
        extra_km_if_uninsured: num(row.extra_km_if_uninsured),
        mean_pm: num(row.mean_pm),
        max_hpsa_score: num(row.max_hpsa_score),
        meters_to_nearest_subway: num(row.meters_to_nearest_subway),
        nearest_subway_name: str(row.nearest_subway_name),
        nearest_subway_ada: num(row.nearest_subway_ada),
        meters_to_nearest_ada_subway: num(row.meters_to_nearest_ada_subway),
        nearest_ada_subway_name: str(row.nearest_ada_subway_name),
        ada_subway_gap_m: adaGap,
        bus_stops_400m: num(row.bus_stops_400m),
        bus_shelters_400m: num(row.bus_shelters_400m),
        pct_commute_public_transit: num(row.pct_commute_public_transit),
        pct_commute_60_plus_min: num(row.pct_commute_60_plus_min),
        schedule_rank: num(row.schedule_rank),
        scheduled_week: str(row.scheduled_week),
        target_saturday_date: str(row.target_saturday_date),
        resident_explanation: str(row.resident_explanation),
        priority_score: num(row.priority_score),
        pollution_rank: num(row.pollution_rank),
        shortage_rank: num(row.shortage_rank),
        access_rank: num(row.access_rank),
        composite_bad_score: num(row.composite_bad_score),
      },
    });
  }

  const careSites: CareSitePoint[] = careRows
    .map((r) => {
      const lat = num(r.latitude);
      const lon = num(r.longitude);
      if (lat === null || lon === null) return null;
      return {
        name: str(r.name) ?? "Federal Care Site",
        site_kind: str(r.site_kind) ?? "Clinic",
        address: str(r.address),
        city: str(r.city),
        zip_code: str(r.zip_code),
        hours_per_week: num(r.hours_per_week),
        latitude: lat,
        longitude: lon,
      };
    })
    .filter((item): item is CareSitePoint => item !== null);

  const subwayStations: SubwayStationPoint[] = subwayRows
    .map((r) => {
      const lat = num(r.latitude);
      const lon = num(r.longitude);
      if (lat === null || lon === null) return null;
      return {
        stop_name: str(r.stop_name) ?? "Station",
        line: str(r.line),
        daytime_routes: str(r.daytime_routes),
        structure: str(r.structure),
        ada: num(r.ada) ?? 0,
        latitude: lat,
        longitude: lon,
      };
    })
    .filter((item): item is SubwayStationPoint => item !== null);

  const cav = caveatRows[0] ?? {};
  const caveats: CountyCaveats = {
    tract_count: num(cav.tract_count) ?? features.length,
    total_population: num(cav.total_population) ?? 0,
    pm25_min: num(cav.pm25_min),
    pm25_max: num(cav.pm25_max),
    pm25_p90_to_p10: num(cav.pm25_p90_to_p10),
    disease_total_weeks: num(cav.disease_total_weeks) ?? 0,
    disease_usable_weeks: num(cav.disease_usable_weeks) ?? 0,
    health_service_area: str(cav.health_service_area),
    hsa_counties: str(cav.hsa_counties),
    live_shortage_areas: num(cav.live_shortage_areas) ?? 0,
    shortage_facilities: num(cav.shortage_facilities) ?? 0,
    ada_subway_total: subwayStations.length,
    ada_subway_accessible: subwayStations.filter((s) => s.ada === 1).length,
    tracts_with_ada_gap: tractsWithAdaGap,
    tracts_with_safety_net_gap: num(cav.tracts_with_safety_net_gap) ?? 0,
    max_km_to_safety_net: num(cav.max_km_to_safety_net),
  };

  const payload: MapDataResponse = {
    county: meta.key,
    countyName: meta.name,
    countyFips: meta.fips,
    center: meta.center,
    zoom: meta.zoom,
    hasTransitLayer: meta.hasTransitLayer,
    source: "bigquery",
    cachedAt: new Date(now).toISOString(),
    tracts: {
      type: "FeatureCollection",
      features,
    },
    careSites,
    subwayStations,
    caveats,
  };

  cache.set(county, { expiresAt: now + CACHE_TTL_MS, data: payload });
  return payload;
}
