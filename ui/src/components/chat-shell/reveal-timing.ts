import type { ChatTurn } from "@/lib/chat-types";

const wordGapMs = 18;
const maxTextMs = 900;
const fadeMs = 200;
const cardMs = 260;
const settleMarginMs = 100;

export type TurnReveal = {
  startMs: number;
  textStartMs: number;
  wordGapMs: number;
  cardStartMs: number;
  endMs: number;
};

/**
 * Splits text into words and the white space between them. Odd indexes
 * hold the white space, so the caller can wrap only the words.
 */
export function splitWords(text: string): string[] {
  return text.split(/(\s+)/);
}

function wordCount(text: string): number {
  return splitWords(text).filter((part, index) => index % 2 === 0 && part.length > 0).length;
}

/**
 * Plans the entry motion of one turn that starts at `startMs`. The
 * block and its label fade first. Then the words appear 18 ms apart, and
 * the full text takes at most 900 ms. Cards start when the text ends.
 * `fadeMs` and `cardMs` match the CSS tokens `--motion-base` and
 * `--motion-card`.
 */
export function planReveal(turn: ChatTurn, startMs: number): TurnReveal {
  if (turn.author === "you") {
    const endMs = startMs + fadeMs;
    return { startMs, textStartMs: startMs, wordGapMs: 0, cardStartMs: endMs, endMs };
  }
  const words = wordCount(turn.text);
  const gap = words > 1 ? Math.min(wordGapMs, (maxTextMs - fadeMs) / (words - 1)) : 0;
  const textStartMs = startMs + fadeMs;
  const cardStartMs = words > 0 ? textStartMs + (words - 1) * gap + fadeMs : textStartMs;
  const hasCards = turn.components.length > 0 || turn.invalidComponent === true;
  return { startMs, textStartMs, wordGapMs: gap, cardStartMs, endMs: hasCards ? cardStartMs + cardMs : cardStartMs };
}

/**
 * Plans the turns of one reply so that each turn starts when the one
 * before it ends.
 */
export function planReplyReveals(turns: readonly ChatTurn[]): TurnReveal[] {
  const plans: TurnReveal[] = [];
  let startMs = 0;
  for (const turn of turns) {
    const plan = planReveal(turn, startMs);
    plans.push(plan);
    startMs = plan.endMs;
  }
  return plans;
}

export function settleDelayMs(reveal: TurnReveal): number {
  return reveal.endMs + settleMarginMs;
}
