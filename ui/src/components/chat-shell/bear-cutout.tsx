import styles from "./shell.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

type BearCutoutProps = {
  mood: BearMood;
  onBearDone: () => void;
  panelOpen: boolean;
  panelId: string;
  onTogglePanel: () => void;
};

/**
 * Pins the bear at the top center of the chat on wide screens, as in the
 * Muse mock. The chat scrolls under it and fades out before it reaches
 * the bear. The bear is the button that opens the side panel. When the
 * panel opens, the bear leaves the chat and appears in the panel, so
 * the page shows only one bear.
 */
export function BearCutout({ mood, onBearDone, panelOpen, panelId, onTogglePanel }: BearCutoutProps) {
  return (
    <button
      type="button"
      className={panelOpen ? `${styles.cutout} ${styles.cutoutAway}` : styles.cutout}
      aria-expanded={panelOpen}
      aria-controls={panelId}
      aria-label="Show plan"
      aria-hidden={panelOpen}
      tabIndex={panelOpen ? -1 : 0}
      onClick={onTogglePanel}
    >
      <TopBear mood={panelOpen ? "idle" : mood} restSize={64} activeSize={88} onDone={onBearDone}>
        <span className={styles.cutoutName}>Cubby</span>
      </TopBear>
    </button>
  );
}
