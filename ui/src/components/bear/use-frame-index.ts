"use client";

import { useEffect, useRef, useState } from "react";

type FrameClock = {
  frames: number;
  frameMs: number;
  loop: boolean;
  running: boolean;
  onFinish?: () => void;
};

/**
 * Counts through the frames of one bear animation. A looping animation
 * starts again after the last frame. A one time animation holds the last
 * frame for one frame length and then calls onFinish. The clock waits
 * while running is false, for example when the bear is off screen.
 */
export function useFrameIndex({ frames, frameMs, loop, running, onFinish }: FrameClock): number {
  const [index, setIndex] = useState(0);
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (!running) {
      return;
    }
    const isLast = index === frames - 1;
    const timer = window.setTimeout(() => {
      if (!isLast) {
        setIndex(index + 1);
      } else if (loop) {
        setIndex(0);
      } else {
        onFinishRef.current?.();
      }
    }, frameMs);
    return () => window.clearTimeout(timer);
  }, [index, frames, frameMs, loop, running]);

  return index;
}
