"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import styles from "./composer.module.css";

const barCount = 32;
const floorHeight = 2;
const attack = 0.6;
const release = 0.12;
const barKeys = Array.from({ length: barCount }, (_, index) => index);

/**
 * Draws the voice level as thin bars that scroll from right to left. Each
 * frame pushes the smoothed level in from the right and drops the oldest
 * bar on the left. The level rises fast and falls slower, so the bars do
 * not flicker. The bars have no transition, so they react the same way
 * when the user asks for reduced motion. The loop stops on unmount.
 */
export function Waveform({ readLevel }: { readLevel: () => number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const read = useEffectEvent(readLevel);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const bars = Array.from(container.children, (child) => child as HTMLElement);
    const levels = new Array<number>(barCount).fill(0);
    let smoothed = 0;
    let frame = 0;

    function draw() {
      const target = read();
      smoothed += (target - smoothed) * (target > smoothed ? attack : release);
      levels.shift();
      levels.push(smoothed);
      const span = Math.max(0, (container?.clientHeight ?? 0) - floorHeight);
      bars.forEach((bar, index) => {
        bar.style.height = `${floorHeight + levels[index] * span}px`;
      });
      frame = window.requestAnimationFrame(draw);
    }

    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={containerRef} className={styles.waveform} aria-hidden="true">
      {barKeys.map((key) => (
        <span key={key} className={styles.bar} />
      ))}
    </div>
  );
}
