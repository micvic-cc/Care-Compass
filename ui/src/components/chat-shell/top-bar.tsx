import { Bear, BearAvatar } from "@/components/bear/bear";
import type { ChatSource } from "@/lib/chat-types";
import styles from "./shell.module.css";

type TopBarProps = {
  source?: ChatSource;
  sessionId?: string;
  onNewPlan: () => void;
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

export function TopBar({ source, sessionId, onNewPlan }: TopBarProps) {
  return (
    <header className={styles.topBar}>
      <div className={styles.identity}>
        <span className={styles.mobileOnly}>
          <BearAvatar size={40} />
        </span>
        <div className={styles.identityText}>
          <span className={`${styles.name} ${styles.mobileOnly}`}>Nurse Bear</span>
          <span className={styles.label}>{sourceLabel(source, sessionId)}</span>
        </div>
      </div>
      <button type="button" className={styles.newPlan} onClick={onNewPlan}>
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
