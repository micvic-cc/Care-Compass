"use client";

import type { CSSProperties, ReactNode } from "react";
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
 * shrinks back. The circle draws at the active size and scales down at
 * rest, so the growth uses only a transform and the image stays sharp.
 * The caption under the circle moves down with the growth.
 */
export function TopBear({ mood, restSize, activeSize, onDone, children }: TopBearProps) {
  return (
    <span className={styles.topBear} data-mood={mood} style={sizeVariables(restSize, activeSize)}>
      <span className={styles.frame}>
        <span className={styles.circle}>
          {mood === "idle" ? (
            <BearAvatar size={activeSize} />
          ) : (
            <Bear animation={mood === "working" ? "map" : "clipboard"} size={activeSize} onFinish={onDone} />
          )}
        </span>
      </span>
      {children && <span className={styles.caption}>{children}</span>}
    </span>
  );
}
