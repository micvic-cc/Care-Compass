"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Bear, BearAvatar } from "@/components/bear/bear";
import styles from "./top-bear.module.css";
import type { BearMood } from "./use-bear-mood";

type TopBearProps = {
  mood: BearMood;
  restSize: number;
  activeSize: number;
  onDone: () => void;
  children?: ReactNode;
};

const moodFadeMs = 400;

function MoodArt({ mood, size, onDone }: { mood: BearMood; size: number; onDone?: () => void }) {
  if (mood === "idle") {
    return <BearAvatar size={size} />;
  }
  return <Bear animation={mood === "working" ? "map" : "clipboard"} size={size} onFinish={onDone} />;
}

/**
 * Keeps the last mood on screen for one fade after the mood changes, so
 * the old art can fade out while the new art fades in.
 */
function useLeavingMood(mood: BearMood): BearMood | null {
  const [shown, setShown] = useState(mood);
  const [leaving, setLeaving] = useState<BearMood | null>(null);

  if (mood !== shown) {
    setLeaving(shown);
    setShown(mood);
  }

  useEffect(() => {
    if (leaving === null) {
      return;
    }
    const timer = window.setTimeout(() => setLeaving(null), moodFadeMs);
    return () => window.clearTimeout(timer);
  }, [leaving, shown]);

  return leaving;
}

function sizeVariables(restSize: number, activeSize: number): CSSProperties {
  return {
    "--top-bear-rest": `${restSize}px`,
    "--top-bear-active": `${activeSize}px`,
    "--top-bear-rest-scale": restSize / activeSize,
  } as CSSProperties;
}

/**
 * Shows the one bear at the top center of the chat. Idle shows the still
 * portrait. While the agents work, the circle grows and plays the map
 * animation. When the reply arrives, it plays the clipboard once and
 * shrinks back. Each change of mood fades the old art out and the new
 * art in. The circle draws at the active size and scales down at
 * rest, so the growth uses only a transform and the image stays sharp.
 * The caption under the circle moves down with the growth.
 */
export function TopBear({ mood, restSize, activeSize, onDone, children }: TopBearProps) {
  const leavingMood = useLeavingMood(mood);
  return (
    <span className={styles.topBear} data-mood={mood} style={sizeVariables(restSize, activeSize)}>
      <span className={styles.frame}>
        <span className={styles.circle}>
          {leavingMood !== null && (
            <span key={`leaving-${leavingMood}`} className={styles.leaving} aria-hidden="true">
              <MoodArt mood={leavingMood} size={activeSize} />
            </span>
          )}
          <span key={mood} className={styles.entering}>
            <MoodArt mood={mood} size={activeSize} onDone={onDone} />
          </span>
        </span>
      </span>
      {children && <span className={styles.caption}>{children}</span>}
    </span>
  );
}
