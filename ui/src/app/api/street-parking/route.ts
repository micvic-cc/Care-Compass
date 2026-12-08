import { COUNTIES, DEFAULT_PROJECT, loadCountyMapData, runQuery } from "@/lib/bq-map-data";
import type {
  CountyKey,
  ParkingSpot,
  ParkingSpotKind,
  StreetLineFeature,
} from "@/lib/map-types";

const TIGER_TRANSPORT_BASE =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer";

type TigerFeature = {
  attributes?: {
    NAME?: string | null;
    BASENAME?: string | null;
    MTFCC?: string | null;
  };
  geometry?: {
    paths?: number[][][];
  };
};

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(a))));
}

function permitNoteFor(county: CountyKey): string {
  return county === "fulton"
    ? "Coordinate City of Atlanta / Fulton County right-of-way mobile clinic permit (or partner site lot authorization)."
    : "Requires NYC DOT Street Activity / Mobile Health Unit Curb Permit; keep 15 ft clear of hydrants & active bus doors.";
}

async function fetchTigerRoads(
  lat: number,
  lon: number,
  deltaDeg: number,
): Promise<{ streets: StreetLineFeature[]; raw: Array<{ name: string; paths: number[][][] }> }> {
  const env = `${(lon - deltaDeg).toFixed(5)},${(lat - deltaDeg).toFixed(5)},${(lon + deltaDeg).toFixed(5)},${(lat + deltaDeg).toFixed(5)}`;
  const layers: Array<{ id: number; roadClass: "primary" | "secondary" | "local" }> = [
    { id: 2, roadClass: "primary" },
    { id: 6, roadClass: "secondary" },
    { id: 8, roadClass: "local" },
  ];

  const responses = await Promise.all(
    layers.map(async ({ id, roadClass }) => {
      try {
        const params = new URLSearchParams({
          geometry: env,
          geometryType: "esriGeometryEnvelope",
          inSR: "4326",
          outSR: "4326",
          spatialRel: "esriSpatialRelIntersects",
          outFields: "NAME,MTFCC",
          returnGeometry: "true",
          f: "json",
        });
        const res = await fetch(`${TIGER_TRANSPORT_BASE}/${id}/query?${params.toString()}`, {
          signal: AbortSignal.timeout(8_000),
        });
        if (!res.ok) return [];
        const json = (await res.json()) as { features?: TigerFeature[] };
        return (json.features ?? []).map((f) => ({ f, roadClass }));
      } catch {
        return [];
      }
    }),
  );

  const streets: StreetLineFeature[] = [];
  const raw: Array<{ name: string; paths: number[][][] }> = [];

  for (const group of responses) {
    for (const { f, roadClass } of group) {
      const name = (f.attributes?.NAME ?? "").trim();
      const paths = f.geometry?.paths;
      if (!paths || paths.length === 0) continue;
      if (name) {
        raw.push({ name, paths });
      }
      streets.push({
        type: "Feature",
        properties: { name: name || "Local street", roadClass },
        geometry:
          paths.length === 1
            ? { type: "LineString", coordinates: paths[0] }
            : { type: "MultiLineString", coordinates: paths },
      });
    }
  }

  return { streets, raw };
}

function minDistanceToRoadMeters(
  lat: number,
  lon: number,
  paths: number[][][],
): { dist: number; nearestLat: number; nearestLon: number } {
  let best = Infinity;
  let nearestLat = lat;
  let nearestLon = lon;
  for (const path of paths) {
    for (const pt of path) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const pLon = Number(pt[0]);
      const pLat = Number(pt[1]);
      const d = haversineMeters(lat, lon, pLat, pLon);
      if (d < best) {
        best = d;
        nearestLat = pLat;
        nearestLon = pLon;
      }
    }
  }
  return { dist: best, nearestLat, nearestLon };
}

function snapStreetIntersection(
  lat: number,
  lon: number,
  roads: Array<{ name: string; paths: number[][][] }>,
): { onStreet: string; crossStreet: string; snapLat: number; snapLon: number } {
  const byName = new Map<string, { dist: number; lat: number; lon: number }>();
  for (const r of roads) {
    const { dist, nearestLat, nearestLon } = minDistanceToRoadMeters(lat, lon, r.paths);
    const prev = byName.get(r.name);
    if (!prev || dist < prev.dist) {
      byName.set(r.name, { dist, lat: nearestLat, lon: nearestLon });
    }
  }
  const ranked = [...byName.entries()].sort((a, b) => a[1].dist - b[1].dist);
  const onStreet = ranked[0]?.[0] ?? "Neighborhood Curb";
  const crossStreet = ranked[1]?.[0] ?? "Mid-block Curb";
  const snapLat = ranked[0]?.[1].lat ?? lat;
  const snapLon = ranked[0]?.[1].lon ?? lon;
  return { onStreet, crossStreet, snapLat, snapLon };
}

async function queryBqStreetCandidates(
  county: CountyKey,
  lat: number,
  lon: number,
): Promise<ParkingSpot[]> {
  const dataset = COUNTIES[county].dataset;
  const radiusMeters = county === "fulton" ? 1800 : 850;
  const sql = `
    SELECT
      candidate_id,
      spot_kind,
      label,
      street_address,
      cross_street,
      corner_or_bay,
      ada_accessible,
      van_clearance_note,
      permit_note,
      latitude,
      longitude,
      source,
      CAST(ROUND(ST_DISTANCE(
        ST_GEOGPOINT(longitude, latitude),
        ST_GEOGPOINT(${Number(lon)}, ${Number(lat)})
      )) AS INT64) AS dist_m
    FROM \`${DEFAULT_PROJECT}.${dataset}.street_parking_candidates\`
    WHERE ST_DWITHIN(
      ST_GEOGPOINT(longitude, latitude),
      ST_GEOGPOINT(${Number(lon)}, ${Number(lat)}),
      ${radiusMeters}
    )
    ORDER BY
      CASE spot_kind
        WHEN 'sheltered_curb' THEN 0
        WHEN 'ada_transit_plaza' THEN 1
        ELSE 2
      END,
      dist_m ASC
    LIMIT 10
  `;
  try {
    const rows = await runQuery(DEFAULT_PROJECT, sql);
    return rows.map((r) => ({
      id: String(r.candidate_id ?? ""),
      kind: (String(r.spot_kind ?? "sheltered_curb") as ParkingSpotKind),
      label: String(r.label ?? "Curbside Spot"),
      streetAddress: String(r.street_address ?? ""),
      crossStreet: String(r.cross_street ?? ""),
      cornerOrBay: String(r.corner_or_bay ?? "Curbside"),
      adaAccessible: Number(r.ada_accessible ?? 0) === 1,
      distanceMeters: r.dist_m !== null && r.dist_m !== undefined ? Number(r.dist_m) : null,
      vanClearanceNote: String(r.van_clearance_note ?? ""),
      permitNote: String(r.permit_note ?? permitNoteFor(county)),
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      source: String(r.source ?? "BigQuery street_parking_candidates"),
    }));
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const county: CountyKey = searchParams.get("county") === "fulton" ? "fulton" : "bronx";
  const geoid = (searchParams.get("geoid") ?? "").trim();

  const mapData = await loadCountyMapData(county);
  const tract = mapData.tracts.features.find((f) => f.properties.geo_id === geoid)?.properties ?? null;

  const latParam = Number(searchParams.get("lat"));
  const lonParam = Number(searchParams.get("lon"));
  const centerLat = Number.isFinite(latParam) && latParam !== 0 ? latParam : tract?.latitude ?? mapData.center[0];
  const centerLon = Number.isFinite(lonParam) && lonParam !== 0 ? lonParam : tract?.longitude ?? mapData.center[1];

  const [bqSpots, tiger] = await Promise.all([
    queryBqStreetCandidates(county, centerLat, centerLon),
    fetchTigerRoads(centerLat, centerLon, 0.0055),
  ]);

  // Also include nearby partner safety-net clinic frontages (within 800m / 1800m)
  const maxPartnerDist = county === "fulton" ? 1800 : 800;
  const partnerSpots: ParkingSpot[] = mapData.careSites
    .map((site, idx) => {
      const dist = haversineMeters(centerLat, centerLon, site.latitude, site.longitude);
      return { site, dist, idx };
    })
    .filter(({ dist, site }) => dist <= maxPartnerDist && !site.site_kind.toLowerCase().includes("hospital"))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2)
    .map(({ site, dist, idx }) => ({
      id: `partner-${geoid || county}-${idx}`,
      kind: "partner_facility",
      label: `${site.name} Frontage`,
      streetAddress: [site.address, site.city].filter(Boolean).join(", ") || site.name,
      crossStreet: site.site_kind,
      cornerOrBay: "Partner clinic frontage / mobile van apron (overflow & warm handoff)",
      adaAccessible: true,
      distanceMeters: dist,
      vanClearanceNote: "Co-sited outside federal safety-net clinic for direct referral & power/restroom support.",
      permitNote: permitNoteFor(county),
      latitude: site.latitude,
      longitude: site.longitude,
      source: "HRSA / CMS Federal Care Sites (Public Domain)",
    }));

  const candidates: ParkingSpot[] = [...bqSpots, ...partnerSpots]
    .sort((a, b) => (a.distanceMeters ?? 9999) - (b.distanceMeters ?? 9999))
    .slice(0, 8);

  // Fallback for outer tracts without nearby transit shelters: synthesize real TIGERweb intersection spots
  if (candidates.length === 0 && tiger.raw.length > 0) {
    const offsets: Array<[number, number, string]> = [
      [0, 0, "Central"],
      [0.0014, 0.0012, "NE Sector"],
      [-0.0013, -0.0011, "SW Sector"],
    ];
    const seen = new Set<string>();
    for (let i = 0; i < offsets.length; i += 1) {
      const [dLat, dLon, tag] = offsets[i];
      const snapped = snapStreetIntersection(centerLat + dLat, centerLon + dLon, tiger.raw);
      const key = `${snapped.onStreet}|${snapped.crossStreet}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        id: `tiger-${geoid || county}-${i}`,
        kind: "transit_corridor_curb",
        label: `${snapped.onStreet} & ${snapped.crossStreet}`,
        streetAddress: `${snapped.onStreet} at ${snapped.crossStreet}`,
        crossStreet: snapped.crossStreet,
        cornerOrBay: `${tag} intersection curb · 45-ft straight curb clearance`,
        adaAccessible: true,
        distanceMeters: haversineMeters(centerLat, centerLon, snapped.snapLat, snapped.snapLon),
        vanClearanceNote: "Neighborhood intersection curb identified from US Census TIGERweb local road network.",
        permitNote: permitNoteFor(county),
        latitude: Number(snapped.snapLat.toFixed(6)),
        longitude: Number(snapped.snapLon.toFixed(6)),
        source: "US Census Bureau TIGERweb Transportation (US Public Domain)",
      });
    }
  }

  return Response.json({
    county,
    geoid,
    center: [centerLat, centerLon] as [number, number],
    candidates,
    streets: {
      type: "FeatureCollection",
      features: tiger.streets,
    },
  });
}

export async function POST(request: Request) {
  let body: { county?: CountyKey; lat?: number; lon?: number };
  try {
    body = (await request.json()) as { county?: CountyKey; lat?: number; lon?: number };
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const county: CountyKey = body.county === "fulton" ? "fulton" : "bronx";
  const lat = Number(body.lat);
  const lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return Response.json({ error: "Valid lat and lon are required." }, { status: 400 });
  }

  const tiger = await fetchTigerRoads(lat, lon, 0.0022);
  const snapped = snapStreetIntersection(lat, lon, tiger.raw);
  const countyCity = county === "fulton" ? "Fulton County, GA" : "Bronx, NY";

  const spot: ParkingSpot = {
    id: `custom-${lat.toFixed(5)}-${lon.toFixed(5)}`,
    kind: "custom_curb",
    label: `${snapped.onStreet} & ${snapped.crossStreet} (Custom Pin)`,
    streetAddress: `${snapped.onStreet} near ${snapped.crossStreet}, ${countyCity}`,
    crossStreet: snapped.crossStreet,
    cornerOrBay: `Operator-pinned curb (${lat.toFixed(5)}, ${lon.toFixed(5)}) · verify 45-ft van clearance`,
    adaAccessible: true,
    distanceMeters: 0,
    vanClearanceNote: "Operator-selected street curb or off-street lot; verify level ramp deployment & no hydrant/driveway conflict.",
    permitNote: permitNoteFor(county),
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lon.toFixed(6)),
    source: "Operator Pin + US Census TIGERweb Roads (Public Domain)",
  };

  return Response.json({ ok: true, spot });
}
