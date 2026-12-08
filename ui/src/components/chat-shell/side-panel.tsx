import { Bear } from "@/components/bear/bear";
import { formatDay } from "@/components/chat-cards/schedule-card";
import { CloseIcon } from "@/components/icons/icons";
import type { RankingComponent, ScheduleComponent } from "@/lib/chat-types";
import styles from "./side-panel.module.css";

type SidePanelProps = {
  ranking?: RankingComponent;
  schedule?: ScheduleComponent;
  pending: boolean;
  onClose: () => void;
};

const countFormat = new Intl.NumberFormat("en-US");

function PlanList({ ranking, schedule }: Pick<SidePanelProps, "ranking" | "schedule">) {
  if (schedule) {
    return (
      <ol className={styles.plan}>
        {schedule.days.map((day) => (
          <li key={`${day.date}-${day.label}`} className={styles.planRow}>
            <span className={styles.planKey}>{formatDay(day.date)}</span>
            <span className={styles.planText}>
              <span>{day.label}</span>
              <span className={styles.planDetail}>
                {countFormat.format(day.reach)} {day.reachUnit}
                {schedule.saved ? "" : ", not saved yet"}
              </span>
            </span>
          </li>
        ))}
      </ol>
    );
  }
  if (ranking) {
    return (
      <ol className={styles.plan}>
        {ranking.items.map((item, index) => (
          <li key={item.id} className={styles.planRow}>
            <span className={styles.planKey}>{index + 1}</span>
            <span className={styles.planText}>
              <span>{item.label}</span>
              <span className={styles.planDetail}>{item.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    );
  }
  return <p className={styles.planEmpty}>No plan yet. Ask for one in the chat.</p>;
}

/**
 * Shows the bear and the current plan beside the chat on wide screens.
 * The schedule wins over the ranking, because it is the later step.
 */
export function SidePanel({ ranking, schedule, pending, onClose }: SidePanelProps) {
  return (
    <aside className={styles.panel} aria-label="Current plan">
      <button type="button" className={styles.close} aria-label="Close plan panel" onClick={onClose}>
        <CloseIcon size={20} />
      </button>
      <div className={styles.profile}>
        <Bear animation={pending ? "map" : "idle"} size={120} />
        <p className={styles.name}>Nurse Bear</p>
        <p className={styles.status}>
          <span className={pending ? styles.dotBusy : styles.dot} aria-hidden="true" />
          {pending ? "Helpers working" : "Ready"}
        </p>
      </div>
      <h2 className={styles.heading}>{schedule ? "Schedule" : "Current plan"}</h2>
      <PlanList ranking={ranking} schedule={schedule} />
    </aside>
  );
}
