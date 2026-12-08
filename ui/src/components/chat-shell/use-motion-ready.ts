"use client";

import { useEffect, useState } from "react";

/**
 * Turns true two frames after the first render. The side panel reads its
 * open state from localStorage only after hydration, so transitions stay
 * off until then and the panel does not slide when the page loads.
 */
export function useMotionReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setReady(true));
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  return ready;
}
