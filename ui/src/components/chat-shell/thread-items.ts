import type { ChatComponent, ChatErrorCode, ChatTurn } from "@/lib/chat-types";

export type RetryableErrorCode = Exclude<ChatErrorCode, "bad_request" | "session_lost">;

export type ThreadItem =
  | { type: "turn"; turn: ChatTurn }
  | { type: "error"; id: string; code: RetryableErrorCode; message: string }
  | { type: "sessionNote"; id: string };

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
