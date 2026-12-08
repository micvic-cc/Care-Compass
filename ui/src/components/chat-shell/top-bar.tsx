import { Bear, BearAvatar } from "@/components/bear/bear";
import { CalendarIcon, PlusIcon } from "@/components/icons/icons";
import type { ChatSource } from "@/lib/chat-types";
import styles from "./shell.module.css";

type TopBarProps = {
  source?: ChatSource;
  sessionId?: string;
  onNewPlan: () => void;
  onOpenSchedule: () => void;
};

function sourceLabel(source?: ChatSource, sessionId?: string): string {
  if (source === "mock") {
    return "Mock agent";
  }
  if (source === "agent") {
    return sessionId ? `Live agent, session ${sessionId.slice(0, 8)}` : "Live agent";
  }
  return "Clinic plan";
}

/**
 * The bar above the chat. Wide screens show the agent source and a "New
 * plan" button. Phones show the bear in the middle, with round buttons
 * for a new plan and for the schedule on each side.
 */
export function TopBar({ source, sessionId, onNewPlan, onOpenSchedule }: TopBarProps) {
  return (
    <header className={styles.topBar}>
      <span className={`${styles.label} ${styles.wideOnly}`}>{sourceLabel(source, sessionId)}</span>
      <button type="button" className={`${styles.roundButton} ${styles.narrowOnly}`} aria-label="New plan" onClick={onNewPlan}>
        <PlusIcon size={18} />
      </button>
      <div className={`${styles.bearChip} ${styles.narrowOnly}`}>
        <BearAvatar size={56} />
        <span className={styles.bearName}>Nurse Bear</span>
      </div>
      <button type="button" className={`${styles.roundButton} ${styles.narrowOnly}`} aria-label="Schedule" onClick={onOpenSchedule}>
        <CalendarIcon size={18} />
      </button>
      <button type="button" className={`${styles.newPlan} ${styles.wideOnly}`} onClick={onNewPlan}>
        New plan
      </button>
    </header>
  );
}

export function ComingSoon({ label }: { label: string }) {
  return (
    <div className={styles.comingSoon}>
      <Bear animation="idle" size={160} />
      <h1 className={styles.comingSoonTitle}>{label}</h1>
      <p className={styles.label}>Coming soon</p>
    </div>
  );
}
