"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import type { ChoroplethMetric, TractProperties } from "@/lib/map-types";
import { getVanKitSpecs } from "@/lib/van-toolkits";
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("workflow");
  const [pickingDay, setPickingDay] = useState<number | null>(null);

  const defaultPlanPrompt = ws.missionPrompt;
  const activeKitSpecs = getVanKitSpecs(ws.selectedKits);
  const kitTagsText = activeKitSpecs.map((k) => k.shortTag).join(" · ");

  const activeLayerCount =
    (ws.aerialView ? 1 : 0) +
    (ws.showSubways && ws.county === "bronx" ? 1 : 0) +
    (ws.showClinics ? 1 : 0);

  function openAgentsDrawer(initialTab?: DrawerTab) {
    setLayersOpen(false);
    setPickingDay(null);
    ws.setSelectedTract(null);
    if (ws.streetFocus) {
      ws.closeStreetDrilldown();
    }
    if (initialTab) {
      setDrawerTab(initialTab);
    }
    setDrawerOpen(true);
  }

  function handleSendPrompt(message: string) {
    setPickingDay(null);
    setLayersOpen(false);
    setDrawerOpen(true);
    void ws.sendPrompt(message, () => setDrawerTab("workflow"));
  }

  function handleAutoPlan() {
    setPickingDay(null);
    setLayersOpen(false);
    ws.setSelectedTract(null);
    if (ws.streetFocus) {
      ws.closeStreetDrilldown();
    }
    void ws.sendPrompt(defaultPlanPrompt);
  }

  function handleViewStopInPlan() {
    ws.setSelectedTract(null);
    openAgentsDrawer("plan");
  }

  function handleDrillStreet(day: number, geoid: string) {
    setPickingDay(null);
    setLayersOpen(false);
    setDrawerOpen(false);
    void ws.openStreetDrilldown(day, geoid);
  }

  function handleFocusStop(geoid: string) {
    setPickingDay(null);
    setLayersOpen(false);
    setDrawerOpen(false);
    ws.focusStop(geoid);
  }

  function handleSelectTract(props: TractProperties) {
    setLayersOpen(false);
    if (pickingDay !== null) {
      const assignedDay = pickingDay;
      const existingDays = new Set((ws.plan?.stops ?? []).map((s) => s.saturday));
      const wasEmpty = !existingDays.has(assignedDay);
      ws.assignTractToDay(assignedDay, props);

      if (wasEmpty) {
        existingDays.add(assignedDay);
        const nextEmpty = [1, 2, 3, 4].find((d) => !existingDays.has(d)) ?? null;
        setPickingDay(nextEmpty);
      } else {
        setPickingDay(null);
      }
      return;
    }

    setDrawerOpen(false);
    ws.setSelectedTract(props);
  }

  function handleReplanAroundTract(tract: TractProperties) {
    const label = tract.neighborhood || tract.tract_name || `tract ${tract.geo_id}`;
    const prompt = `Plan 4 Saturday mobile clinic stops in ${ws.countyLabel} and evaluate whether census tract ${tract.geo_id} (${label}) belongs in the schedule.`;
    setPickingDay(null);
    ws.setSelectedTract(null);
    openAgentsDrawer("chat");
    void ws.sendPrompt(prompt);
  }

  function handleReset() {
    setPickingDay(null);
    ws.reset();
    setDrawerTab("workflow");
  }

  const activeMetricSpec = METRIC_SPECS[ws.metric];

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

      {/* Single-Row Compact Top Bar */}
      <div className={`${styles.topControls} ${drawerOpen ? styles.topControlsWithDrawer : ""}`}>
        <div className={styles.controlGroup}>
          <div className={styles.countySwitch} role="group" aria-label="Select county">
            <button
              type="button"
              className={`${styles.countyBtn} ${ws.county === "bronx" ? styles.countyBtnActive : ""}`}
              onClick={() => {
                setPickingDay(null);
                setLayersOpen(false);
                ws.switchCounty("bronx");
              }}
            >
              <span className={styles.fullLabel}>Bronx, NY</span>
              <span className={styles.shortLabel}>Bronx</span>
            </button>
            <button
              type="button"
              className={`${styles.countyBtn} ${ws.county === "fulton" ? styles.countyBtnActive : ""}`}
              onClick={() => {
                setPickingDay(null);
                setLayersOpen(false);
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
                  {disabled ? " (Bronx)" : ""}
                </option>
              );
            })}
          </select>

          <div className={styles.layersMenuWrap}>
            <button
              type="button"
              className={`${styles.layerToggle} ${layersOpen || activeLayerCount > 0 ? styles.layerToggleActive : ""}`}
              aria-expanded={layersOpen}
              onClick={() => setLayersOpen((v) => !v)}
            >
              Layers{activeLayerCount > 0 ? ` (${activeLayerCount})` : ""} ▾
            </button>

            {layersOpen && (
              <div className={styles.layersPopover} role="dialog" aria-label="Map layers and legend">
                <div className={styles.popoverSection}>
                  <span className={styles.microLabel}>Map Overlays</span>
                  <label className={styles.layerCheckRow}>
                    <input
                      type="checkbox"
                      checked={ws.aerialView}
                      onChange={(e) => ws.setAerialView(e.target.checked)}
                    />
                    <span>Aerial Street Imagery (USGS)</span>
                  </label>
                  <label className={`${styles.layerCheckRow} ${ws.county !== "bronx" ? styles.layerCheckDisabled : ""}`}>
                    <input
                      type="checkbox"
                      disabled={ws.county !== "bronx"}
                      checked={ws.showSubways && ws.county === "bronx"}
                      onChange={(e) => ws.setShowSubways(e.target.checked)}
                    />
                    <span>Subway Stations (ADA vs. Stairs)</span>
                  </label>
                  <label className={styles.layerCheckRow}>
                    <input
                      type="checkbox"
                      checked={ws.showClinics}
                      onChange={(e) => ws.setShowClinics(e.target.checked)}
                    />
                    <span>Federal Care Sites &amp; Hospitals</span>
                  </label>
                </div>

                <div className={styles.popoverDivider} />

                <div className={styles.popoverSection}>
                  <div className={styles.legendHeader}>
                    <span className={styles.microLabel}>{activeMetricSpec.label}</span>
                    <span className={styles.microLabel}>
                      {ws.mapData?.tracts.features.length ?? 0} tracts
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
                  <p className={styles.legendNote}>Scale: {activeMetricSpec.scaleTag}</p>
                  {activeMetricSpec.scaleWarning && (
                    <div className={styles.trapBanner}>{activeMetricSpec.scaleWarning}</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.vanKitBtn}
            onClick={() => ws.setMissionBriefingOpen(true)}
            title={`Equipped van toolkits: ${kitTagsText}. Click to edit clinical loadout.`}
          >
            Van Kit ({ws.selectedKits.length})
          </button>
        </div>

        {!drawerOpen && (
          <button
            type="button"
            className={`${styles.drawerToggleBtn} ${styles.desktopDrawerBtn}`}
            onClick={() => openAgentsDrawer("workflow")}
          >
            <span
              className={`${styles.agentStatusDot} ${
                ws.pending
                  ? styles.agentStatusDotRunning
                  : ws.source === "agent"
                    ? styles.agentStatusDotLive
                    : ""
              }`}
            />
            {ws.pending
              ? "Live ADK Working…"
              : ws.source === "agent"
                ? "Live ADK · Agent Trace"
                : "Agents & Trace"}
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
            <strong>Pinning Day {ws.droppingCustomPinDay} van curb:</strong> Click any street corner or lot on
            the map to snap its cross-streets.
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
            <strong>Assigning Day {pickingDay}:</strong> Tap any census tract on the map for Saturday{" "}
            {pickingDay}.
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
        <div className={styles.mapStatusPill}>Loading BigQuery tracts for {ws.countyLabel}…</div>
      )}
      {!ws.mapLoading && (ws.mapError || ws.streamError) && (
        <div className={styles.mapStatusPill} style={{ borderColor: "#dc2626", color: "#991b1b" }}>
          {ws.streamError ?? ws.mapError}
        </div>
      )}

      {/* Left Focus Card Lane: At most ONE card (Street Curb Selector OR Tract Inspector), never overlapping top bar or bottom dock */}
      {!drawerOpen && (ws.streetFocus || ws.selectedTract) && (
        <div className={styles.bottomLeft}>
          {ws.streetFocus ? (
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
          ) : (
            ws.selectedTract && (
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
            )
          )}
        </div>
      )}

      {/* Persistent 4-Day Schedule Cockpit Dock */}
      {(isDesktop || (!ws.selectedTract && !ws.streetFocus)) && (
        <CockpitScheduleDock
          countyName={ws.countyLabel}
          plan={ws.plan}
          audit={ws.audit}
          auditStale={ws.auditStale}
          auditingCustom={ws.auditingCustom}
          pending={ws.pending}
          source={ws.source}
          stages={ws.stages}
          tractIndex={ws.tractIndex}
          selectedTractId={ws.selectedTract?.geo_id ?? null}
          focusedStreetDay={ws.streetFocus?.day ?? null}
          pickingDay={pickingDay}
          drawerOpen={drawerOpen}
          onSelectPickingDay={(day) => {
            setPickingDay(day);
            setLayersOpen(false);
            if (day !== null) {
              ws.setSelectedTract(null);
              ws.closeStreetDrilldown();
              setDrawerOpen(false);
            }
          }}
          onFocusStop={handleFocusStop}
          onDrillStreet={handleDrillStreet}
          onClearDay={ws.removeStopForDay}
          onAutoPlan={handleAutoPlan}
          onReAudit={() => void ws.reAuditCustomStops()}
          onOpenDrawer={() => openAgentsDrawer("workflow")}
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

      {/* On-Demand 3-Agent Drawer (Closed by default so the map stays clean) */}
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
