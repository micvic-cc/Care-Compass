import { COUNTIES, DEFAULT_PROJECT, loadCountyMapData, runQuery } from "@/lib/bq-map-data";
import type { AgentAudit, AuditFinding, AuditGroupRow, CountyKey } from "@/lib/map-types";

/**
 * Isolated Equity Audit endpoint for operator-modified 4-stop sets.
 *
 * Mirrors `backend/agents/siting/audit.py` + `audit_data.py` exactly:
 * - Reads `a4i_audit.tract_demographics` ONLY in this isolated audit handler
 *   (never passed to siting/planner logic).
 * - Defines "high need" strictly on the planner-side measure (top 20% tracts by
 *   uninsured rate), never on demographics.
 * - Uses county-specific straight-line catchment radius (1.0 km Bronx, 3.0 km Fulton),
 *   5% group judging floor, and 0.80 representation guide.
 */

const AUDIT_DATASET = "a4i_audit";
const AUDIT_TABLE = "tract_demographics";
const HIGH_NEED_SHARE = 0.2;
const GROUP_FLOOR = 0.05;
const MIN_REPRESENTATION = 0.8;

const CATCHMENT_KM: Record<CountyKey, number> = {
  bronx: 1.0,
  fulton: 3.0,
};

type DemoRow = {
  geo_id: string;
  total_pop: number;
  black_pop: number;
  hispanic_pop: number;
  asian_pop: number;
  white_pop: number;
};

const demoCache = new Map<CountyKey, { expiresAt: number; rows: DemoRow[] }>();
const DEMO_CACHE_TTL_MS = 10 * 60 * 1000;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 10000) / 10000 : null;
}

async function fetchDemographics(county: CountyKey): Promise<DemoRow[]> {
  const cached = demoCache.get(county);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.rows;
  }
  const fips = COUNTIES[county].fips;
  const sql = `
    SELECT geo_id, total_pop, black_pop, hispanic_pop, asian_pop, white_pop
    FROM \`${DEFAULT_PROJECT}.${AUDIT_DATASET}.${AUDIT_TABLE}\`
    WHERE STARTS_WITH(geo_id, '${fips}')
    ORDER BY geo_id
  `;
  const raw = await runQuery(DEFAULT_PROJECT, sql);
  const rows: DemoRow[] = raw.map((r) => ({
    geo_id: String(r.geo_id ?? ""),
    total_pop: Number(r.total_pop ?? 0) || 0,
    black_pop: Number(r.black_pop ?? 0) || 0,
    hispanic_pop: Number(r.hispanic_pop ?? 0) || 0,
    asian_pop: Number(r.asian_pop ?? 0) || 0,
    white_pop: Number(r.white_pop ?? 0) || 0,
  }));
  demoCache.set(county, { expiresAt: Date.now() + DEMO_CACHE_TTL_MS, rows });
  return rows;
}

type AuditStopsRequest = {
  county?: CountyKey;
  stops?: string[];
  label?: string;
};

export async function POST(request: Request) {
  let body: AuditStopsRequest;
  try {
    body = (await request.json()) as AuditStopsRequest;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const county: CountyKey = body.county === "fulton" ? "fulton" : "bronx";
  const stopIds = Array.isArray(body.stops)
    ? body.stops.filter((x): x is string => typeof x === "string" && /^\d{11}$/.test(x.trim())).map((s) => s.trim())
    : [];
  if (stopIds.length === 0) {
    return Response.json({ error: "At least one valid 11-digit tract GEOID is required." }, { status: 400 });
  }

  try {
    const [mapData, demographics] = await Promise.all([
      loadCountyMapData(county),
      fetchDemographics(county),
    ]);

    const tracts = mapData.tracts.features.map((f) => f.properties);
    const demoById = new Map(demographics.map((d) => [d.geo_id, d]));
    const tractById = new Map(tracts.map((t) => [t.geo_id, t]));

    // 1. High-need tracts: top 20% by uninsured rate (planner-side measure)
    const knownUnins = tracts
      .filter((t) => t.pct_uninsured !== null)
      .sort((a, b) => (b.pct_uninsured! - a.pct_uninsured!) || a.geo_id.localeCompare(b.geo_id));
    const needCount = Math.max(1, Math.round(knownUnins.length * HIGH_NEED_SHARE));
    const needIds = new Set(knownUnins.slice(0, needCount).map((t) => t.geo_id));

    // 2. Catchment tracts: within county CATCHMENT_KM straight-line of any stop
    const catchmentKm = CATCHMENT_KM[county];
    const stopCoords = stopIds
      .map((id) => tractById.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t && t.latitude !== null && t.longitude !== null));
    const reachIds = new Set<string>();
    for (const t of tracts) {
      if (t.latitude === null || t.longitude === null) continue;
      const inReach = stopCoords.some(
        (s) => haversineKm(t.latitude!, t.longitude!, s.latitude!, s.longitude!) <= catchmentKm,
      );
      if (inReach) reachIds.add(t.geo_id);
    }

    const total = (ids: Iterable<string>, col: keyof Omit<DemoRow, "geo_id">): number => {
      let sum = 0;
      for (const id of ids) {
        const d = demoById.get(id);
        if (d) sum += d[col];
      }
      return sum;
    };

    const everyoneIds = demographics.map((d) => d.geo_id);
    const needAndReach = [...needIds].filter((id) => reachIds.has(id));

    const countyPop = total(everyoneIds, "total_pop");
    const reachPop = total(reachIds, "total_pop");
    const needPop = total(needIds, "total_pop");
    const coveredPop = total(needAndReach, "total_pop");
    const overallCoverage = share(coveredPop, needPop);

    const groupDefs: Array<{ label: string; col: keyof Omit<DemoRow, "geo_id"> }> = [
      { label: "Black", col: "black_pop" },
      { label: "Hispanic or Latino", col: "hispanic_pop" },
      { label: "Asian", col: "asian_pop" },
      { label: "White", col: "white_pop" },
    ];

    const groups: AuditGroupRow[] = groupDefs.map(({ label, col }) => {
      const gNeed = total(needIds, col);
      const gCov = total(needAndReach, col);
      const shareNeed = share(gNeed, needPop);
      const shareCov = share(gCov, coveredPop);
      const representation =
        shareNeed && shareCov !== null ? Math.round((shareCov / shareNeed) * 1000) / 1000 : null;
      const judged = Boolean(shareNeed !== null && shareNeed >= GROUP_FLOOR);
      return {
        group: label,
        share_of_county: share(total(everyoneIds, col), countyPop),
        share_of_catchment: share(total(reachIds, col), reachPop),
        high_need_residents: gNeed,
        high_need_residents_reached: gCov,
        coverage: share(gCov, gNeed),
        share_of_high_need: shareNeed,
        share_of_reached: shareCov,
        representation,
        judged,
      };
    });

    const judgedRows = groups.filter((g) => g.judged && g.representation !== null);
    const worst =
      judgedRows.length > 0
        ? judgedRows.reduce((min, r) => (r.representation! < min.representation! ? r : min))
        : null;
    const breached = Boolean(worst && worst.representation !== null && worst.representation < MIN_REPRESENTATION);
    const verdict: "approve" | "revise" = breached ? "revise" : "approve";

    // Communication barriers near stops (planner-side SVI estimates)
    const weightedAvg = (ids: Set<string>, field: "pct_limited_english" | "pct_no_internet"): number | null => {
      let num = 0;
      let den = 0;
      for (const id of ids) {
        const t = tractById.get(id);
        const val = t?.[field];
        const pop = t?.total_pop;
        if (val !== null && val !== undefined && pop && pop > 0) {
          num += val * pop;
          den += pop;
        }
      }
      return den > 0 ? Math.round((num / den) * 10) / 10 : null;
    };

    const allTractIds = new Set(tracts.map((t) => t.geo_id));
    const communication = {
      pct_limited_english_near_stops: weightedAvg(reachIds, "pct_limited_english"),
      pct_limited_english_county: weightedAvg(allTractIds, "pct_limited_english"),
      pct_no_internet_near_stops: weightedAvg(reachIds, "pct_no_internet"),
      pct_no_internet_county: weightedAvg(allTractIds, "pct_no_internet"),
    };

    const rankingLabel = body.label?.trim() || "Operator Custom Selection";
    const summary = worst
      ? breached
        ? `Re-audit of "${rankingLabel}" flagged an equity shortfall: ${worst.group} residents of high-need tracts are reached at ${worst.representation!.toFixed(2)}× of their share of need (below the ${MIN_REPRESENTATION.toFixed(2)}× guide).`
        : `Re-audit of "${rankingLabel}" passed: every judged group meets the ${MIN_REPRESENTATION.toFixed(2)}× equity guide (lowest: ${worst.group} at ${worst.representation!.toFixed(2)}×). Reaches ${coveredPop.toLocaleString("en-US")} of ${needPop.toLocaleString("en-US")} high-need residents within ${catchmentKm} km.`
      : `Re-audit of "${rankingLabel}" completed across ${reachIds.size} catchment tracts (${reachPop.toLocaleString("en-US")} residents).`;

    const findings: AuditFinding[] = stopIds.map((geoid) => ({
      tract_geoid: geoid,
      severity: breached ? "fail" : "pass",
      detail: summary,
    }));

    const audit: AgentAudit = {
      verdict,
      findings,
      rankingLabel,
      summary,
      catchmentKm,
      catchmentResidents: reachPop,
      highNeedResidents: needPop,
      highNeedReached: coveredPop,
      overallCoverage,
      guideRule: `A group that is at least ${Math.round(GROUP_FLOOR * 100)}% of high-need residents should be reached at no less than ${MIN_REPRESENTATION} of its share of need.`,
      worstGroup: worst?.group ?? null,
      worstRepresentation: worst?.representation ?? null,
      breached,
      groups,
      communication,
      attempts: [
        {
          ranking_id: "operator_custom",
          label: rankingLabel,
          verdict: breached ? "reject" : "accept",
          finding: summary,
          worst_group: worst?.group ?? null,
          worst_representation: worst?.representation ?? null,
        },
      ],
      caveats: [
        "Audited live against isolated BigQuery table a4i_audit.tract_demographics (CDC/ATSDR SVI 2022, ACS 2018–2022).",
        `Catchment radius is ${catchmentKm} km straight-line from tract centroids, not street travel time.`,
      ],
    };

    return Response.json({ ok: true, audit });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("Custom stop equity audit failed:", err);
    return Response.json(
      { ok: false, error: `Could not run isolated BigQuery equity audit: ${detail}` },
      { status: 500 },
    );
  }
}
