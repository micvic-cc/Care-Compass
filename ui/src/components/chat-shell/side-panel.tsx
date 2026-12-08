import { CloseIcon } from "@/components/icons/icons";
import type { RankingComponent, ScheduleComponent } from "@/lib/chat-types";
import styles from "./side-panel.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

export const planPanelId = "plan-panel";

type SidePanelProps = {
  open: boolean;
  ranking?: RankingComponent;
  schedule?: ScheduleComponent;
  pending: boolean;
  bearMood: BearMood;
  canClear: boolean;
  onBearDone: () => void;
  onClear: () => void;
  onClose: () => void;
};

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "UTC" });
const countFormat = new Intl.NumberFormat("en-US");

function PlanRow({ small, large, title, detail }: { small?: string; large: string; title: string; detail: string }) {
  return (
    <li className={styles.planRow}>
      <span className={styles.planKey}>
        {small && <span className={styles.planKeySmall}>{small}</span>}
        <span className={styles.planKeyLarge}>{large}</span>
      </span>
      <span className={styles.planText}>
        <span className={styles.planTitle}>{title}</span>
        <span className={styles.planDetail}>{detail}</span>
      </span>
    </li>
  );
}

function PlanList({ ranking, schedule }: Pick<SidePanelProps, "ranking" | "schedule">) {
  if (schedule) {
    return (
      <ol className={styles.plan}>
        {schedule.days.map((day) => {
          const date = new Date(day.date);
          const reach = `${countFormat.format(day.reach)} ${day.reachUnit}`;
          return (
            <PlanRow
              key={`${day.date}-${day.label}`}
              small={monthFormat.format(date)}
              large={dayFormat.format(date)}
              title={day.label}
              detail={schedule.saved ? reach : `${reach}, not saved yet`}
            />
          );
        })}
      </ol>
    );
  }
  if (ranking) {
    return (
      <ol className={styles.plan}>
        {ranking.items.map((item, index) => (
          <PlanRow key={item.id} small="Day" large={String(index + 1)} title={item.label} detail={item.detail} />
        ))}
      </ol>
    );
  }
  return <p className={styles.planEmpty}>No plan yet. Ask for one in the chat.</p>;
}

/**
 * Shows the bear, its status and the current plan beside the chat on
 * wide screens. When the panel is open, the bear moves here from the top
 * center of the chat and keeps its working and done animations. Clicking
 * the bear closes the panel and sends it back to the chat. The button at
 * the bottom clears the chat. It is off while the chat is empty or a
 * reply is on its way.
 * The schedule wins over the ranking, because it is the later step. The
 * panel stays in the page when it is closed, so it can slide out. A
 * closed panel is inert, so focus and screen readers skip it.
 */
export function SidePanel({ open, ranking, schedule, pending, bearMood, canClear, onBearDone, onClear, onClose }: SidePanelProps) {
  return (
    <div className={open ? `${styles.slot} ${styles.slotOpen}` : styles.slot} inert={!open}>
      <aside id={planPanelId} className={styles.panel} aria-label="Current plan">
        <button type="button" className={styles.close} aria-label="Close plan panel" onClick={onClose}>
          <CloseIcon size={20} />
        </button>
        <div className={styles.profile}>
          <button type="button" className={styles.bearButton} aria-label="Hide plan" onClick={onClose}>
            <TopBear mood={open ? bearMood : "idle"} restSize={96} activeSize={120} onDone={onBearDone} />
          </button>
          <p className={styles.name}>Cubby</p>
          <p className={styles.status}>
            <span className={pending ? styles.dotBusy : styles.dot} aria-hidden="true" />
            {pending ? "3 helpers working" : "Ready"}
          </p>
        </div>
        <PlanList ranking={ranking} schedule={schedule} />
        <button type="button" className={styles.clear} disabled={!canClear} onClick={onClear}>
          Clear chat
        </button>
      </aside>
    </div>
  );
}
