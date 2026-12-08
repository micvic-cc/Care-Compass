"use client";

import { useState } from "react";
import type { ParkingSpot, ParkingSpotKind, TractProperties } from "@/lib/map-types";
import type { StreetFocusState } from "./use-clinic-workspace";
import styles from "./map-workspace.module.css";

type StreetParkingPanelProps = {
  streetFocus: StreetFocusState;
  tract: TractProperties | undefined;
  activeSpot: ParkingSpot | null | undefined;
  aerialView: boolean;
  droppingCustomPin: boolean;
  onToggleAerial: () => void;
  onToggleDropPin: () => void;
  onSelectSpot: (spot: ParkingSpot) => void;
  onClose: () => void;
};

function kindBadgeLabel(kind: ParkingSpotKind): string {
  switch (kind) {
    case "sheltered_curb":
      return "Sheltered Bus Curb";
    case "ada_transit_plaza":
      return "ADA Transit Plaza";
    case "transit_entrance":
      return "Station Street Curb";
    case "partner_facility":
      return "Partner Clinic Frontage";
    case "custom_curb":
      return "Custom Operator Pin";
    default:
      return "Transit Corridor Curb";
  }
}

export function StreetParkingPanel({
  streetFocus,
  tract,
  activeSpot,
  aerialView,
  droppingCustomPin,
  onToggleAerial,
  onToggleDropPin,
  onSelectSpot,
  onClose,
}: StreetParkingPanelProps) {
  const [copied, setCopied] = useState(false);
  const hood = tract?.neighborhood || tract?.tract_name || `Tract ${streetFocus.geoid}`;

  async function copyDispatch() {
    if (!activeSpot) return;
    const text = [
      `Day ${streetFocus.day} Mobile Clinic Parking — ${hood}`,
      `Curb / Address: ${activeSpot.label} (${activeSpot.streetAddress})`,
      `Bay / Clearance: ${activeSpot.cornerOrBay}`,
      `GPS: ${activeSpot.latitude.toFixed(6)}, ${activeSpot.longitude.toFixed(6)}`,
      `Permit: ${activeSpot.permitNote}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <section className={styles.streetPanel} aria-label={`Day ${streetFocus.day} street-level parking selector`}>
      <header className={styles.streetPanelHeader}>
        <div>
          <span className={styles.microLabel}>
            Day {streetFocus.day} Street-Level Curb Decision · Tract {streetFocus.geoid}
          </span>
          <h3 className={styles.inspectorTitle}>{hood} — Exact Van Parking</h3>
        </div>
        <div className={styles.streetHeaderBtns}>
          <button
            type="button"
            className={`${styles.smallBtn} ${aerialView ? styles.layerToggleActive : ""}`}
            aria-pressed={aerialView}
            onClick={onToggleAerial}
          >
            {aerialView ? "✓ Aerial View" : "Aerial View"}
          </button>
          <button type="button" className={styles.smallBtn} onClick={onClose}>
            ← County Map
          </button>
        </div>
      </header>

      {/* Active Selected Curb / Lot Dispatch Card */}
      {activeSpot ? (
        <div className={styles.activeCurbCard}>
          <div className={styles.stopBadgeRow} style={{ justifyContent: "space-between" }}>
            <span className={styles.satBadge}>Selected Van Curb · Day {streetFocus.day}</span>
            <span className={styles.resBadge}>{kindBadgeLabel(activeSpot.kind)}</span>
          </div>
          <strong className={styles.curbHeadline}>{activeSpot.label}</strong>
          <span className={styles.curbSub}>{activeSpot.cornerOrBay}</span>
          <div className={styles.curbSpecs}>
            <span>
              <strong>Van spec:</strong> {activeSpot.vanClearanceNote}
            </span>
            <span>
              <strong>Permit:</strong> {activeSpot.permitNote}
            </span>
            <span>
              <strong>GPS:</strong> {activeSpot.latitude.toFixed(5)}, {activeSpot.longitude.toFixed(5)} ·{" "}
              {activeSpot.adaAccessible ? "Level ADA sidewalk boarding" : "Verify curb ramp"}
            </span>
          </div>
          <div className={styles.curbActionRow}>
            <button type="button" className={styles.smallBtn} onClick={() => void copyDispatch()}>
              {copied ? "Copied Dispatch!" : "Copy Driver Brief"}
            </button>
            <a
              className={styles.smallBtn}
              href={`https://www.google.com/maps/search/?api=1&query=${activeSpot.latitude},${activeSpot.longitude}`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: "none" }}
            >
              Google Maps ↗
            </a>
            <button
              type="button"
              className={`${styles.smallBtn} ${droppingCustomPin ? styles.slotPickMiniActive : ""}`}
              aria-pressed={droppingCustomPin}
              onClick={onToggleDropPin}
            >
              {droppingCustomPin ? "Click map curb now… (Cancel)" : "Pin Custom Curb"}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.emptyState}>
          {streetFocus.loading
            ? "Loading nearby sheltered curbs, transit plazas, and US Census local streets…"
            : "Select a candidate curb below or pin a custom street corner on the map."}
        </div>
      )}

      {/* Ranked Curb & Plaza Candidates (`P1`..`P8`) */}
      <div className={styles.curbCandidateSection}>
        <span className={styles.microLabel}>
          {streetFocus.loading
            ? "Scanning curb candidates…"
            : `Nearby Curb & Plaza Options (${streetFocus.candidates.length}) — Tap P1–P${streetFocus.candidates.length} on map or below`}
        </span>
        <ol className={styles.curbCandidateList}>
          {streetFocus.candidates.map((cand, idx) => {
            const isSelected = activeSpot?.id === cand.id;
            return (
              <li key={cand.id}>
                <button
                  type="button"
                  className={`${styles.curbCandidateBtn} ${
                    isSelected ? styles.curbCandidateBtnActive : ""
                  }`}
                  onClick={() => onSelectSpot(cand)}
                >
                  <span className={styles.pBadge}>P{idx + 1}</span>
                  <span className={styles.curbCandBody}>
                    <span className={styles.curbCandTitle}>{cand.label}</span>
                    <span className={styles.curbCandMeta}>
                      {kindBadgeLabel(cand.kind)}
                      {cand.distanceMeters !== null ? ` · ${cand.distanceMeters} m from tract center` : ""}
                      {cand.adaAccessible ? " · ADA level" : ""}
                    </span>
                  </span>
                  {isSelected && <span className={styles.curbSelectedCheck}>✓</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
