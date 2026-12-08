import { BearAvatar } from "@/components/bear/bear";
import styles from "./shell.module.css";

/**
 * Pins the bear portrait at the top center of the chat on wide screens,
 * as in the Muse mock. The chat scrolls under it and fades out before it
 * reaches the bear. When the side panel is open, the panel shows the
 * bear, so the cutout hides.
 */
export function BearCutout({ hidden }: { hidden: boolean }) {
  return (
    <div className={hidden ? `${styles.cutout} ${styles.cutoutHidden}` : styles.cutout} aria-hidden={hidden || undefined}>
      <BearAvatar size={64} />
      <span className={styles.cutoutName}>Nurse Bear</span>
    </div>
  );
}
