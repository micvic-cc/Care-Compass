"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentAudit,
  AgentPlan,
  BilingualFlyer,
  ChatStreamEvent,
  ChoroplethMetric,
  CountyKey,
  MapDataResponse,
  PipelineStages,
  StreamTurn,
  TractProperties,
} from "@/lib/map-types";

const IDLE_STAGES: PipelineStages = {
  planner: "idle",
  auditor: "idle",
  explainer: "idle",
};

export function useClinicWorkspace() {
  const [county, setCounty] = useState<CountyKey>("bronx");
  const [metric, setMetric] = useState<ChoroplethMetric>("pct_uninsured");
  const [showSubways, setShowSubways] = useState(true);
  const [showClinics, setShowClinics] = useState(true);

  const [mapData, setMapData] = useState<MapDataResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const [selectedTract, setSelectedTract] = useState<TractProperties | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ geoid: string; seq: number } | null>(null);

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<"agent" | "mock" | null>(null);
  const [pending, setPending] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [stages, setStages] = useState<PipelineStages>(IDLE_STAGES);
  const [turns, setTurns] = useState<StreamTurn[]>([]);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [audit, setAudit] = useState<AgentAudit | null>(null);
  const [flyer, setFlyer] = useState<BilingualFlyer | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const focusSeqRef = useRef(0);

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
      if (next === county) return;
      abortRef.current?.abort();
      setCounty(next);
      setMapError(null);
      setSelectedTract(null);
      if (next === "fulton" && (metric === "ada_subway_gap_m" || metric === "pct_lack_transport")) {
        setMetric("km_to_safety_net");
      }
      setPlan(null);
      setAudit(null);
      setFlyer(null);
      setTurns([]);
      setStages(IDLE_STAGES);
      setSessionId(undefined);
      setSource(null);
      setStreamError(null);
      setPending(false);
    },
    [county, metric],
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
            setPlan(ev.plan);
            onPlanOrAudit?.();
          } else if (ev.type === "audit") {
            setAudit(ev.audit);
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

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setSessionId(undefined);
    setSource(null);
    setPlan(null);
    setAudit(null);
    setFlyer(null);
    setTurns([]);
    setStages(IDLE_STAGES);
    setStreamError(null);
    setPending(false);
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
    mapData,
    mapLoading,
    mapError,
    tractIndex,
    selectedTract,
    setSelectedTract,
    focusRequest,
    focusStop,
    sessionId,
    source,
    pending,
    streamError,
    stages,
    turns,
    plan,
    audit,
    flyer,
    sendPrompt,
    reset,
  };
}

export type ClinicWorkspaceState = ReturnType<typeof useClinicWorkspace>;
