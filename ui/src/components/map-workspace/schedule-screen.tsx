"use client";

import { type PastPlan, pastPlans } from "@/lib/past-plans";
import { useState } from "react";
import { stopName } from "@/components/chat-shell/plan-view";
import type { PlanStop, TractProperties } from "@/lib/map-types";
import styles from "./schedule.module.css";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";

type ScheduleView = "list" | "calendar";

type ScheduleScreenProps = {
  ws: ClinicWorkspaceState;
  onInspectOnMap: (geoid: string) => void;
  onOpenPastPlan: (past: PastPlan) => void;
};

const countyNames: Record<PastPlan["county"], string> = { bronx: "The Bronx, NY", fulton: "Fulton County, GA" };

function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function PastPlans({ onOpen }: { onOpen: (past: PastPlan) => void }) {
  return (
    <section className={styles.past}>
      <h2 className={styles.pastTitle}>Past plans</h2>
      <p className={styles.pastNote}>Sample plans for the demo. The stops and figures are real tracts.</p>
      <ul className={styles.pastList}>
        {pastPlans.map((past) => (
          <li key={past.id} className={styles.pastRow}>
            <div>
              <p className={styles.pastName}>{past.title}</p>
              <p className={styles.pastMeta}>
                {countyNames[past.county]} · from {formatDate(past.firstSaturday)} · {past.plan.stops.length} stops ·{" "}
                {past.status === "approved" ? "Approved" : "Draft"}
              </p>
            </div>
            <button type="button" className={styles.textButton} onClick={() => onOpen(past)}>
              Open
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const weekdayHeaders = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function stopDate(tract: TractProperties | undefined): Date | null {
  return tract?.target_saturday_date ? new Date(`${tract.target_saturday_date}T00:00:00`) : null;
}

function dateLabel(date: Date | null): string | null {
  return date ? date.toLocaleDateString("en-US", { month: "long", day: "numeric" }) : null;
}

function StopCard({
  stop,
  tract,
  name,
  lastDay,
  onSwap,
  onShowOnMap,
}: {
  stop: PlanStop;
  tract: TractProperties | undefined;
  name: string;
  lastDay: number;
  onSwap: (dayA: number, dayB: number) => void;
  onShowOnMap: () => void;
}) {
  const date = dateLabel(stopDate(tract));
  return (
    <li className={styles.card}>
      <p className={styles.cardDay}>
        Saturday {stop.saturday}
        {date && <span className={styles.cardDate}> · {date}</span>}
      </p>
      <h2 className={styles.cardTitle}>{name}</h2>
      <p className={styles.cardReason}>{stop.reason}</p>
      <div className={styles.cardActions}>
        <button type="button" className={styles.textButton} onClick={onShowOnMap}>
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

function CalendarMonth({ stops, ws }: { stops: PlanStop[]; ws: ClinicWorkspaceState }) {
  const dated = stops.flatMap((stop) => {
    const date = stopDate(ws.tractIndex.get(stop.tract_geoid));
    return date ? [{ stop, date }] : [];
  });
  if (dated.length === 0) {
    return <p className={styles.empty}>The agents did not return dates for these stops.</p>;
  }
  const first = dated[0].date;
  const monthStart = new Date(first.getFullYear(), first.getMonth(), 1);
  const lastDate = dated.at(-1)!.date;
  const monthEnd = new Date(lastDate.getFullYear(), lastDate.getMonth() + 1, 0);
  const cells: (Date | null)[] = Array.from({ length: monthStart.getDay() }, () => null);
  for (let day = new Date(monthStart); day <= monthEnd; day.setDate(day.getDate() + 1)) {
    cells.push(new Date(day));
  }
  const byDay = new Map(dated.map(({ stop, date }) => [date.toDateString(), stop]));
  const title = monthStart.toLocaleDateString("en-US", { month: "long", year: "numeric" });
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
          const stop = date ? byDay.get(date.toDateString()) : undefined;
          return (
            <div key={index} className={stop ? styles.calendarStop : styles.calendarCell}>
              {date && <span className={styles.calendarNumber}>{date.getDate()}</span>}
              {stop && <span className={styles.calendarName}>{stopName(stop.tract_geoid, ws.tractIndex)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The draft plan as one card per Saturday, or as a month calendar. The
 * chat stays open beside it, so the user can ask for changes.
 */
export function ScheduleScreen({ ws, onInspectOnMap, onOpenPastPlan }: ScheduleScreenProps) {
  const [view, setView] = useState<ScheduleView>("list");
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
        {stops.length > 0 && (
          <div className={styles.toggle} role="group" aria-label="Schedule view">
            {(["list", "calendar"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={view === option ? styles.toggleActive : styles.toggleButton}
                aria-pressed={view === option}
                onClick={() => setView(option)}
              >
                {option === "list" ? "Cards" : "Calendar"}
              </button>
            ))}
          </div>
        )}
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

      {stops.length === 0 && <p className={styles.empty}>No plan yet. Pick a filter in the chat to start one.</p>}

      {stops.length > 0 && view === "list" && (
        <ol className={styles.cards}>
          {stops.map((stop) => (
            <StopCard
              key={`${stop.saturday}-${stop.tract_geoid}`}
              stop={stop}
              tract={ws.tractIndex.get(stop.tract_geoid)}
              name={stopName(stop.tract_geoid, ws.tractIndex)}
              lastDay={lastDay}
              onSwap={ws.swapStopDays}
              onShowOnMap={() => onInspectOnMap(stop.tract_geoid)}
            />
          ))}
        </ol>
      )}

      {stops.length > 0 && view === "calendar" && <CalendarMonth stops={stops} ws={ws} />}

      <PastPlans onOpen={onOpenPastPlan} />
    </div>
  );
}
