import type { ChatComponent, ChatErrorCode, ChatTurn } from "@/lib/chat-types";
import type { AgentPlan, CountyKey } from "@/lib/map-types";
import type { TurnReveal } from "./reveal-timing";

export type RetryableErrorCode = Exclude<ChatErrorCode, "bad_request" | "session_lost">;

/**
 * A turn with `reveal` set arrived live in this session and has not
 * finished its entry motion yet. The thread clears the plan after the
 * motion, so a later render shows the turn at once.
 */
export type ThreadItem =
  | { type: "turn"; turn: ChatTurn; reveal?: TurnReveal }
  | { type: "error"; id: string; code: RetryableErrorCode; message: string }
  | { type: "sessionNote"; id: string }
  | { type: "plan"; id: string; plan: AgentPlan; county: CountyKey };

export function latestComponent(items: readonly ThreadItem[]): ChatComponent | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.type === "turn" && item.turn.components.length > 0) {
      return item.turn.components.at(-1);
    }
  }
  return undefined;
}

export function latestOfKind<K extends ChatComponent["kind"]>(
  items: readonly ThreadItem[],
  kind: K,
): Extract<ChatComponent, { kind: K }> | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.type !== "turn") {
      continue;
    }
    const match = item.turn.components.findLast((component) => component.kind === kind);
    if (match) {
      return match as Extract<ChatComponent, { kind: K }>;
    }
  }
  return undefined;
}
