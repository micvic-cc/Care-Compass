"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons/icons";
import type { ScheduleComponent, ScheduleDay } from "@/lib/chat-types";
import styles from "./cards.module.css";

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const countFormat = new Intl.NumberFormat("en-US");
const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });

export function formatDay(date: string): string {
  return dayFormat.format(new Date(date));
}

function reachText(day: ScheduleDay): string {
  return `${countFormat.format(day.reach)} ${day.reachUnit}`;
}

function dayNoun(days: ScheduleDay[]): string {
  const weekdays = new Set(days.map((day) => weekdayFormat.format(new Date(day.date))));
  const [weekday] = weekdays;
  if (weekdays.size === 1) {
    return days.length === 1 ? weekday : `${weekday}s`;
  }
  return days.length === 1 ? "day" : "days";
}

type ScheduleCardProps = {
  component: ScheduleComponent;
  onRetrySave: () => void;
  onOpenSchedule?: () => void;
  onOpenFlyers?: () => void;
  disabled?: boolean;
};

export function ScheduleCard({
  component,
  onRetrySave,
  onOpenSchedule,
  onOpenFlyers,
  disabled = false,
}: ScheduleCardProps) {
  const [fallbackNote, setFallbackNote] = useState(false);

  return (
    <section className={`${styles.card} ${styles.padded}`} aria-label="Schedule">
      {component.saved ? (
        <p className={styles.scheduleHeading}>
          <CheckIcon size={18} />
          Confirmed {component.days.length} {dayNoun(component.days)} — 1 location per day
        </p>
      ) : (
        <div className={styles.unsaved}>
          <p className={styles.unsavedText}>Not saved yet</p>
          <button type="button" className={styles.smallPrimaryPill} onClick={onRetrySave} disabled={disabled}>
            Retry
          </button>
        </div>
      )}
      <ul className={styles.tiles}>
        {component.days.map((day, index) => (
          <li
            key={`${day.date}-${day.label}`}
            className={styles.tile}
            aria-label={`Day ${index + 1}, ${formatDay(day.date)}: ${day.label}, reaches ${reachText(day)}`}
          >
            <span className={styles.tileDay}>Day {index + 1} · {formatDay(day.date)}</span>
            <span className={styles.tilePlace}>{day.label}</span>
            <span className={styles.tileReach}>{reachText(day)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.pill}
          onClick={() => (onOpenSchedule ? onOpenSchedule() : setFallbackNote(true))}
        >
          Open full schedule →
        </button>
        <button
          type="button"
          className={styles.pill}
          onClick={() => (onOpenFlyers ? onOpenFlyers() : setFallbackNote(true))}
        >
          Open bilingual flyers →
        </button>
      </div>
      <p className={styles.note} role="status">
        {fallbackNote ? "Use the Schedule or Flyers tab in the navigation bar." : ""}
      </p>
    </section>
  );
}
