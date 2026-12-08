import { toChatTurns, type AdkEvent } from "./adk-events";
import { isChatErrorCode } from "./chat-errors";
import type { ChatErrorCode, ChatTurn } from "./chat-types";
import { mockMapPayload, mockRankingPayload, mockSchedulePayload, mockStops } from "./mock-plan";
import { parseTypedOrder } from "./typed-order";

export type MockReply = { kind: "turns"; turns: ChatTurn[] } | { kind: "error"; code: ChatErrorCode };

export const slowHookDelayMs = 25_000;

const failHookPattern = /#fail:([a-z_]+)/;
const orderPrefixPattern = /^use this order:\s*/i;
const saveAgainPattern = /save the schedule again/i;

export function mockFailCode(message: string): ChatErrorCode | null {
  const code = message.match(failHookPattern)?.[1];
  return isChatErrorCode(code) ? code : null;
}

export function hasSlowHook(message: string): boolean {
  return message.includes("#slow");
}

function withoutHooks(message: string): string {
  return message.replace(/#[a-z]+(?::[a-z_]+)?/g, "").trim();
}

function textPart(text: string) {
  return { text };
}

function responsePart(name: string, response: unknown) {
  return { functionResponse: { name, response } };
}

function planEvents(stamp: number, message: string): AdkEvent[] {
  const mapPayload = message.includes("#badcard") ? { title: "Broken map", stops: [{ rank: 1 }] } : mockMapPayload();
  return [
    {
      id: `${stamp}-planner`,
      author: "planner",
      content: {
        parts: [
          textPart(`Here are four Saturday stops for "${withoutHooks(message)}". Darker tracts need the van more.`),
          { functionCall: { name: "rank_tracts", args: { county: "Fulton", limit: 4 } } },
        ],
      },
    },
    { id: `${stamp}-planner-map`, author: "planner", content: { parts: [responsePart("show_map", mapPayload)] } },
    {
      id: `${stamp}-planner-ranking`,
      author: "planner",
      content: { parts: [responsePart("propose_ranking", mockRankingPayload())] },
    },
    {
      id: `${stamp}-auditor`,
      author: "auditor",
      content: { parts: [textPart("Stops 1 to 3 pass the equity audit. Stop 4 skews older and better insured. I suggest tract 13121010300.")] },
    },
    {
      id: `${stamp}-explainer`,
      author: "explainer",
      content: { parts: [textPart("Move the stops until the order looks right, then use it. I will set the schedule.")] },
    },
  ];
}

function scheduleEvents(stamp: number, order: number[], saved: boolean): AdkEvent[] {
  const text = saved
    ? "I set your schedule. Each Saturday runs 9 to 2."
    : "I made your schedule, but the calendar did not save it.";
  return [
    {
      id: `${stamp}-scheduler`,
      author: "explainer",
      content: { parts: [textPart(text), responsePart("set_schedule", mockSchedulePayload(order, saved))] },
    },
  ];
}

function confirmedOrder(message: string): number[] | null {
  const candidate = withoutHooks(message).replace(orderPrefixPattern, "");
  const result = parseTypedOrder(candidate, mockStops.length);
  return result.kind === "valid" ? result.order : null;
}

/**
 * Returns a mock agent reply for one message. The chat uses it when
 * AGENT_URL is not set. All numbers are invented.
 *
 * A message with an order of stops returns a schedule. Any other message
 * returns a plan with a map and a ranking. Test hooks: "#fail:<code>"
 * returns that error, "#badcard" sends a map with bad data, and
 * "#unsaved" returns a schedule that is not saved. The route handles
 * "#slow".
 */
export function mockReply(message: string): MockReply {
  const failCode = mockFailCode(message);
  if (failCode) {
    return { kind: "error", code: failCode };
  }
  const stamp = Date.now();
  if (saveAgainPattern.test(message)) {
    return { kind: "turns", turns: toChatTurns(scheduleEvents(stamp, mockStops.map((stop) => stop.rank), true)) };
  }
  const order = confirmedOrder(message);
  const events = order
    ? scheduleEvents(stamp, order, !message.includes("#unsaved"))
    : planEvents(stamp, message);
  return { kind: "turns", turns: toChatTurns(events) };
}
