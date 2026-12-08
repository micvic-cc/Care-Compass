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
 * the bear. The bear is the button that opens and closes the side
 * panel, and it stays in view when the panel is open.
 */
export function BearCutout({ mood, onBearDone, panelOpen, panelId, onTogglePanel }: BearCutoutProps) {
  return (
    <button
      type="button"
      className={styles.cutout}
      aria-expanded={panelOpen}
      aria-controls={panelId}
      aria-label={panelOpen ? "Hide plan" : "Show plan"}
      onClick={onTogglePanel}
    >
      <TopBear mood={mood} restSize={64} activeSize={88} onDone={onBearDone}>
        <span className={styles.cutoutName}>Nurse Bear</span>
      </TopBear>
    </button>
  );
}
