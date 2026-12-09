"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PastPlan } from "@/lib/past-plans";
import type {
  AgentAudit,
  AgentPlan,
  ChatStreamEvent,
  ChoroplethMetric,
  CountyKey,
  MapDataResponse,
  ParkingSpot,
  PipelineStages,
  PlanStop,
  RankedLocation,
  StreetLineFeature,
  TractProperties,
} from "@/lib/map-types";

export type StreetFocusState = {
  day: number;
  geoid: string;
  center: [number, number];
  candidates: ParkingSpot[];
  streets: StreetLineFeature[];
  loading: boolean;
};

const IDLE_STAGES: PipelineStages = {
  planner: "idle",
  auditor: "idle",
  explainer: "idle",
};

/**
 * The approval belongs to the stops and their order. Parking details can
 * arrive later without undoing it; any change to the stops does.
 */
function stopsKey(plan: AgentPlan): string {
  return plan.stops.map((stop) => `${stop.saturday}:${stop.tract_geoid}`).join(",");
}

export function useClinicWorkspace() {
  const [county, setCounty] = useState<CountyKey>("bronx");
  const [metric, setMetric] = useState<ChoroplethMetric>("pct_uninsured");
  const [showSubways, setShowSubways] = useState(false);
  const [showClinics, setShowClinics] = useState(false);
  const [aerialView, setAerialView] = useState(false);


  const [mapData, setMapData] = useState<MapDataResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const [selectedTract, setSelectedTract] = useState<TractProperties | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ geoid: string; seq: number; zoom?: number } | null>(null);
  const [overviewSeq, setOverviewSeq] = useState(0);
  const [streetFocus, setStreetFocus] = useState<StreetFocusState | null>(null);
  const [droppingCustomPinDay, setDroppingCustomPinDay] = useState<number | null>(null);

  const [auditError, setAuditError] = useState<string | null>(null);
  const [stages, setStages] = useState<PipelineStages>(IDLE_STAGES);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [rankedLocations, setRankedLocations] = useState<RankedLocation[]>([]);
  const [audit, setAudit] = useState<AgentAudit | null>(null);
  const [auditStale, setAuditStale] = useState(false);
  const [auditingCustom, setAuditingCustom] = useState(false);

  const focusSeqRef = useRef(0);
  const fetchedParkingTractsRef = useRef(new Set<string>());

  const mapLoading = mapData?.county !== county && mapError === null;

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();

    fetch(`/api/map-data?county=${county}`, { signal: ctrl.signal })
      .then(async (res) => {
        const json = (await res.json()) as MapDataResponse;
        if (!active) return;
        setMapData(json);
        if (!res.ok || json.warning) {
          setMapError(json.warning ?? `BigQuery API returned ${res.status}`);
        } else {
          setMapError(null);
        }
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        setMapError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      active = false;
      ctrl.abort();
    };
  }, [county]);

  const [approvedStops, setApprovedStops] = useState<string | null>(null);
  const approved = plan !== null && approvedStops === stopsKey(plan);
  const approvePlan = useCallback(() => setApprovedStops(plan ? stopsKey(plan) : null), [plan]);

  const tractIndex = useMemo(() => {
    const idx = new Map<string, TractProperties>();
    for (const feat of mapData?.tracts.features ?? []) {
      idx.set(feat.properties.geo_id, feat.properties);
    }
    return idx;
  }, [mapData]);

  const switchCounty = useCallback(
    (next: CountyKey) => {
      if (next === county) return;
      setCounty(next);
      setMapError(null);
      setSelectedTract(null);
      setStreetFocus(null);
      setDroppingCustomPinDay(null);
      fetchedParkingTractsRef.current.clear();
      if (next === "fulton" && (metric === "ada_subway_gap_m" || metric === "pct_lack_transport")) {
        setMetric("km_to_safety_net");
      }
      setPlan(null);
      setRankedLocations([]);
      setAudit(null);
      setAuditStale(false);
      setAuditingCustom(false);
      setStages(IDLE_STAGES);
      setAuditError(null);
    },
    [county, metric],
  );

  const openPastPlan = useCallback(
    (past: PastPlan) => {
      switchCounty(past.county);
      setPlan(past.plan);
      setRankedLocations([]);
      setAudit(null);
      setAuditStale(false);
      setStages(IDLE_STAGES);
      setApprovedStops(past.status === "approved" ? stopsKey(past.plan) : null);
    },
    [switchCounty],
  );

  const beginRun = useCallback(() => {
    setAuditError(null);
    setStages({ planner: "running", auditor: "idle", explainer: "idle" });
  }, []);

  /**
   * Applies one event from the shared chat stream. The chat owns the
   * conversation; the workspace keeps the plan, the audit and the agent
   * stages that the map and the schedule draw.
   */
  const applyStreamEvent = useCallback((ev: ChatStreamEvent) => {
    if (ev.type === "stage") {
      setStages((prev) => ({ ...prev, [ev.agent]: ev.state }));
    } else if (ev.type === "plan") {
      setPlan((prev) => {
        const prevParkingByTract = new Map(
          (prev?.stops ?? [])
            .filter((s): s is PlanStop & { parking: ParkingSpot } => Boolean(s.parking))
            .map((s) => [s.tract_geoid, s.parking]),
        );
        return {
          ...ev.plan,
          stops: ev.plan.stops.map((s) => {
            const existingSpot = s.parking ?? prevParkingByTract.get(s.tract_geoid);
            return existingSpot ? { ...s, parking: existingSpot } : s;
          }),
        };
      });
      setAuditStale(false);
    } else if (ev.type === "ranked_locations") {
      setRankedLocations(ev.locations);
    } else if (ev.type === "audit") {
      setAudit(ev.audit);
      setAuditStale(false);
    } else if (ev.type === "done") {
      setStages((prev) => ({
        planner: prev.planner === "running" ? "done" : prev.planner,
        auditor: prev.auditor === "running" ? "done" : prev.auditor,
        explainer: prev.explainer === "running" ? "done" : prev.explainer,
      }));
    }
  }, []);

  // Automatically attach #1 recommended street-level curb spot to any newly planned stop
  useEffect(() => {
    const stops = plan?.stops ?? [];
    if (stops.length === 0) return;

    const missing = stops.filter(
      (s) => !s.parking && !fetchedParkingTractsRef.current.has(`${county}:${s.tract_geoid}`),
    );
    if (missing.length === 0) return;

    for (const s of missing) {
      const cacheKey = `${county}:${s.tract_geoid}`;
      fetchedParkingTractsRef.current.add(cacheKey);
      fetch(`/api/street-parking?county=${county}&geoid=${encodeURIComponent(s.tract_geoid)}`)
        .then((res) => res.json() as Promise<{ candidates?: ParkingSpot[] }>)
        .then((json) => {
          const topSpot = json.candidates?.[0];
          if (!topSpot) return;
          setPlan((prev) => {
            if (!prev) return prev;
            let changed = false;
            const nextStops = prev.stops.map((item) => {
              if (item.tract_geoid === s.tract_geoid && !item.parking) {
                changed = true;
                return { ...item, parking: topSpot };
              }
              return item;
            });
            return changed ? { ...prev, stops: nextStops } : prev;
          });
        })
        .catch(() => {
          fetchedParkingTractsRef.current.delete(cacheKey);
        });
    }
  }, [county, plan]);

  const openStreetDrilldown = useCallback(
    async (day: number, geoid: string) => {
      const tract = tractIndex.get(geoid);
      const center: [number, number] =
        tract && tract.latitude !== null && tract.longitude !== null
          ? [tract.latitude, tract.longitude]
          : mapData?.center ?? [40.8448, -73.835];

      setSelectedTract(null);
      setDroppingCustomPinDay(null);
      setStreetFocus({
        day,
        geoid,
        center,
        candidates: [],
        streets: [],
        loading: true,
      });
      focusSeqRef.current += 1;
      setFocusRequest({ geoid, seq: focusSeqRef.current, zoom: 17 });

      try {
        const res = await fetch(
          `/api/street-parking?county=${county}&geoid=${encodeURIComponent(geoid)}`,
        );
        const json = (await res.json()) as {
          center?: [number, number];
          candidates?: ParkingSpot[];
          streets?: { features?: StreetLineFeature[] };
        };
        const candidates = json.candidates ?? [];
        const streets = json.streets?.features ?? [];
        setStreetFocus((prev) =>
          prev && prev.day === day && prev.geoid === geoid
            ? {
                day,
                geoid,
                center: json.center ?? center,
                candidates,
                streets,
                loading: false,
              }
            : prev,
        );
        if (candidates[0]) {
          setPlan((prev) => {
            if (!prev) return prev;
            const nextStops = prev.stops.map((s) =>
              s.saturday === day && s.tract_geoid === geoid && !s.parking
                ? { ...s, parking: candidates[0] }
                : s,
            );
            return { ...prev, stops: nextStops };
          });
        }
      } catch {
        setStreetFocus((prev) => (prev ? { ...prev, loading: false } : null));
      }
    },
    [county, mapData?.center, tractIndex],
  );

  const closeStreetDrilldown = useCallback(() => {
    setStreetFocus(null);
    setDroppingCustomPinDay(null);
    setOverviewSeq((s) => s + 1);
  }, []);

  const selectParkingForDay = useCallback((day: number, spot: ParkingSpot) => {
    setDroppingCustomPinDay(null);
    setPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stops: prev.stops.map((s) => (s.saturday === day ? { ...s, parking: spot } : s)),
      };
    });
  }, []);

  const dropCustomCurbPin = useCallback(
    async (day: number, lat: number, lon: number) => {
      setDroppingCustomPinDay(null);
      try {
        const res = await fetch("/api/street-parking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ county, lat, lon }),
        });
        const json = (await res.json()) as { ok?: boolean; spot?: ParkingSpot };
        if (res.ok && json.ok && json.spot) {
          const snapped = json.spot;
          setPlan((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              stops: prev.stops.map((s) => (s.saturday === day ? { ...s, parking: snapped } : s)),
            };
          });
          setStreetFocus((prev) =>
            prev && prev.day === day
              ? {
                  ...prev,
                  candidates: [snapped, ...prev.candidates.filter((c) => c.id !== snapped.id)],
                }
              : prev,
          );
        }
      } catch {
        // Non-fatal
      }
    },
    [county],
  );

  const focusStop = useCallback(
    (geoid: string) => {
      focusSeqRef.current += 1;
      setFocusRequest({ geoid, seq: focusSeqRef.current });
      const match = tractIndex.get(geoid);
      if (match) {
        setSelectedTract(match);
      }
    },
    [tractIndex],
  );

  const assignTractToDay = useCallback(
    (day: number, tract: TractProperties) => {
      if (day < 1 || day > 4) return;
      const countyFips = county === "fulton" ? "13121" : "36005";
      const label = tract.neighborhood || tract.tract_name || `Census Tract ${tract.geo_id}`;
      const metrics: string[] = [];
      if (tract.pct_uninsured !== null) metrics.push(`${tract.pct_uninsured.toFixed(1)}% uninsured`);
      if (tract.pct_mobility_difficulty !== null) {
        metrics.push(`${tract.pct_mobility_difficulty.toFixed(1)}% mobility difficulty`);
      }
      if (tract.km_to_safety_net !== null) {
        metrics.push(`${tract.km_to_safety_net.toFixed(2)} km to safety-net clinic`);
      }
      const reason = `Selected by operator for Day ${day} (${label})${metrics.length ? ` — ${metrics.join(", ")}.` : "."}`;

      setPlan((prev) => {
        const existing = (prev?.stops ?? []).filter(
          (s) => s.saturday !== day && s.tract_geoid !== tract.geo_id,
        );
        const nextStop: PlanStop = {
          saturday: day,
          tract_geoid: tract.geo_id,
          reason,
          resolution: "tract",
        };
        const merged = [...existing, nextStop].sort((a, b) => a.saturday - b.saturday);
        return {
          status: "planned",
          county_fips: prev?.county_fips ?? countyFips,
          stops: merged,
          problem: null,
        };
      });
      setAuditStale(true);
    },
    [county],
  );

  const swapAlternateIntoDay = useCallback(
    (day: number, alt: RankedLocation) => {
      if (day < 1 || day > 4) return;
      const countyFips = county === "fulton" ? "13121" : "36005";
      setPlan((prev) => {
        const existing = (prev?.stops ?? []).filter(
          (s) => s.saturday !== day && s.tract_geoid !== alt.tract_geoid,
        );
        const nextStop: PlanStop = {
          saturday: day,
          tract_geoid: alt.tract_geoid,
          reason: alt.reason || `Swapped alternate #${alt.position} into Day ${day}.`,
          resolution: "tract",
        };
        const merged = [...existing, nextStop].sort((a, b) => a.saturday - b.saturday);
        return {
          status: "planned",
          county_fips: prev?.county_fips ?? countyFips,
          stops: merged,
          problem: null,
        };
      });
      setAuditStale(true);
    },
    [county],
  );

  const reAuditCustomStops = useCallback(async () => {
    const stops = plan?.stops ?? [];
    if (stops.length === 0 || auditingCustom) return;
    setAuditingCustom(true);
    setAuditError(null);
    setStages((prev) => ({ ...prev, auditor: "running" }));
    try {
      const res = await fetch("/api/audit-stops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          county,
          stops: stops.map((s) => s.tract_geoid),
          label: `Operator Custom Selection (${stops.length} stops)`,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; audit?: AgentAudit; error?: string };
      if (!res.ok || !json.ok || !json.audit) {
        throw new Error(json.error ?? `Re-audit failed (${res.status})`);
      }
      setAudit(json.audit);
      setAuditStale(false);
      setStages((prev) => ({
        ...prev,
        auditor: json.audit!.verdict === "revise" ? "revise" : "done",
      }));
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : String(err));
      setStages((prev) => ({ ...prev, auditor: "idle" }));
    } finally {
      setAuditingCustom(false);
    }
  }, [auditingCustom, county, plan]);

  const swapStopDays = useCallback((dayA: number, dayB: number) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const nextStops = prev.stops
        .map((s) => {
          if (s.saturday === dayA) return { ...s, saturday: dayB };
          if (s.saturday === dayB) return { ...s, saturday: dayA };
          return s;
        })
        .sort((a, b) => a.saturday - b.saturday);
      return { ...prev, stops: nextStops };
    });
  }, []);

  const removeStopForDay = useCallback((day: number) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const remaining = prev.stops.filter((s) => s.saturday !== day);
      if (remaining.length === 0) return null;
      return { ...prev, stops: remaining };
    });
    setAuditStale(true);
  }, []);

  const applyDayOrder = useCallback((order: number[]) => {
    setPlan((prev) => {
      if (!prev || prev.stops.length === 0) return prev;
      const byOriginalDay = new Map(prev.stops.map((s) => [s.saturday, s]));
      const reordered: PlanStop[] = [];
      order.forEach((origSat, idx) => {
        const found = byOriginalDay.get(origSat);
        if (found) {
          reordered.push({ ...found, saturday: idx + 1 });
        }
      });
      if (reordered.length === 0) return prev;
      return { ...prev, stops: reordered };
    });
  }, []);

  const reset = useCallback(() => {
    setPlan(null);
    setRankedLocations([]);
    setAudit(null);
    setAuditStale(false);
    setAuditingCustom(false);
    setStreetFocus(null);
    setDroppingCustomPinDay(null);
    fetchedParkingTractsRef.current.clear();
    setStages(IDLE_STAGES);
    setAuditError(null);
  }, []);

  const countyLabel =
    mapData?.countyName ?? (county === "bronx" ? "The Bronx, NY" : "Fulton County, GA");

  return {
    county,
    countyLabel,
    switchCounty,
    metric,
    setMetric,
    showSubways,
    setShowSubways,
    showClinics,
    setShowClinics,
    aerialView,
    setAerialView,
    mapData,
    mapLoading,
    mapError,
    tractIndex,
    selectedTract,
    setSelectedTract,
    focusRequest,
    overviewSeq,
    focusStop,
    streetFocus,
    openStreetDrilldown,
    closeStreetDrilldown,
    selectParkingForDay,
    droppingCustomPinDay,
    setDroppingCustomPinDay,
    dropCustomCurbPin,
    assignTractToDay,
    swapAlternateIntoDay,
    swapStopDays,
    removeStopForDay,
    applyDayOrder,
    reAuditCustomStops,
    stages,
    plan,
    rankedLocations,
    audit,
    auditStale,
    auditingCustom,
    reset,
    approved,
    approvePlan,
    openPastPlan,
    beginRun,
    applyStreamEvent,
    auditError,
  };
}

export type ClinicWorkspaceState = ReturnType<typeof useClinicWorkspace>;
