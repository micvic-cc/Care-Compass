"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Moves an element from its old place to its new place with a CSS
 * transition. The element keeps its inline transition only until the
 * move ends, so a later drag follows the pointer without delay.
 */
function playMove(element: HTMLElement, deltaY: number) {
  element.style.transition = "none";
  element.style.transform = `translateY(${deltaY}px)`;
  void element.offsetHeight;
  element.style.transition = "transform var(--motion-base) var(--ease-out)";
  element.style.transform = "";
  const clear = () => {
    element.style.transition = "";
  };
  element.addEventListener("transitionend", clear, { once: true });
  element.addEventListener("transitioncancel", clear, { once: true });
}

/**
 * Animates list rows to their new places after a reorder with the FLIP
 * method (first, last, invert, play). Call `capture` just before the
 * order changes. The row that the user drags is skipped, because it
 * follows the pointer.
 */
export function useFlip(order: readonly string[], skipId: string | null, rows: RefObject<Map<string, HTMLElement>>) {
  const capturedTops = useRef<Map<string, number> | null>(null);

  function capture() {
    capturedTops.current = new Map(
      order.map((id) => [id, rows.current.get(`${id}:row`)?.getBoundingClientRect().top ?? 0]),
    );
  }

  useLayoutEffect(() => {
    const tops = capturedTops.current;
    if (!tops) {
      return;
    }
    capturedTops.current = null;
    for (const id of order) {
      const element = rows.current.get(`${id}:row`);
      const oldTop = tops.get(id);
      if (!element || oldTop === undefined || id === skipId) {
        continue;
      }
      const deltaY = oldTop - element.getBoundingClientRect().top;
      if (Math.abs(deltaY) >= 1) {
        playMove(element, deltaY);
      }
    }
  }, [order, skipId, rows]);

  return capture;
}
