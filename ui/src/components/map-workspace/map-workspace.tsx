"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import type { ChoroplethMetric, TractProperties } from "@/lib/map-types";
import { AgentDrawer, type DrawerTab } from "./agent-drawer";
import { CockpitScheduleDock } from "./cockpit-schedule-dock";
import { METRIC_ORDER, METRIC_SPECS } from "./metric-config";
import { StreetParkingPanel } from "./street-parking-panel";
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
  onOpenSchedule?: () => void;
  onOpenAudit?: () => void;
};

export function MapWorkspace({ ws, onOpenSchedule, onOpenAudit }: MapWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const [drawerOverride, setDrawerOverride] = useState<boolean | null>(null);
  const [legendOverride, setLegendOverride] = useState<boolean | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("plan");
  const [pickingDay, setPickingDay] = useState<number | null>(null);

  const drawerOpen = drawerOverride ?? isDesktop;
  const legendOpen = legendOverride ?? false;

  function setDrawerOpen(next: boolean) {
    setDrawerOverride(next);
  }

  const defaultPlanPrompt =
    ws.county === "fulton"
      ? "Plan 4 Saturday mobile clinic stops in Fulton County, GA."
      : "Plan 4 Saturday mobile clinic stops in The Bronx.";

  function handleSendPrompt(message: string) {
    setPickingDay(null);
    setDrawerOpen(true);
    void ws.sendPrompt(message, () => setDrawerTab("plan"));
  }

  function handleAutoPlan() {
    setPickingDay(null);
    if (isDesktop) {
      setDrawerOpen(true);
      setDrawerTab("plan");
    }
    void ws.sendPrompt(defaultPlanPrompt, () => setDrawerTab("plan"));
  }

  function handleViewStopInPlan() {
    setDrawerOpen(true);
    setDrawerTab("plan");
  }

  function handleDrillStreet(day: number, geoid: string) {
    setPickingDay(null);
    if (!isDesktop) {
      setDrawerOpen(false);
    }
    void ws.openStreetDrilldown(day, geoid);
  }
  function handleFocusStop(geoid: string) {
    setPickingDay(null);
    ws.focusStop(geoid);
    if (!isDesktop) {
      setDrawerOpen(false);
    }
  }

  function handleSelectTract(props: TractProperties) {
    if (pickingDay !== null) {
      const assignedDay = pickingDay;
      const existingDays = new Set((ws.plan?.stops ?? []).map((s) => s.saturday));
      const wasEmpty = !existingDays.has(assignedDay);
      ws.assignTractToDay(assignedDay, props);
      ws.setSelectedTract(props);

      if (wasEmpty) {
        existingDays.add(assignedDay);
        const nextEmpty = [1, 2, 3, 4].find((d) => !existingDays.has(d)) ?? null;
        setPickingDay(nextEmpty);
      } else {
        setPickingDay(null);
      }
      return;
    }

    ws.setSelectedTract(props);
    if (!isDesktop) {
      setDrawerOpen(false);
    }
  }

  function handleReplanAroundTract(tract: TractProperties) {
    const label = tract.neighborhood || tract.tract_name || `tract ${tract.geo_id}`;
    const prompt = `Plan 4 Saturday mobile clinic stops in ${ws.countyLabel} and evaluate whether census tract ${tract.geo_id} (${label}) belongs in the schedule.`;
    setPickingDay(null);
    setDrawerOpen(true);
    setDrawerTab("chat");
    void ws.sendPrompt(prompt, () => setDrawerTab("plan"));
  }

  function handleReset() {
    setPickingDay(null);
    ws.reset();
    setDrawerTab("plan");
  }

  const activeMetricSpec = METRIC_SPECS[ws.metric];
  const showLegendCard = legendOpen && !ws.selectedTract;

  return (
    <div className={styles.workspace}>
      {/* Full-bleed Leaflet Canvas */}
      <LeafletMap
        data={ws.mapData}
        metric={ws.metric}
        showSubways={ws.showSubways && ws.county === "bronx"}
        showClinics={ws.showClinics}
        aerialView={ws.aerialView}
        plan={ws.plan}
        audit={ws.audit}
        selectedTractId={ws.selectedTract?.geo_id ?? null}
        focusRequest={ws.focusRequest}
        overviewSeq={ws.overviewSeq}
        streetFocus={ws.streetFocus}
        droppingCustomPin={ws.droppingCustomPinDay !== null}
        onSelectTract={handleSelectTract}
        onSelectParkingCandidate={ws.selectParkingForDay}
        onDropCustomPin={(lat, lon) => {
          if (ws.droppingCustomPinDay !== null) {
            void ws.dropCustomCurbPin(ws.droppingCustomPinDay, lat, lon);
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
                onClick={() => {
                  setPickingDay(null);
                  ws.switchCounty("bronx");
                }}
              >
                <span className={styles.fullLabel}>The Bronx, NY</span>
                <span className={styles.shortLabel}>Bronx</span>
              </button>
              <button
                type="button"
                className={`${styles.countyBtn} ${ws.county === "fulton" ? styles.countyBtnActive : ""}`}
                onClick={() => {
                  setPickingDay(null);
                  ws.switchCounty("fulton");
                }}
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
              className={`${styles.layerToggle} ${ws.aerialView ? styles.layerToggleActive : ""}`}
              aria-pressed={ws.aerialView}
              onClick={() => ws.setAerialView((v) => !v)}
              title="Toggle USGS Public Domain high-resolution aerial curb orthoimagery"
            >
              Aerial Curb
            </button>

            <button
              type="button"
              className={`${styles.layerToggle} ${legendOpen ? styles.layerToggleActive : ""}`}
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

      {/* Armed Custom Curb Pin Banner */}
      {ws.droppingCustomPinDay !== null && (
        <div
          className={`${styles.pickingBanner} ${drawerOpen ? styles.pickingBannerWithDrawer : ""}`}
          role="status"
        >
          <span>
            <strong>Pinning exact van curb for Day {ws.droppingCustomPinDay}:</strong> Click any street corner,
            shelter curb, or parking lot on the map to snap its cross-streets.
          </span>
          <button
            type="button"
            className={styles.pickingCancelBtn}
            onClick={() => ws.setDroppingCustomPinDay(null)}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Armed Day-Picking Banner */}
      {pickingDay !== null && (
        <div
          className={`${styles.pickingBanner} ${drawerOpen ? styles.pickingBannerWithDrawer : ""}`}
          role="status"
        >
          <span>
            <strong>Picking Day {pickingDay} location:</strong> Tap any census tract on the map to assign it to
            Saturday {pickingDay}.
          </span>
          <button
            type="button"
            className={styles.pickingCancelBtn}
            onClick={() => setPickingDay(null)}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Live BigQuery load status */}
      {ws.mapLoading && (
        <div className={styles.mapStatusPill}>Loading live BigQuery tracts for {ws.countyLabel}…</div>
      )}
      {!ws.mapLoading && ws.mapError && (
        <div className={styles.mapStatusPill} style={{ borderColor: "#dc2626", color: "#991b1b" }}>
          {ws.mapError}
        </div>
      )}

      {/* Bottom-left Stack: Street-Level Parking Selector, Tract Inspector, or Collapsible Legend */}
      {(ws.streetFocus || ws.selectedTract || showLegendCard) && (
        <div className={styles.bottomLeft}>
          {ws.streetFocus && (
            <StreetParkingPanel
              streetFocus={ws.streetFocus}
              tract={ws.tractIndex.get(ws.streetFocus.geoid)}
              activeSpot={
                ws.plan?.stops.find((s) => s.saturday === ws.streetFocus?.day)?.parking ?? null
              }
              aerialView={ws.aerialView}
              droppingCustomPin={ws.droppingCustomPinDay === ws.streetFocus.day}
              onToggleAerial={() => ws.setAerialView((v) => !v)}
              onToggleDropPin={() =>
                ws.setDroppingCustomPinDay(
                  ws.droppingCustomPinDay === ws.streetFocus?.day ? null : (ws.streetFocus?.day ?? null),
                )
              }
              onSelectSpot={(spot) => ws.selectParkingForDay(ws.streetFocus!.day, spot)}
              onClose={ws.closeStreetDrilldown}
            />
          )}

          {!ws.streetFocus && ws.selectedTract && (
            <TractInspector
              tract={ws.selectedTract}
              plan={ws.plan}
              audit={ws.audit}
              tractIndex={ws.tractIndex}
              pending={ws.pending}
              onClose={() => ws.setSelectedTract(null)}
              onAssignToDay={ws.assignTractToDay}
              onDrillStreet={handleDrillStreet}
              onViewInPlan={handleViewStopInPlan}
              onReplanAroundTract={handleReplanAroundTract}
            />
          )}

          {!ws.streetFocus && showLegendCard && (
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

      {/* Persistent 4-Day Schedule Cockpit Dock (hidden on mobile only while TractInspector or StreetParkingPanel is open) */}
      {(isDesktop || (!ws.selectedTract && !ws.streetFocus)) && (
        <CockpitScheduleDock
          countyName={ws.countyLabel}
          plan={ws.plan}
          audit={ws.audit}
          auditStale={ws.auditStale}
          auditingCustom={ws.auditingCustom}
          pending={ws.pending}
          tractIndex={ws.tractIndex}
          selectedTractId={ws.selectedTract?.geo_id ?? null}
          pickingDay={pickingDay}
          drawerOpen={drawerOpen}
          onSelectPickingDay={(day) => {
            setPickingDay(day);
            if (day !== null) {
              ws.setSelectedTract(null);
              ws.closeStreetDrilldown();
              if (!isDesktop) setDrawerOpen(false);
            }
          }}
          onFocusStop={handleFocusStop}
          onDrillStreet={handleDrillStreet}
          onSwapDays={ws.swapStopDays}
          onClearDay={ws.removeStopForDay}
          onAutoPlan={handleAutoPlan}
          onReAudit={() => void ws.reAuditCustomStops()}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenFullSchedule={onOpenSchedule}
          onOpenAuditScreen={onOpenAudit}
        />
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
          onDrillStreet={handleDrillStreet}
          onSwapDays={ws.swapStopDays}
          onSwapAlternate={ws.swapAlternateIntoDay}
          onReAuditCustom={() => void ws.reAuditCustomStops()}
          onSendPrompt={handleSendPrompt}
          onReset={handleReset}
        />
      )}
    </div>
  );
}
