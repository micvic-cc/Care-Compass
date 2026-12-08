"use client";

import { useEffect, useRef, type RefObject } from "react";
import { settleDelayMs, type TurnReveal } from "./reveal-timing";

const threadScrollSelector = "[data-thread-scroll]";
const bottomGapPx = 24;

/**
 * Scrolls the thread so that a turn that starts to appear is in view.
 * The top of the turn stays below the fade, so a tall turn shows its
 * start first.
 */
function scrollTurnIntoView(element: HTMLElement) {
  const scroller = element.closest<HTMLElement>(threadScrollSelector);
  if (!scroller) {
    return;
  }
  const box = element.getBoundingClientRect();
  const port = scroller.getBoundingClientRect();
  const fadeSize = parseFloat(getComputedStyle(scroller).getPropertyValue("--fade-size")) || 0;
  const delta = Math.min(box.bottom - port.bottom + bottomGapPx, box.top - port.top - fadeSize);
  if (delta > 0) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollBy({ top: delta, behavior: reduced ? "auto" : "smooth" });
  }
}

/**
 * Runs the side effects of the entry motion of a live turn. It scrolls
 * the turn into view when its motion starts, and it tells the thread
 * when the motion ends, so the turn does not animate again later.
 */
export function useTurnReveal(
  turnId: string,
  reveal: TurnReveal | undefined,
  element: RefObject<HTMLElement | null>,
  onRevealed?: (turnId: string) => void,
) {
  const onRevealedRef = useRef(onRevealed);

  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);

  const startMs = reveal?.startMs;
  const settleMs = reveal ? settleDelayMs(reveal) : undefined;

  useEffect(() => {
    if (startMs === undefined || settleMs === undefined) {
      return;
    }
    const startTimer = window.setTimeout(() => {
      if (element.current) {
        scrollTurnIntoView(element.current);
      }
    }, startMs);
    const settleTimer = window.setTimeout(() => onRevealedRef.current?.(turnId), settleMs);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(settleTimer);
    };
  }, [turnId, startMs, settleMs, element]);
}
