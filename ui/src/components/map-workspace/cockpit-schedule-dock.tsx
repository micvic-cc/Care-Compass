"use client";

import type { AgentAudit, AgentPlan, TractProperties } from "@/lib/map-types";
import styles from "./map-workspace.module.css";

const DAY_SLOTS = [
  { day: 1, date: "Jan 9" },
  { day: 2, date: "Jan 16" },
  { day: 3, date: "Jan 23" },
  { day: 4, date: "Jan 30" },
] as const;

type CockpitScheduleDockProps = {
  countyName: string;
  plan: AgentPlan | null;
  audit: AgentAudit | null;
  auditStale: boolean;
  auditingCustom: boolean;
  pending: boolean;
  tractIndex: Map<string, TractProperties>;
  selectedTractId: string | null;
  pickingDay: number | null;
  drawerOpen: boolean;
  onSelectPickingDay: (day: number | null) => void;
  onFocusStop: (geoid: string) => void;
  onDrillStreet: (day: number, geoid: string) => void;
  onSwapDays: (dayA: number, dayB: number) => void;
  onClearDay: (day: number) => void;
  onAutoPlan: () => void;
  onReAudit: () => void;
  onOpenDrawer: () => void;
  onOpenFullSchedule?: () => void;
  onOpenAuditScreen?: () => void;
};

export function CockpitScheduleDock({
  countyName,
  plan,
  audit,
  auditStale,
  auditingCustom,
  pending,
  tractIndex,
  selectedTractId,
  pickingDay,
  drawerOpen,
  onSelectPickingDay,
  onFocusStop,
  onDrillStreet,
  onSwapDays,
  onClearDay,
  onAutoPlan,
  onReAudit,
  onOpenDrawer,
  onOpenFullSchedule,
  onOpenAuditScreen,
}: CockpitScheduleDockProps) {
  const stopByDay = new Map((plan?.stops ?? []).map((s) => [s.saturday, s]));
  const findingByTract = new Map((audit?.findings ?? []).map((f) => [f.tract_geoid, f]));
  const filledCount = stopByDay.size;

  return (
    <section
      className={`${styles.cockpitDock} ${drawerOpen ? styles.cockpitDockWithDrawer : ""}`}
      aria-label="Four-day mobile clinic schedule cockpit"
    >
      {/* Dock Header Bar */}
      <div className={styles.cockpitBar}>
        <div className={styles.cockpitBarLeft}>
          <span className={styles.cockpitTitle}>4-Day Schedule</span>
          <span className={styles.cockpitMeta}>
            {filledCount}/4 Saturdays · {countyName}
          </span>
          {audit && !auditStale && (
            <button
              type="button"
              className={`${styles.cockpitStatusPill} ${
                audit.verdict === "revise" ? styles.cockpitStatusFail : styles.cockpitStatusPass
              }`}
              onClick={onOpenAuditScreen}
              title="Open full Equity Audit screen"
            >
              {audit.verdict === "revise" ? "Audit: Revise" : "Audit: Approved"}
            </button>
          )}
          {auditStale && filledCount > 0 && (
            <button
              type="button"
              className={`${styles.cockpitStatusPill} ${styles.cockpitStatusStale}`}
              disabled={auditingCustom || pending}
              onClick={onReAudit}
            >
              {auditingCustom ? "Re-Auditing…" : "Re-Audit Stops"}
            </button>
          )}
        </div>

        <div className={styles.cockpitBarActions}>
          <button
            type="button"
            className={styles.cockpitPrimaryBtn}
            disabled={pending}
            onClick={onAutoPlan}
          >
            {pending ? "Planning…" : filledCount > 0 ? "Auto-Plan" : "Auto-Plan 4 Days"}
          </button>
          {onOpenFullSchedule && filledCount > 0 && (
            <button type="button" className={styles.cockpitGhostBtn} onClick={onOpenFullSchedule}>
              Details →
            </button>
          )}
          <button
            type="button"
            className={`${styles.cockpitGhostBtn} ${styles.cockpitMobileAgentsBtn}`}
            onClick={onOpenDrawer}
          >
            Agents
          </button>
        </div>
      </div>

      {/* Four Interactive Saturday Day Slots */}
      <div className={styles.cockpitSlots} role="list" aria-label="Saturday clinic day slots">
        {DAY_SLOTS.map(({ day, date }) => {
          const stop = stopByDay.get(day);
          const tract = stop ? tractIndex.get(stop.tract_geoid) : null;
          const finding = stop ? findingByTract.get(stop.tract_geoid) : null;
          const isArmed = pickingDay === day;
          const isSelected = Boolean(stop && selectedTractId === stop.tract_geoid);
          const placeName = stop
            ? tract?.neighborhood || tract?.tract_name || `Tract ${stop.tract_geoid.slice(-6)}`
            : null;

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
                isArmed
                  ? styles.cockpitSlotArmed
                  : isSelected
                    ? styles.cockpitSlotSelected
                    : stop
                      ? styles.cockpitSlotFilled
                      : ""
              }`}
            >
              {/* Row 1: Day & Date + optional Clear */}
              <div className={styles.slotTop}>
                <span className={styles.slotDayTag}>
                  {stop && <span className={`${styles.slotDot} ${statusDotClass}`} aria-hidden="true" />}
                  Day {day} · {date}
                </span>
                {stop && (
                  <button
                    type="button"
                    className={styles.slotClearBtn}
                    aria-label={`Clear Day ${day} location`}
                    title={`Clear Day ${day}`}
                    onClick={() => onClearDay(day)}
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Row 2: Selected Neighborhood + Exact Street Curb */}
              {stop ? (
                <button
                  type="button"
                  className={styles.slotPlaceBtn}
                  onClick={() => onFocusStop(stop.tract_geoid)}
                  title={stop.parking ? `Curb: ${stop.parking.label} — click Curb below to adjust street spot` : "Click to focus tract on map"}
                >
                  <span className={styles.slotPlaceName}>{placeName}</span>
                  <span className={styles.slotPlaceMeta}>
                    {stop.parking
                      ? `📍 ${stop.parking.label}`
                      : tract?.pct_uninsured !== null && tract?.pct_uninsured !== undefined
                        ? `${tract.pct_uninsured.toFixed(0)}% unins · Pick curb`
                        : `Tract ${stop.tract_geoid.slice(-6)}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.slotEmptyBtn}
                  onClick={() => onSelectPickingDay(isArmed ? null : day)}
                >
                  {isArmed ? "Tap any tract on map…" : "Tap to assign location"}
                </button>
              )}

              {/* Row 3: Dedicated Card Action Bar (Swap Arrows + Pick) */}
              <div className={styles.slotActionRow}>
                <div className={styles.slotSwapGroup}>
                  {stop && day > 1 && (
                    <button
                      type="button"
                      className={styles.slotIconBtn}
                      aria-label={`Swap Day ${day} with Day ${day - 1}`}
                      title={`Move to Day ${day - 1}`}
                      onClick={() => onSwapDays(day, day - 1)}
                    >
                      ←
                    </button>
                  )}
                  {stop && day < 4 && (
                    <button
                      type="button"
                      className={styles.slotIconBtn}
                      aria-label={`Swap Day ${day} with Day ${day + 1}`}
                      title={`Move to Day ${day + 1}`}
                      onClick={() => onSwapDays(day, day + 1)}
                    >
                      →
                    </button>
                  )}
                </div>
                <div className={styles.slotRightBtns}>
                  {stop && (
                    <button
                      type="button"
                      className={styles.slotCurbBtn}
                      title={`Zoom to street level & pick exact parking curb for Day ${day}`}
                      onClick={() => onDrillStreet(day, stop.tract_geoid)}
                    >
                      Curb
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${styles.slotPickMini} ${isArmed ? styles.slotPickMiniActive : ""}`}
                    aria-pressed={isArmed}
                    title={isArmed ? "Cancel map pick" : `Pick Day ${day} neighborhood on map`}
                    onClick={() => onSelectPickingDay(isArmed ? null : day)}
                  >
                    {isArmed ? "Cancel" : stop ? "Tract" : "+ Pick"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
