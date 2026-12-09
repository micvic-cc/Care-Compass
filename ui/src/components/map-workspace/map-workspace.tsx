"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { TopBear } from "@/components/chat-shell/top-bear";
import type { BearMood } from "@/components/chat-shell/use-bear-mood";
import type { ChoroplethMetric, TractProperties } from "@/lib/map-types";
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
  pending: boolean;
  bearMood: BearMood;
  panelOpen: boolean;
  onBearDone: () => void;
  onTogglePanel: () => void;
  onOpenPlan: () => void;
  onAsk: (prompt: string) => void;
};

/**
 * The map page: the county map with the bear at the top center. The bear
 * opens and closes the chat panel. The draft plan shows along the bottom
 * once the agents return one.
 */
export function MapWorkspace({
  ws,
  pending,
  bearMood,
  panelOpen,
  onBearDone,
  onTogglePanel,
  onOpenPlan,
  onAsk,
}: MapWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const [layersOpen, setLayersOpen] = useState(false);
  const [pickingDay, setPickingDay] = useState<number | null>(null);

  const activeLayerCount =
    (ws.aerialView ? 1 : 0) +
    (ws.showSubways && ws.county === "bronx" ? 1 : 0) +
    (ws.showClinics ? 1 : 0);

  function handleDrillStreet(day: number, geoid: string) {
    setPickingDay(null);
    setLayersOpen(false);
    void ws.openStreetDrilldown(day, geoid);
  }

  function handleFocusStop(geoid: string) {
    setPickingDay(null);
    setLayersOpen(false);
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
        setPickingDay([1, 2, 3, 4].find((d) => !existingDays.has(d)) ?? null);
      } else {
        setPickingDay(null);
      }
      return;
    }
    ws.setSelectedTract(props);
  }

  function handleReplanAroundTract(tract: TractProperties) {
    const label = tract.neighborhood || tract.tract_name || `tract ${tract.geo_id}`;
    setPickingDay(null);
    ws.setSelectedTract(null);
    onAsk(`Plan 4 Saturday stops in ${ws.countyLabel} and tell me whether ${label} (census tract ${tract.geo_id}) belongs in the plan.`);
  }

  const activeMetricSpec = METRIC_SPECS[ws.metric];

  return (
    <div className={styles.workspace}>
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

      <div className={styles.topControls}>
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
        </div>
      </div>

      {!panelOpen && (
        <button
          type="button"
          className={styles.mapBear}
          aria-label="Open the chat"
          onClick={onTogglePanel}
        >
          <TopBear mood={bearMood} restSize={56} activeSize={64} onDone={onBearDone} />
        </button>
      )}

      {ws.droppingCustomPinDay !== null && (
        <div
          className={`${styles.pickingBanner} `}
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

      {pickingDay !== null && (
        <div
          className={`${styles.pickingBanner} `}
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

      {ws.mapLoading && (
        <div className={styles.mapStatusPill}>Loading the map</div>
      )}
      {!ws.mapLoading && (ws.mapError || ws.auditError) && (
        <div className={`${styles.mapStatusPill} ${styles.mapStatusError}`}>{ws.auditError ?? ws.mapError}</div>
      )}

      {(ws.streetFocus || ws.selectedTract) && (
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
                pending={pending}
                onClose={() => ws.setSelectedTract(null)}
                onAssignToDay={ws.assignTractToDay}
                onDrillStreet={handleDrillStreet}
                onViewInPlan={onOpenPlan}
                onReplanAroundTract={handleReplanAroundTract}
              />
            )
          )}
        </div>
      )}

      {ws.plan && ws.plan.stops.length > 0 && (isDesktop || (!ws.selectedTract && !ws.streetFocus)) && (
        <CockpitScheduleDock
          plan={ws.plan}
          audit={ws.audit}
          auditStale={ws.auditStale}
          auditingCustom={ws.auditingCustom}
          pending={pending}
          tractIndex={ws.tractIndex}
          selectedTractId={ws.selectedTract?.geo_id ?? null}
          pickingDay={pickingDay}
          approved={ws.approved}
          onSelectPickingDay={(day) => {
            setPickingDay(day);
            setLayersOpen(false);
            if (day !== null) {
              ws.setSelectedTract(null);
              ws.closeStreetDrilldown();
            }
          }}
          onFocusStop={handleFocusStop}
          onClearDay={ws.removeStopForDay}
          onReAudit={() => void ws.reAuditCustomStops()}
          onOpenPlan={onOpenPlan}
        />
      )}
    </div>
  );
}
