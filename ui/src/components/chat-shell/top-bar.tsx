import { Bear } from "@/components/bear/bear";
import { CalendarIcon } from "@/components/icons/icons";
import type { ChatSource } from "@/lib/chat-types";
import styles from "./shell.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

type TopBarProps = {
  source?: ChatSource;
  sessionId?: string;
  bearMood: BearMood;
  onBearDone: () => void;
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
 * The bar above the chat. Wide screens show the agent source. Phones show
 * the bear in the middle and a round schedule button on the right. Phones
 * have no side panel, so this bear is not a button. The app keeps one
 * long chat, so there is no button to start a new plan.
 */
export function TopBar({ source, sessionId, bearMood, onBearDone, onOpenSchedule }: TopBarProps) {
  return (
    <header className={styles.topBar}>
      <span className={`${styles.label} ${styles.wideOnly}`}>{sourceLabel(source, sessionId)}</span>
      <span className={`${styles.roundSpacer} ${styles.narrowOnly}`} aria-hidden="true" />
      <div className={`${styles.bearChip} ${styles.narrowOnly}`}>
        <TopBear mood={bearMood} restSize={56} activeSize={72} onDone={onBearDone}>
          <span className={styles.bearName}>Nurse Bear</span>
        </TopBear>
      </div>
      <button type="button" className={`${styles.roundButton} ${styles.narrowOnly}`} aria-label="Schedule" onClick={onOpenSchedule}>
        <CalendarIcon size={18} />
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
