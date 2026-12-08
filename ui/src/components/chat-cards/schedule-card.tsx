"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons/icons";
import type { ScheduleComponent, ScheduleDay } from "@/lib/chat-types";
import styles from "./cards.module.css";

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const countFormat = new Intl.NumberFormat("en-US");

export function formatDay(date: string): string {
  return dayFormat.format(new Date(date));
}

function reachText(day: ScheduleDay): string {
  return `${countFormat.format(day.reach)} ${day.reachUnit}`;
}

type ScheduleCardProps = {
  component: ScheduleComponent;
  onRetrySave: () => void;
  disabled?: boolean;
};

export function ScheduleCard({ component, onRetrySave, disabled = false }: ScheduleCardProps) {
  const [comingSoon, setComingSoon] = useState(false);
  const dayCount = component.days.length;

  return (
    <section className={`${styles.card} ${styles.padded}`} aria-label="Schedule">
      {component.saved ? (
        <p className={styles.scheduleHeading}>
          <CheckIcon size={18} />
          Added {dayCount} {dayCount === 1 ? "day" : "days"} to your schedule
        </p>
      ) : (
        <div className={styles.unsaved}>
          <p className={styles.scheduleHeading}>Not saved yet</p>
          <button type="button" className={styles.pill} onClick={onRetrySave} disabled={disabled}>
            Retry
          </button>
        </div>
      )}
      <ul className={styles.tiles}>
        {component.days.map((day) => (
          <li key={`${day.date}-${day.label}`} className={styles.tile} aria-label={`${formatDay(day.date)}, ${day.label}, reaches ${reachText(day)}`}>
            <span className={styles.tileDate}>{formatDay(day.date)}</span>
            <span className={styles.tileReach}>{reachText(day)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.actions}>
        <button type="button" className={styles.pill} onClick={() => setComingSoon(true)}>
          Open schedule
        </button>
        <button type="button" className={styles.pill} onClick={() => setComingSoon(true)}>
          Make the flyers
        </button>
      </div>
      <p className={styles.note} role="status">
        {comingSoon ? "Coming soon" : ""}
      </p>
    </section>
  );
}
