import { matchComponent } from "./component-guards";
import type { ChatComponent, ChatTurn, ToolCall } from "./chat-types";

type AdkPart = {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response?: unknown };
};

export type AdkEvent = {
  id: string;
  author: string;
  content?: { parts?: AdkPart[] };
};

function eventText(parts: AdkPart[]): string {
  return parts
    .filter((part) => part.text && !part.thought)
    .map((part) => part.text)
    .join("")
    .trim();
}

function eventToolCalls(parts: AdkPart[]): ToolCall[] {
  return parts.flatMap((part) =>
    part.functionCall ? [{ name: part.functionCall.name, args: part.functionCall.args ?? {} }] : [],
  );
}

function eventComponents(parts: AdkPart[]): { components: ChatComponent[]; invalidComponent: boolean } {
  const components: ChatComponent[] = [];
  let invalidComponent = false;
  for (const part of parts) {
    if (!part.functionResponse) {
      continue;
    }
    const match = matchComponent(part.functionResponse.name, part.functionResponse.response);
    if (match.kind === "valid") {
      components.push(match.component);
    } else if (match.kind === "invalid") {
      invalidComponent = true;
    }
  }
  return { components, invalidComponent };
}

/**
 * Converts one ADK (Agent Development Kit) event into a chat turn. It
 * returns null when the event has no text, no tool call and no component.
 */
export function toChatTurn(event: AdkEvent): ChatTurn | null {
  const parts = event.content?.parts ?? [];
  const text = eventText(parts);
  const toolCalls = eventToolCalls(parts);
  const { components, invalidComponent } = eventComponents(parts);
  if (!text && toolCalls.length === 0 && components.length === 0 && !invalidComponent) {
    return null;
  }
  const turn: ChatTurn = { id: event.id, author: event.author, text, toolCalls, components };
  return invalidComponent ? { ...turn, invalidComponent } : turn;
}

function mergeTurns(first: ChatTurn, second: ChatTurn): ChatTurn {
  const merged: ChatTurn = {
    id: first.id,
    author: first.author,
    text: [first.text, second.text].filter(Boolean).join("\n\n"),
    toolCalls: [...first.toolCalls, ...second.toolCalls],
    components: [...first.components, ...second.components],
  };
  return first.invalidComponent || second.invalidComponent ? { ...merged, invalidComponent: true } : merged;
}

/**
 * Converts ADK events into chat turns. Each turn keeps its author, so the
 * UI can show which agent spoke. Back to back events from one author join
 * into one turn, because a tool call and its response are one step for
 * the user. Thought parts are dropped.
 */
export function toChatTurns(events: AdkEvent[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const event of events) {
    const turn = toChatTurn(event);
    if (!turn) {
      continue;
    }
    const previous = turns.at(-1);
    if (previous && previous.author === turn.author) {
      turns[turns.length - 1] = mergeTurns(previous, turn);
    } else {
      turns.push(turn);
    }
  }
  return turns;
}
