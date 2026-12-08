import { Bear } from "@/components/bear/bear";
import { CalendarIcon } from "@/components/icons/icons";
import type { ChatSource } from "@/lib/chat-types";
import type { CountyKey } from "@/lib/map-types";
import styles from "./shell.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

type TopBarProps = {
  source?: ChatSource;
  sessionId?: string;
  county?: CountyKey;
  onCountyChange?: (county: CountyKey) => void;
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
  return "Care Compass";
}

/**
 * The bar above the chat. Wide screens show the agent source. Phones show
 * the bear in the middle and a round schedule button on the right. Phones
 * have no side panel, so this bear is not a button. The app keeps one
 * long chat, so there is no button to start a new plan.
 */
export function TopBar({
  source,
  sessionId,
  county = "bronx",
  onCountyChange,
  bearMood,
  onBearDone,
  onOpenSchedule,
}: TopBarProps) {
  return (
    <header className={styles.topBar}>
      <div className={styles.topBarLeft}>
        <span className={`${styles.label} ${styles.wideOnly}`}>{sourceLabel(source, sessionId)}</span>
        {onCountyChange && (
          <div className={styles.countyPicker} role="group" aria-label="Select neighborhood county">
            <button
              type="button"
              className={county === "bronx" ? styles.countyPillActive : styles.countyPill}
              aria-pressed={county === "bronx"}
              onClick={() => onCountyChange("bronx")}
            >
              <span className={styles.wideOnly}>The Bronx, NY</span>
              <span className={styles.narrowOnly}>Bronx</span>
            </button>
            <button
              type="button"
              className={county === "fulton" ? styles.countyPillActive : styles.countyPill}
              aria-pressed={county === "fulton"}
              onClick={() => onCountyChange("fulton")}
            >
              <span className={styles.wideOnly}>Fulton, GA</span>
              <span className={styles.narrowOnly}>Fulton</span>
            </button>
          </div>
        )}
      </div>
      <div className={`${styles.bearChip} ${styles.narrowOnly}`}>
        <TopBear mood={bearMood} restSize={52} activeSize={68} onDone={onBearDone}>
          <span className={styles.bearName}>Cubby</span>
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
