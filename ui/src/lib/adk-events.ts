import type { ChatTurn, ToolCall } from "./chat-types";

type AdkPart = {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
};

export type AdkEvent = {
  id: string;
  author: string;
  content?: { parts?: AdkPart[] };
};

/**
 * Converts ADK (Agent Development Kit) events into chat turns.
 *
 * Each event keeps its author, so the UI can show which agent spoke.
 * Thought parts and tool responses are dropped. Events with no text and
 * no tool call are skipped.
 */
export function toChatTurns(events: AdkEvent[]): ChatTurn[] {
  return events.flatMap((event) => {
    const parts = event.content?.parts ?? [];
    const text = parts
      .filter((part) => part.text && !part.thought)
      .map((part) => part.text)
      .join("")
      .trim();
    const toolCalls: ToolCall[] = parts
      .filter((part) => part.functionCall)
      .map((part) => ({
        name: part.functionCall!.name,
        args: part.functionCall!.args ?? {},
      }));
    if (!text && toolCalls.length === 0) {
      return [];
    }
    return [{ id: event.id, author: event.author, text, toolCalls }];
  });
}
