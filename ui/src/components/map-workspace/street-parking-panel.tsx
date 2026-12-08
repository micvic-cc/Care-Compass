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
      return "Sheltered Curb";
    case "ada_transit_plaza":
      return "ADA Plaza";
    case "transit_entrance":
      return "Station Curb";
    case "partner_facility":
      return "Partner Lot";
    case "custom_curb":
      return "Custom Pin";
    default:
      return "Transit Curb";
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
  const topCandidates = streetFocus.candidates.slice(0, 4);

  async function copyDispatch() {
    if (!activeSpot) return;
    const text = [
      `Saturday ${streetFocus.day} Mobile Clinic Parking — ${hood}`,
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
      <header className={styles.streetPanelTopRow}>
        <div style={{ minWidth: 0 }}>
          <span className={styles.microLabel}>Sat {streetFocus.day} Van Curb</span>
          <h3 className={styles.inspectorTitle} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {hood}
          </h3>
        </div>
        <div className={styles.streetHeaderBtns}>
          <button
            type="button"
            className={`${styles.smallBtn} ${aerialView ? styles.layerToggleActive : ""}`}
            aria-pressed={aerialView}
            onClick={onToggleAerial}
          >
            {aerialView ? "✓ Aerial" : "Aerial"}
          </button>
          <button type="button" className={styles.smallBtn} onClick={onClose}>
            ← Overview
          </button>
        </div>
      </header>

      {/* Active Selected Curb / Lot Dispatch Card */}
      {activeSpot ? (
        <div className={styles.activeCurbCard}>
          <div className={styles.stopBadgeRow} style={{ justifyContent: "space-between" }}>
            <span className={styles.satBadge}>Selected Curb</span>
            <span className={styles.resBadge}>{kindBadgeLabel(activeSpot.kind)}</span>
          </div>
          <strong className={styles.curbHeadline}>{activeSpot.label}</strong>
          <span className={styles.curbSub}>{activeSpot.cornerOrBay}</span>
          <span className={styles.curbCandMeta}>
            {activeSpot.adaAccessible ? "Level ADA boarding" : "Verify curb ramp"} ·{" "}
            {activeSpot.latitude.toFixed(5)}, {activeSpot.longitude.toFixed(5)}
          </span>
          <div className={styles.curbActionRow}>
            <button type="button" className={styles.smallBtn} onClick={() => void copyDispatch()}>
              {copied ? "Copied!" : "Copy Brief"}
            </button>
            <a
              className={styles.smallBtn}
              href={`https://www.google.com/maps/search/?api=1&query=${activeSpot.latitude},${activeSpot.longitude}`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: "none" }}
            >
              Maps ↗
            </a>
            <button
              type="button"
              className={`${styles.smallBtn} ${droppingCustomPin ? styles.slotPickMiniActive : ""}`}
              aria-pressed={droppingCustomPin}
              onClick={onToggleDropPin}
            >
              {droppingCustomPin ? "Cancel Pin" : "Pin Curb"}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.emptyState}>
          {streetFocus.loading ? "Finding sheltered curbs & transit plazas…" : "Choose a curb option below."}
        </div>
      )}

      {/* Top 4 Nearby Curb & Plaza Candidates (`P1`..`P4`) */}
      {topCandidates.length > 0 && (
        <div className={styles.curbCandidateSection}>
          <span className={styles.microLabel}>Alternate Curbs (P1–P{topCandidates.length})</span>
          <ol className={styles.curbCandidateList}>
            {topCandidates.map((cand, idx) => {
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
                        {cand.distanceMeters !== null ? ` · ${cand.distanceMeters} m` : ""}
                        {cand.adaAccessible ? " · ADA" : ""}
                      </span>
                    </span>
                    {isSelected && <span className={styles.curbSelectedCheck}>✓</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
