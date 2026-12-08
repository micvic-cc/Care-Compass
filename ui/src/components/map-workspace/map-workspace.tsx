"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import type { ChoroplethMetric, TractProperties } from "@/lib/map-types";
import { AgentDrawer, type DrawerTab } from "./agent-drawer";
import { METRIC_ORDER, METRIC_SPECS } from "./metric-config";
import { TractInspector } from "./tract-inspector";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";
import styles from "./map-workspace.module.css";

const LeafletMap = dynamic(
  () => import("./leaflet-map").then((mod) => mod.LeafletMap),
  { ssr: false },
);

const DESKTOP_QUERY = "(min-width: 900px)";

function subscribeDesktop(onChange: () => void): () => void {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

type MapWorkspaceProps = {
  ws: ClinicWorkspaceState;
};

export function MapWorkspace({ ws }: MapWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const [drawerOverride, setDrawerOverride] = useState<boolean | null>(null);
  const [legendOverride, setLegendOverride] = useState<boolean | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("chat");

  const drawerOpen = drawerOverride ?? isDesktop;
  const legendOpen = legendOverride ?? isDesktop;

  function setDrawerOpen(next: boolean) {
    setDrawerOverride(next);
  }

  function handleSendPrompt(message: string) {
    setDrawerOpen(true);
    void ws.sendPrompt(message, () => setDrawerTab("plan"));
  }

  function handleViewStopInPlan() {
    setDrawerOpen(true);
    setDrawerTab("plan");
  }

  function handleFocusStop(geoid: string) {
    ws.focusStop(geoid);
    if (!isDesktop) {
      setDrawerOpen(false);
    }
  }

  function handleReplanAroundTract(tract: TractProperties) {
    const label = tract.neighborhood || tract.tract_name || `tract ${tract.geo_id}`;
    const prompt = `Plan 4 Saturday mobile clinic stops in ${ws.countyLabel} and evaluate whether census tract ${tract.geo_id} (${label}) belongs in the schedule.`;
    setDrawerOpen(true);
    setDrawerTab("chat");
    void ws.sendPrompt(prompt, () => setDrawerTab("plan"));
  }

  function handleReset() {
    ws.reset();
    setDrawerTab("chat");
  }

  const activeMetricSpec = METRIC_SPECS[ws.metric];
  const showLegendCard = legendOpen && (isDesktop || !ws.selectedTract);

  const mobileFabLabel = ws.pending
    ? "Agents working…"
    : ws.plan && ws.plan.stops.length > 0
      ? `${ws.plan.stops.length} Stops · ${
          ws.audit ? (ws.audit.verdict === "approve" ? "Approved" : "Revise") : "Plan"
        }`
      : "Agents & Plan";

  return (
    <div className={styles.workspace}>
      {/* Full-bleed Leaflet Canvas */}
      <LeafletMap
        data={ws.mapData}
        metric={ws.metric}
        showSubways={ws.showSubways && ws.county === "bronx"}
        showClinics={ws.showClinics}
        plan={ws.plan}
        audit={ws.audit}
        selectedTractId={ws.selectedTract?.geo_id ?? null}
        focusRequest={ws.focusRequest}
        onSelectTract={(props) => {
          ws.setSelectedTract(props);
          if (!isDesktop) {
            setDrawerOpen(false);
          }
        }}
      />

      {/* Top Floating Controls */}
      <div className={styles.topControls}>
        <div className={styles.controlGroup}>
          <div className={styles.primaryControlRow}>
            <div className={styles.countySwitch} role="group" aria-label="Select county">
              <button
                type="button"
                className={`${styles.countyBtn} ${ws.county === "bronx" ? styles.countyBtnActive : ""}`}
                onClick={() => ws.switchCounty("bronx")}
              >
                <span className={styles.fullLabel}>The Bronx, NY</span>
                <span className={styles.shortLabel}>Bronx</span>
              </button>
              <button
                type="button"
                className={`${styles.countyBtn} ${ws.county === "fulton" ? styles.countyBtnActive : ""}`}
                onClick={() => ws.switchCounty("fulton")}
              >
                <span className={styles.fullLabel}>Fulton, GA</span>
                <span className={styles.shortLabel}>Fulton</span>
              </button>
            </div>

            <select
              className={styles.metricSelect}
              aria-label="Choropleth metric"
              value={ws.metric}
              onChange={(e) => ws.setMetric(e.target.value as ChoroplethMetric)}
            >
              {METRIC_ORDER.map((key) => {
                const spec = METRIC_SPECS[key];
                const disabled = Boolean(spec.bronxOnly && ws.county !== "bronx");
                return (
                  <option key={key} value={key} disabled={disabled}>
                    {spec.label}
                    {disabled ? " (Bronx only)" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div className={styles.layerChipStrip}>
            <button
              type="button"
              className={`${styles.layerToggle} ${
                ws.showSubways && ws.county === "bronx" ? styles.layerToggleActive : ""
              }`}
              disabled={ws.county !== "bronx"}
              onClick={() => ws.setShowSubways((v) => !v)}
              title="Toggle Bronx ADA vs. non-ADA subway stations"
            >
              <span className={styles.dotSwatch} style={{ background: "#15803d" }} />
              Subways (ADA)
            </button>

            <button
              type="button"
              className={`${styles.layerToggle} ${ws.showClinics ? styles.layerToggleActive : ""}`}
              onClick={() => ws.setShowClinics((v) => !v)}
              title="Toggle federal FQHCs, HRSA Health Centers, and Hospitals"
            >
              <span className={styles.dotSwatch} style={{ background: "#0284c7" }} />
              Care Sites
            </button>

            <button
              type="button"
              className={`${styles.layerToggle} ${styles.mobileLegendBtn} ${
                legendOpen ? styles.layerToggleActive : ""
              }`}
              aria-pressed={legendOpen}
              onClick={() => setLegendOverride(!legendOpen)}
            >
              Legend
            </button>
          </div>
        </div>

        {!drawerOpen && (
          <button
            type="button"
            className={`${styles.drawerToggleBtn} ${styles.desktopDrawerBtn}`}
            onClick={() => setDrawerOpen(true)}
          >
            Open Agents &amp; Audit
          </button>
        )}
      </div>

      {/* Live BigQuery load status */}
      {ws.mapLoading && (
        <div className={styles.mapStatusPill}>Loading live BigQuery tracts for {ws.countyLabel}…</div>
      )}
      {!ws.mapLoading && ws.mapError && (
        <div className={styles.mapStatusPill} style={{ borderColor: "#dc2626", color: "#991b1b" }}>
          {ws.mapError}
        </div>
      )}

      {/* Mobile Floating Bottom-Right FAB to open the 3-Agent Sheet */}
      {!drawerOpen && !ws.selectedTract && (
        <button
          type="button"
          className={styles.mobileFab}
          onClick={() => setDrawerOpen(true)}
        >
          <span
            className={`${styles.mobileFabDot} ${
              ws.pending
                ? styles.mobileFabDotRunning
                : ws.audit?.verdict === "approve"
                  ? styles.mobileFabDotPass
                  : ws.audit?.verdict === "revise"
                    ? styles.mobileFabDotFail
                    : ""
            }`}
            aria-hidden="true"
          />
          <span>{mobileFabLabel}</span>
        </button>
      )}

      {/* Bottom-left Stack: Tract Inspector + Resolution-Aware Legend */}
      {(ws.selectedTract || showLegendCard) && (
        <div className={styles.bottomLeft}>
          {ws.selectedTract && (
            <TractInspector
              tract={ws.selectedTract}
              plan={ws.plan}
              audit={ws.audit}
              tractIndex={ws.tractIndex}
              pending={ws.pending}
              onClose={() => ws.setSelectedTract(null)}
              onAssignToDay={ws.assignTractToDay}
              onViewInPlan={handleViewStopInPlan}
              onReplanAroundTract={handleReplanAroundTract}
            />
          )}

          {showLegendCard && (
            <section className={styles.legendCard} aria-label="Map legend and spatial scale">
              <div className={styles.legendHeader}>
                <span className={styles.microLabel}>{activeMetricSpec.label}</span>
                <span className={styles.microLabel}>
                  {ws.mapData?.tracts.features.length ?? 0} tracts ·{" "}
                  {ws.mapData?.source === "bigquery" ? "Live BQ" : "Offline"}
                </span>
              </div>
              <div className={styles.legendRamp}>
                {activeMetricSpec.colors.map((hex) => (
                  <span key={hex} style={{ background: hex }} />
                ))}
              </div>
              <div className={styles.legendTicks}>
                <span>
                  &lt;{activeMetricSpec.breaks[0]}
                  {activeMetricSpec.unit}
                </span>
                <span>
                  {activeMetricSpec.breaks[2]}
                  {activeMetricSpec.unit}
                </span>
                <span>
                  &ge;{activeMetricSpec.breaks[4]}
                  {activeMetricSpec.unit}
                </span>
              </div>
              <p className={styles.legendNote}>
                <strong>Scale:</strong> {activeMetricSpec.scaleTag}
              </p>
              {activeMetricSpec.scaleWarning && (
                <div className={styles.trapBanner}>{activeMetricSpec.scaleWarning}</div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Mobile Bottom-Sheet Scrim */}
      {drawerOpen && !isDesktop && (
        <div
          className={styles.drawerBackdrop}
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Collapsible Floating 3-Agent Drawer (Right panel on desktop, Bottom sheet on mobile) */}
      {drawerOpen && (
        <AgentDrawer
          county={ws.county}
          countyName={ws.countyLabel}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          onClose={() => setDrawerOpen(false)}
          stages={ws.stages}
          source={ws.source}
          pending={ws.pending}
          error={ws.streamError}
          turns={ws.turns}
          plan={ws.plan}
          rankedLocations={ws.rankedLocations}
          audit={ws.audit}
          auditStale={ws.auditStale}
          auditingCustom={ws.auditingCustom}
          flyer={ws.flyer}
          caveats={ws.mapData?.caveats ?? null}
          tractIndex={ws.tractIndex}
          selectedTractId={ws.selectedTract?.geo_id ?? null}
          onFocusStop={handleFocusStop}
          onSwapAlternate={ws.swapAlternateIntoDay}
          onReAuditCustom={() => void ws.reAuditCustomStops()}
          onSendPrompt={handleSendPrompt}
          onReset={handleReset}
        />
      )}
    </div>
  );
}
