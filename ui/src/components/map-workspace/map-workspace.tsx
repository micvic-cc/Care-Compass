"use client";

import dynamic from "next/dynamic";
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
import { AgentDrawer, type DrawerTab } from "./agent-drawer";
import { METRIC_ORDER, METRIC_SPECS } from "./metric-config";
import { TractInspector } from "./tract-inspector";
import styles from "./map-workspace.module.css";

const LeafletMap = dynamic(
  () => import("./leaflet-map").then((mod) => mod.LeafletMap),
  { ssr: false },
);

type MapWorkspaceProps = {
  requestedDrawerTab?: DrawerTab | null;
};

const IDLE_STAGES: PipelineStages = {
  planner: "idle",
  auditor: "idle",
  explainer: "idle",
};

export function MapWorkspace({ requestedDrawerTab = null }: MapWorkspaceProps) {
  const [county, setCounty] = useState<CountyKey>("bronx");
  const [metric, setMetric] = useState<ChoroplethMetric>("pct_uninsured");
  const [showSubways, setShowSubways] = useState(true);
  const [showClinics, setShowClinics] = useState(true);

  const [mapData, setMapData] = useState<MapDataResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(requestedDrawerTab ?? "chat");
  const [prevRequestedTab, setPrevRequestedTab] = useState<DrawerTab | null>(requestedDrawerTab);
  if (requestedDrawerTab !== prevRequestedTab) {
    setPrevRequestedTab(requestedDrawerTab);
    if (requestedDrawerTab) {
      setDrawerOpen(true);
      setDrawerTab(requestedDrawerTab);
    }
  }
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

  // Fetch live BigQuery county map data on county switch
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

  function handleCountySwitch(next: CountyKey) {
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
  }

  const sendPrompt = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed || pending) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setDrawerOpen(true);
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
            setDrawerTab("plan");
          } else if (ev.type === "audit") {
            setAudit(ev.audit);
            setDrawerTab("plan");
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

  function handleFocusStop(geoid: string) {
    focusSeqRef.current += 1;
    setFocusRequest({ geoid, seq: focusSeqRef.current });
    const match = tractIndex.get(geoid);
    if (match) {
      setSelectedTract(match);
    }
  }

  function handleAskAboutTract(tract: TractProperties, isPlanned: boolean) {
    const label = tract.neighborhood || tract.tract_name || `tract ${tract.geo_id}`;
    const question = isPlanned
      ? `Inspect Saturday stop ${tract.geo_id} (${label}) in ${mapData?.countyName ?? county}: review its numbers, audit findings, and clinic hours.`
      : `Why wasn't census tract ${tract.geo_id} (${label}) in ${mapData?.countyName ?? county} picked for this month's 4 Saturdays, and how should we explain that to residents?`;
    setDrawerOpen(true);
    setDrawerTab("chat");
    void sendPrompt(question);
  }

  function handleReset() {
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
    setDrawerTab("chat");
  }

  const activeMetricSpec = METRIC_SPECS[metric];
  const countyLabel = mapData?.countyName ?? (county === "bronx" ? "The Bronx, NY" : "Fulton County, GA");

  return (
    <div className={styles.workspace}>
      {/* Full-bleed Leaflet Canvas */}
      <LeafletMap
        data={mapData}
        metric={metric}
        showSubways={showSubways && county === "bronx"}
        showClinics={showClinics}
        plan={plan}
        audit={audit}
        selectedTractId={selectedTract?.geo_id ?? null}
        focusRequest={focusRequest}
        onSelectTract={(props) => setSelectedTract(props)}
      />

      {/* Top Floating Controls */}
      <div className={styles.topControls}>
        <div className={styles.controlGroup}>
          <div className={styles.countySwitch} role="group" aria-label="Select county">
            <button
              type="button"
              className={`${styles.countyBtn} ${county === "bronx" ? styles.countyBtnActive : ""}`}
              onClick={() => handleCountySwitch("bronx")}
            >
              The Bronx, NY
            </button>
            <button
              type="button"
              className={`${styles.countyBtn} ${county === "fulton" ? styles.countyBtnActive : ""}`}
              onClick={() => handleCountySwitch("fulton")}
            >
              Fulton, GA
            </button>
          </div>

          <select
            className={styles.metricSelect}
            aria-label="Choropleth metric"
            value={metric}
            onChange={(e) => setMetric(e.target.value as ChoroplethMetric)}
          >
            {METRIC_ORDER.map((key) => {
              const spec = METRIC_SPECS[key];
              const disabled = Boolean(spec.bronxOnly && county !== "bronx");
              return (
                <option key={key} value={key} disabled={disabled}>
                  {spec.label}
                  {disabled ? " (Bronx only)" : ""}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            className={`${styles.layerToggle} ${showSubways && county === "bronx" ? styles.layerToggleActive : ""}`}
            disabled={county !== "bronx"}
            onClick={() => setShowSubways((v) => !v)}
            title="Toggle Bronx ADA vs. non-ADA subway stations"
          >
            <span className={styles.dotSwatch} style={{ background: "#15803d" }} />
            Subways (ADA)
          </button>

          <button
            type="button"
            className={`${styles.layerToggle} ${showClinics ? styles.layerToggleActive : ""}`}
            onClick={() => setShowClinics((v) => !v)}
            title="Toggle federal FQHCs, HRSA Health Centers, and Hospitals"
          >
            <span className={styles.dotSwatch} style={{ background: "#0284c7" }} />
            Care Sites
          </button>
        </div>

        {!drawerOpen && (
          <button type="button" className={styles.drawerToggleBtn} onClick={() => setDrawerOpen(true)}>
            Open Agents &amp; Audit
          </button>
        )}
      </div>

      {/* Live BigQuery load status */}
      {mapLoading && <div className={styles.mapStatusPill}>Loading live BigQuery tracts for {countyLabel}…</div>}
      {!mapLoading && mapError && (
        <div className={styles.mapStatusPill} style={{ borderColor: "#dc2626", color: "#991b1b" }}>
          {mapError}
        </div>
      )}

      {/* Bottom-left Stack: Tract Inspector + Resolution-Aware Legend */}
      <div className={styles.bottomLeft}>
        {selectedTract && (
          <TractInspector
            tract={selectedTract}
            plan={plan}
            audit={audit}
            pending={pending}
            onClose={() => setSelectedTract(null)}
            onAskAboutTract={handleAskAboutTract}
          />
        )}

        <section className={styles.legendCard} aria-label="Map legend and spatial scale">
          <div className={styles.legendHeader}>
            <span className={styles.microLabel}>{activeMetricSpec.label}</span>
            <span className={styles.microLabel}>
              {mapData?.tracts.features.length ?? 0} tracts · {mapData?.source === "bigquery" ? "Live BQ" : "Offline"}
            </span>
          </div>
          <div className={styles.legendRamp}>
            {activeMetricSpec.colors.map((hex) => (
              <span key={hex} style={{ background: hex }} />
            ))}
          </div>
          <div className={styles.legendTicks}>
            <span>&lt;{activeMetricSpec.breaks[0]}{activeMetricSpec.unit}</span>
            <span>{activeMetricSpec.breaks[2]}{activeMetricSpec.unit}</span>
            <span>&ge;{activeMetricSpec.breaks[4]}{activeMetricSpec.unit}</span>
          </div>
          <p className={styles.legendNote}>
            <strong>Scale:</strong> {activeMetricSpec.scaleTag}
          </p>
          {activeMetricSpec.scaleWarning && (
            <div className={styles.trapBanner}>{activeMetricSpec.scaleWarning}</div>
          )}
        </section>
      </div>

      {/* Collapsible Floating 3-Agent Drawer */}
      {drawerOpen && (
        <AgentDrawer
          county={county}
          countyName={countyLabel}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          onClose={() => setDrawerOpen(false)}
          stages={stages}
          source={source}
          pending={pending}
          error={streamError}
          turns={turns}
          plan={plan}
          audit={audit}
          flyer={flyer}
          caveats={mapData?.caveats ?? null}
          tractIndex={tractIndex}
          selectedTractId={selectedTract?.geo_id ?? null}
          onFocusStop={handleFocusStop}
          onSendPrompt={sendPrompt}
          onReset={handleReset}
        />
      )}
    </div>
  );
}
