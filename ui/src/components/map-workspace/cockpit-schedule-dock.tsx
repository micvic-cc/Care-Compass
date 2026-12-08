"use client";

import type { AgentAudit, AgentPlan, TractProperties } from "@/lib/map-types";
import styles from "./map-workspace.module.css";

const DAYS = [1, 2, 3, 4];

type CockpitScheduleDockProps = {
  plan: AgentPlan;
  audit: AgentAudit | null;
  auditStale: boolean;
  auditingCustom: boolean;
  pending: boolean;
  tractIndex: Map<string, TractProperties>;
  selectedTractId: string | null;
  pickingDay: number | null;
  approved: boolean;
  onSelectPickingDay: (day: number | null) => void;
  onFocusStop: (geoid: string) => void;
  onClearDay: (day: number) => void;
  onReAudit: () => void;
  onOpenPlan: () => void;
};

function saturdayDate(tract: TractProperties | null | undefined): string | null {
  if (!tract?.target_saturday_date) return null;
  return new Date(`${tract.target_saturday_date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/**
 * The draft plan along the bottom of the map: one slot per Saturday. It
 * shows only after the agents return a plan.
 */
export function CockpitScheduleDock({
  plan,
  audit,
  auditStale,
  auditingCustom,
  pending,
  tractIndex,
  selectedTractId,
  pickingDay,
  approved,
  onSelectPickingDay,
  onFocusStop,
  onClearDay,
  onReAudit,
  onOpenPlan,
}: CockpitScheduleDockProps) {
  const stopByDay = new Map(plan.stops.map((s) => [s.saturday, s]));
  const findingByTract = new Map((audit?.findings ?? []).map((f) => [f.tract_geoid, f]));

  return (
    <section
      className={styles.cockpitDock}
      aria-label="Draft plan"
    >
      <div className={styles.cockpitBar}>
        <div className={styles.cockpitBarLeft}>
          <span className={styles.cockpitTitle}>{approved ? "Approved plan" : "Draft plan"}</span>
          {audit && !auditStale && (
            <span className={styles.cockpitMeta}>
              {audit.verdict === "revise" ? "The auditor asked for a change" : "The auditor approved"}
            </span>
          )}
          {auditStale && (
            <button
              type="button"
              className={styles.cockpitGhostBtn}
              disabled={auditingCustom || pending}
              onClick={onReAudit}
            >
              {auditingCustom ? "Checking" : "Check stops again"}
            </button>
          )}
        </div>
        <button type="button" className={styles.cockpitGhostBtn} onClick={onOpenPlan}>
          Edit plan
        </button>
      </div>

      <div className={styles.cockpitSlots} role="list" aria-label="Saturday stops">
        {DAYS.map((day) => {
          const stop = stopByDay.get(day);
          const tract = stop ? tractIndex.get(stop.tract_geoid) : null;
          const finding = stop ? findingByTract.get(stop.tract_geoid) : null;
          const isArmed = pickingDay === day;
          const isSelected = Boolean(stop && selectedTractId === stop.tract_geoid);
          const placeName = stop ? tract?.neighborhood || tract?.tract_name || `Census tract ${stop.tract_geoid}` : null;
          const date = saturdayDate(tract);
          const statusDotClass = auditStale
            ? styles.slotDotStale
            : finding?.severity === "fail"
              ? styles.slotDotFail
              : finding?.severity === "warn"
                ? styles.slotDotWarn
                : finding?.severity === "pass"
                  ? styles.slotDotPass
                  : "";

          return (
            <div
              key={day}
              role="listitem"
              className={`${styles.cockpitSlot} ${
                isArmed ? styles.cockpitSlotArmed : isSelected ? styles.cockpitSlotSelected : stop ? styles.cockpitSlotFilled : ""
              }`}
            >
              <div className={styles.slotTop}>
                <span className={styles.slotDayTag}>
                  {stop && <span className={`${styles.slotDot} ${statusDotClass}`} aria-hidden="true" />}
                  Saturday {day}
                  {date && <span className={styles.slotDateText}> · {date}</span>}
                </span>
                {stop ? (
                  <button
                    type="button"
                    className={styles.slotClearBtn}
                    aria-label={`Remove Saturday ${day}`}
                    onClick={() => onClearDay(day)}
                  >
                    ×
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.slotPickMini}
                    aria-pressed={isArmed}
                    onClick={() => onSelectPickingDay(isArmed ? null : day)}
                  >
                    {isArmed ? "Cancel" : "Pick"}
                  </button>
                )}
              </div>
              {stop ? (
                <button type="button" className={styles.slotPlaceBtn} onClick={() => onFocusStop(stop.tract_geoid)}>
                  <span className={styles.slotPlaceName}>{placeName}</span>
                  {tract?.pct_uninsured != null && (
                    <span className={styles.slotPlaceMeta}>{tract.pct_uninsured.toFixed(0)}% uninsured</span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.slotEmptyBtn}
                  onClick={() => onSelectPickingDay(isArmed ? null : day)}
                >
                  {isArmed ? "Tap a neighborhood on the map" : "No stop. Pick one on the map."}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
