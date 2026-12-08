"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatSuccess } from "@/lib/chat-types";
import type {
  AgentAudit,
  AgentPlan,
  BilingualFlyer,
  ChatStreamEvent,
  ChoroplethMetric,
  CountyKey,
  MapDataResponse,
  ParkingSpot,
  PipelineStages,
  PlanStop,
  RankedLocation,
  StreamTurn,
  StreetLineFeature,
  TractProperties,
  VanKitId,
} from "@/lib/map-types";
import {
  buildMissionPrompt,
  DEFAULT_VAN_KITS,
  recommendedMetricForKits,
} from "@/lib/van-toolkits";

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

export function useClinicWorkspace() {
  const [county, setCounty] = useState<CountyKey>("bronx");
  const [metric, setMetric] = useState<ChoroplethMetric>("pct_uninsured");
  const [showSubways, setShowSubways] = useState(false);
  const [showClinics, setShowClinics] = useState(false);
  const [aerialView, setAerialView] = useState(false);

  const [selectedKits, setSelectedKits] = useState<VanKitId[]>(DEFAULT_VAN_KITS);
  const [customTools, setCustomTools] = useState("");
  const [missionBriefingOpen, setMissionBriefingOpen] = useState(true);
  const [walkthroughBannerOpen, setWalkthroughBannerOpen] = useState(false);

  const [mapData, setMapData] = useState<MapDataResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const [selectedTract, setSelectedTract] = useState<TractProperties | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ geoid: string; seq: number; zoom?: number } | null>(null);
  const [overviewSeq, setOverviewSeq] = useState(0);
  const [streetFocus, setStreetFocus] = useState<StreetFocusState | null>(null);
  const [droppingCustomPinDay, setDroppingCustomPinDay] = useState<number | null>(null);

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<"agent" | "mock" | null>(null);
  const [pending, setPending] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [stages, setStages] = useState<PipelineStages>(IDLE_STAGES);
  const [turns, setTurns] = useState<StreamTurn[]>([]);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [rankedLocations, setRankedLocations] = useState<RankedLocation[]>([]);
  const [audit, setAudit] = useState<AgentAudit | null>(null);
  const [auditStale, setAuditStale] = useState(false);
  const [auditingCustom, setAuditingCustom] = useState(false);
  const [flyer, setFlyer] = useState<BilingualFlyer | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const countyRef = useRef<CountyKey>("bronx");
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

  const tractIndex = useMemo(() => {
    const idx = new Map<string, TractProperties>();
    for (const feat of mapData?.tracts.features ?? []) {
      idx.set(feat.properties.geo_id, feat.properties);
    }
    return idx;
  }, [mapData]);

  const switchCounty = useCallback(
    (next: CountyKey) => {
      if (next === countyRef.current) return;
      countyRef.current = next;
      abortRef.current?.abort();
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
      setFlyer(null);
      setTurns([]);
      setStages(IDLE_STAGES);
      setSessionId(undefined);
      setSource(null);
      setStreamError(null);
      setPending(false);
    },
    [metric],
  );

  const sendPrompt = useCallback(
    async (message: string, onPlanOrAudit?: () => void) => {
      const trimmed = message.trim();
      if (!trimmed || pending) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setPending(true);
      setStreamError(null);
      setStages({ planner: "running", auditor: "idle", explainer: "idle" });
      setTurns((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, author: "you", text: trimmed, toolCalls: [] },
      ]);

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, message: trimmed, county }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`Stream request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEvent = (ev: ChatStreamEvent) => {
          if (ev.type === "meta") {
            setSessionId(ev.sessionId);
            setSource(ev.source);
          } else if (ev.type === "stage") {
            setStages((prev) => ({ ...prev, [ev.agent]: ev.state }));
          } else if (ev.type === "turn") {
            setTurns((prev) => [...prev, ev.turn]);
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
            onPlanOrAudit?.();
          } else if (ev.type === "ranked_locations") {
            setRankedLocations(ev.locations);
          } else if (ev.type === "audit") {
            setAudit(ev.audit);
            setAuditStale(false);
            onPlanOrAudit?.();
          } else if (ev.type === "explanation") {
            setFlyer(ev.flyer);
          } else if (ev.type === "error") {
            setStreamError(ev.message);
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const dataLines = frame
              .split(/\r?\n/)
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim());
            if (dataLines.length > 0) {
              try {
                handleEvent(JSON.parse(dataLines.join("\n")) as ChatStreamEvent);
              } catch {
                // Ignore malformed partial frame
              }
            }
          }
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setStreamError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setPending(false);
      }
    },
    [county, pending, sessionId],
  );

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
    setStreamError(null);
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
      setStreamError(err instanceof Error ? err.message : String(err));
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

  const syncPlanFromChat = useCallback((stops: PlanStop[], targetCounty: CountyKey) => {
    if (stops.length === 0) return;
    const fips = targetCounty === "fulton" ? "13121" : "36005";
    setPlan({
      status: "planned",
      county_fips: fips,
      stops: stops.slice(0, 4).sort((a, b) => a.saturday - b.saturday),
      problem: null,
    });
  }, []);

  const syncFromChatStreamEvent = useCallback(
    (ev: ChatStreamEvent, targetCounty: CountyKey) => {
      if (targetCounty !== countyRef.current) {
        switchCounty(targetCounty);
      }
      if (ev.type === "meta") {
        setSessionId(ev.sessionId);
        setSource(ev.source);
      } else if (ev.type === "stage") {
        setStages((prev) => ({ ...prev, [ev.agent]: ev.state }));
      } else if (ev.type === "plan") {
        setPlan(ev.plan);
        setAuditStale(false);
      } else if (ev.type === "ranked_locations") {
        setRankedLocations(ev.locations);
      } else if (ev.type === "audit") {
        setAudit(ev.audit);
        setAuditStale(false);
      } else if (ev.type === "explanation") {
        setFlyer(ev.flyer);
      } else if (ev.type === "error") {
        setStages(IDLE_STAGES);
      }
    },
    [switchCounty],
  );

  const syncFromChatReply = useCallback(
    (reply: ChatSuccess, targetCounty: CountyKey) => {
      if (targetCounty !== countyRef.current) {
        switchCounty(targetCounty);
      }
      if (reply.sessionId) {
        setSessionId(reply.sessionId);
      }
      if (reply.source) {
        setSource(reply.source);
      }
      if (reply.plan) {
        setPlan(reply.plan);
        setAuditStale(false);
      }
      if (reply.rankedLocations && reply.rankedLocations.length > 0) {
        setRankedLocations(reply.rankedLocations);
      }
      if (reply.audit) {
        setAudit(reply.audit);
        setAuditStale(false);
      }
      if (reply.flyer) {
        setFlyer(reply.flyer);
      }
      if (reply.turns.length > 0) {
        setTurns(
          reply.turns.map((t) => ({
            id: t.id,
            author: t.author,
            text: t.text,
            toolCalls: t.toolCalls.map((c) => ({ name: c.name, args: c.args ?? {} })),
          })),
        );
      }
    },
    [switchCounty],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setSessionId(undefined);
    setSource(null);
    setPlan(null);
    setRankedLocations([]);
    setAudit(null);
    setAuditStale(false);
    setAuditingCustom(false);
    setFlyer(null);
    setStreetFocus(null);
    setDroppingCustomPinDay(null);
    fetchedParkingTractsRef.current.clear();
    setTurns([]);
    setStages(IDLE_STAGES);
    setStreamError(null);
    setPending(false);
  }, []);

  const toggleVanKit = useCallback((kitId: VanKitId) => {
    setSelectedKits((prev) => {
      if (prev.includes(kitId)) {
        return prev.length > 1 ? prev.filter((id) => id !== kitId) : prev;
      }
      return [...prev, kitId];
    });
  }, []);

  const missionPrompt = useMemo(
    () => buildMissionPrompt(county, selectedKits, customTools),
    [county, customTools, selectedKits],
  );

  const launchMission = useCallback(() => {
    const nextMetric = recommendedMetricForKits(selectedKits, county);
    setMetric(nextMetric);
    setSelectedTract(null);
    setStreetFocus(null);
    setDroppingCustomPinDay(null);
    setMissionBriefingOpen(false);
    setWalkthroughBannerOpen(true);
    void sendPrompt(buildMissionPrompt(county, selectedKits, customTools));
  }, [county, customTools, selectedKits, sendPrompt]);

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
    selectedKits,
    toggleVanKit,
    customTools,
    setCustomTools,
    missionPrompt,
    missionBriefingOpen,
    setMissionBriefingOpen,
    walkthroughBannerOpen,
    setWalkthroughBannerOpen,
    launchMission,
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
    syncPlanFromChat,
    syncFromChatStreamEvent,
    syncFromChatReply,
    reAuditCustomStops,
    sessionId,
    source,
    pending,
    streamError,
    stages,
    turns,
    plan,
    rankedLocations,
    audit,
    auditStale,
    auditingCustom,
    flyer,
    sendPrompt,
    reset,
  };
}

export type ClinicWorkspaceState = ReturnType<typeof useClinicWorkspace>;
