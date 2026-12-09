"use client";

import {
  calendarMonth,
  decemberPlans,
  type PastPlan,
  pastPlans,
  planFirstSaturday,
  stopDateFrom,
  withoutStops,
} from "@/lib/past-plans";
import { useState } from "react";
import { stopName } from "@/components/chat-shell/plan-view";
import type { PlanStop } from "@/lib/map-types";
import styles from "./schedule.module.css";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";

type ScheduleView = "list" | "calendar";

type ScheduleScreenProps = {
  ws: ClinicWorkspaceState;
  onInspectOnMap: (geoid: string) => void;
  onOpenPastPlan: (past: PastPlan) => void;
  removedStops: Record<string, readonly string[]>;
  onTogglePastStop: (planId: string, geoid: string) => void;
};

const countyNames: Record<PastPlan["county"], string> = {
  bronx: "The Bronx, NY",
  fulton: "Fulton County, GA",
};

function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function PastPlans({
  removedStops,
  onToggleStop,
  onOpen,
}: {
  removedStops: Record<string, readonly string[]>;
  onToggleStop: (planId: string, geoid: string) => void;
  onOpen: (past: PastPlan) => void;
}) {
  return (
    <section className={styles.past}>
      <h2 className={styles.pastTitle}>Past plans</h2>
      <p className={styles.pastNote}>
        Sample plans for the demo. The stops and figures are real tracts.
        Uncheck a stop to remove it.
      </p>
      <ul className={styles.pastList}>
        {pastPlans.map((original) => {
          const removed = removedStops[original.id] ?? [];
          const past = withoutStops(original, removed);
          const remaining = past.plan.stops.length;
          return (
            <li key={past.id} className={styles.pastRow}>
              <div className={styles.pastHead}>
                <div>
                  <p className={styles.pastName}>{past.title}</p>
                  <p className={styles.pastMeta}>
                    {countyNames[past.county]} · from{" "}
                    {formatDate(past.firstSaturday)} · {remaining}{" "}
                    {remaining === 1 ? "stop" : "stops"} ·{" "}
                    {past.status === "approved" ? "Approved" : "Draft"}
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => onOpen(past)}
                >
                  Open
                </button>
              </div>
              <ul className={styles.pastStops}>
                {original.plan.stops.map((stop) => {
                  const kept = !removed.includes(stop.tract_geoid);
                  return (
                    <li key={stop.tract_geoid}>
                      <label className={styles.pastStop}>
                        <input
                          type="checkbox"
                          className={styles.checkbox}
                          checked={kept}
                          disabled={kept && remaining === 1}
                          onChange={() =>
                            onToggleStop(original.id, stop.tract_geoid)
                          }
                        />
                        <span
                          className={kept ? undefined : styles.pastStopRemoved}
                        >
                          {stop.name}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const weekdayHeaders = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

function StopCard({
  stop,
  name,
  lastDay,
  onSwap,
  onShowOnMap,
}: {
  stop: PlanStop;
  name: string;
  lastDay: number;
  onSwap: (dayA: number, dayB: number) => void;
  onShowOnMap: () => void;
}) {
  const date = dateLabel(stopDateFrom(planFirstSaturday, stop.saturday));
  return (
    <li className={styles.card}>
      <p className={styles.cardDay}>
        Saturday {stop.saturday}
        <span className={styles.cardDate}> · {date}</span>
      </p>
      <h2 className={styles.cardTitle}>{name}</h2>
      <p className={styles.cardReason}>{stop.reason}</p>
      <div className={styles.cardActions}>
        <button
          type="button"
          className={styles.textButton}
          onClick={onShowOnMap}
        >
          Show on map
        </button>
        <button
          type="button"
          className={styles.textButton}
          disabled={stop.saturday === 1}
          onClick={() => onSwap(stop.saturday, stop.saturday - 1)}
        >
          Move earlier
        </button>
        <button
          type="button"
          className={styles.textButton}
          disabled={stop.saturday === lastDay}
          onClick={() => onSwap(stop.saturday, stop.saturday + 1)}
        >
          Move later
        </button>
      </div>
    </li>
  );
}

type CalendarEntry = {
  key: string;
  date: Date;
  label: string;
  current: boolean;
  onOpen: () => void;
};

const countyShortNames: Record<PastPlan["county"], string> = {
  bronx: "Bronx",
  fulton: "Fulton",
};

/**
 * December 2026, with one stop per county each Saturday. The current plan
 * takes the place of its county's sample plan.
 */
function CalendarMonth({
  ws,
  onInspectOnMap,
  onOpenPastPlan,
}: {
  ws: ClinicWorkspaceState;
  onInspectOnMap: (geoid: string) => void;
  onOpenPastPlan: (past: PastPlan) => void;
}) {
  const currentStops = ws.plan?.stops ?? [];
  const entries: CalendarEntry[] = currentStops.map((stop) => ({
    key: `current-${stop.saturday}`,
    date: stopDateFrom(planFirstSaturday, stop.saturday),
    label: `${countyShortNames[ws.county]} · ${stopName(stop.tract_geoid, ws.tractIndex)}`,
    current: true,
    onOpen: () => onInspectOnMap(stop.tract_geoid),
  }));
  for (const sample of decemberPlans) {
    if (currentStops.length > 0 && sample.county === ws.county) continue;
    for (const stop of sample.plan.stops) {
      entries.push({
        key: `${sample.id}-${stop.saturday}`,
        date: stopDateFrom(sample.firstSaturday, stop.saturday),
        label: `${countyShortNames[sample.county]} · ${stop.name}`,
        current: false,
        onOpen: () => onOpenPastPlan(sample),
      });
    }
  }
  const monthStart = new Date(calendarMonth.year, calendarMonth.month, 1);
  const monthEnd = new Date(calendarMonth.year, calendarMonth.month + 1, 0);
  const cells: (Date | null)[] = Array.from(
    { length: monthStart.getDay() },
    () => null,
  );
  for (
    let day = new Date(monthStart);
    day <= monthEnd;
    day.setDate(day.getDate() + 1)
  ) {
    cells.push(new Date(day));
  }
  const title = monthStart.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  return (
    <div className={styles.calendar}>
      <p className={styles.calendarTitle}>{title}</p>
      <div className={styles.calendarGrid}>
        {weekdayHeaders.map((label) => (
          <span key={label} className={styles.calendarHead}>
            {label}
          </span>
        ))}
        {cells.map((date, index) => {
          const dayEntries = date
            ? entries.filter(
                (entry) => entry.date.toDateString() === date.toDateString(),
              )
            : [];
          return (
            <div
              key={index}
              className={date ? styles.calendarCell : styles.calendarBlank}
            >
              {date && (
                <span className={styles.calendarNumber}>{date.getDate()}</span>
              )}
              {dayEntries.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className={
                    entry.current
                      ? styles.calendarCurrent
                      : styles.calendarSample
                  }
                  onClick={entry.onOpen}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <p className={styles.calendarLegend}>
        Yellow: the current plan. Outlined: sample plans. Select a stop to open
        it on the map.
      </p>
    </div>
  );
}

/**
 * The draft plan as one card per Saturday, or as a month calendar. The
 * chat stays open beside it, so the user can ask for changes.
 */
export function ScheduleScreen({
  ws,
  onInspectOnMap,
  onOpenPastPlan,
  removedStops,
  onTogglePastStop,
}: ScheduleScreenProps) {
  const [view, setView] = useState<ScheduleView>(
    ws.plan?.stops.length ? "list" : "calendar",
  );
  const stops = ws.plan?.stops ?? [];
  const lastDay = stops.at(-1)?.saturday ?? stops.length;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Schedule</h1>
          <p className={styles.subtitle}>
            {stops.length === 0
              ? ws.countyLabel
              : ws.approved
                ? `Approved plan for ${ws.countyLabel}.`
                : `Draft plan for ${ws.countyLabel}. Nothing is final until you approve it.`}
          </p>
        </div>
        {
          <div
            className={styles.toggle}
            role="group"
            aria-label="Schedule view"
          >
            {(["list", "calendar"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={
                  view === option ? styles.toggleActive : styles.toggleButton
                }
                aria-pressed={view === option}
                onClick={() => setView(option)}
              >
                {option === "list" ? "Cards" : "Calendar"}
              </button>
            ))}
          </div>
        }
      </header>

      {ws.auditStale && stops.length > 0 && (
        <div className={styles.notice}>
          <p>You changed the stops. Check them again before you approve.</p>
          <button
            type="button"
            className={styles.textButton}
            disabled={ws.auditingCustom}
            onClick={() => void ws.reAuditCustomStops()}
          >
            {ws.auditingCustom ? "Checking" : "Check stops again"}
          </button>
        </div>
      )}

      {stops.length === 0 && view === "list" && (
        <p className={styles.empty}>
          No plan yet. Pick a filter in the chat to start one.
        </p>
      )}

      {stops.length > 0 && view === "list" && (
        <ol className={styles.cards}>
          {stops.map((stop) => (
            <StopCard
              key={`${stop.saturday}-${stop.tract_geoid}`}
              stop={stop}
              name={stopName(stop.tract_geoid, ws.tractIndex)}
              lastDay={lastDay}
              onSwap={ws.swapStopDays}
              onShowOnMap={() => onInspectOnMap(stop.tract_geoid)}
            />
          ))}
        </ol>
      )}

      {view === "calendar" && (
        <CalendarMonth
          ws={ws}
          onInspectOnMap={onInspectOnMap}
          onOpenPastPlan={onOpenPastPlan}
        />
      )}

      <PastPlans
        removedStops={removedStops}
        onToggleStop={onTogglePastStop}
        onOpen={onOpenPastPlan}
      />
    </div>
  );
}
