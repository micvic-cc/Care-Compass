"use client";

import { useState } from "react";

export type BearMood = "idle" | "working" | "done";

/**
 * Follows the reply cycle for the top center bear. The bear works while
 * a reply is pending. When the reply arrives, it plays the clipboard
 * once, and `finish` returns it to the still portrait. A failed reply
 * returns it to the portrait at once.
 */
export function useBearMood(pending: boolean, replied: boolean): [BearMood, () => void] {
  const [mood, setMood] = useState<BearMood>("idle");
  const [wasPending, setWasPending] = useState(pending);

  if (pending !== wasPending) {
    setWasPending(pending);
    setMood(pending ? "working" : replied ? "done" : "idle");
  }

  return [mood, () => setMood("idle")];
}
