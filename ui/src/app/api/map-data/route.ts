import { NextResponse } from "next/server";
import { COUNTIES, loadCountyMapData } from "@/lib/bq-map-data";
import type { CountyKey } from "@/lib/map-types";

function parseCounty(raw: string | null): CountyKey {
  if (raw && raw.toLowerCase() === "fulton") {
    return "fulton";
  }
  return "bronx";
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const county = parseCounty(searchParams.get("county"));
  const refresh = searchParams.get("refresh") === "1";

  try {
    const data = await loadCountyMapData(county, refresh);
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Failed loading BigQuery map data for ${county}:`, error);
    const meta = COUNTIES[county];
    return NextResponse.json(
      {
        county: meta.key,
        countyName: meta.name,
        countyFips: meta.fips,
        center: meta.center,
        zoom: meta.zoom,
        hasTransitLayer: meta.hasTransitLayer,
        source: "fallback",
        cachedAt: new Date().toISOString(),
        tracts: { type: "FeatureCollection", features: [] },
        careSites: [],
        subwayStations: [],
        caveats: {
          tract_count: 0,
          total_population: 0,
          pm25_min: null,
          pm25_max: null,
          pm25_p90_to_p10: null,
          disease_total_weeks: 0,
          disease_usable_weeks: 0,
          health_service_area: null,
          hsa_counties: null,
          live_shortage_areas: 0,
          shortage_facilities: 0,
          ada_subway_total: 0,
          ada_subway_accessible: 0,
          tracts_with_ada_gap: 0,
          tracts_with_safety_net_gap: 0,
          max_km_to_safety_net: null,
        },
        warning: `Live BigQuery query failed: ${detail}`,
      },
      { status: 502 },
    );
  }
}
