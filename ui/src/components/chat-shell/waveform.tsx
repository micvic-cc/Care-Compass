"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import styles from "./composer.module.css";

const barCount = 120;
const barPitch = 6;
const floorHeight = 2;
const attack = 0.6;
const release = 0.25;
const stepMs = 70;
const barKeys = Array.from({ length: barCount }, (_, index) => index);
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

/**
 * Draws the voice level as thin bars that fill in from the right edge and
 * move slowly to the left. The bar row starts empty. Every 70 ms a new bar
 * with the smoothed level comes in on the right, and between steps the row
 * glides left by one bar, so the motion is continuous. The level rises
 * fast and falls slower, so the bars do not flicker. Under reduced motion
 * the row moves in steps without the glide. The loop stops on unmount.
 */
export function Waveform({ readLevel }: { readLevel: () => number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const read = useEffectEvent(readLevel);

  useEffect(() => {
    const container = containerRef.current;
    const strip = stripRef.current;
    if (!container || !strip) {
      return;
    }
    const bars = Array.from(strip.children, (child) => child as HTMLElement);
    const levels: (number | null)[] = new Array(barCount).fill(null);
    const glide = !window.matchMedia(reducedMotionQuery).matches;
    let smoothed = 0;
    let frame = 0;
    let lastStep = performance.now();

    function step() {
      const target = read();
      smoothed += (target - smoothed) * (target > smoothed ? attack : release);
      levels.shift();
      levels.push(smoothed);
      const span = Math.max(0, container!.clientHeight - floorHeight);
      bars.forEach((bar, index) => {
        const level = levels[index];
        bar.style.opacity = level === null ? "0" : "1";
        bar.style.height = `${floorHeight + (level ?? 0) * span}px`;
      });
    }

    function draw(now: number) {
      frame = window.requestAnimationFrame(draw);
      if (now - lastStep >= stepMs) {
        lastStep = now;
        step();
      }
      const progress = glide ? Math.min(1, (now - lastStep) / stepMs) : 1;
      strip!.style.transform = `translateX(${(1 - progress) * barPitch}px)`;
    }

    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={containerRef} className={styles.waveform} aria-hidden="true">
      <div ref={stripRef} className={styles.strip}>
        {barKeys.map((key) => (
          <span key={key} className={styles.bar} />
        ))}
      </div>
    </div>
  );
}
