import { toChatTurns, type AdkEvent } from "./adk-events";
import { isChatErrorCode } from "./chat-errors";
import type { ChatErrorCode, ChatTurn } from "./chat-types";
import type { CountyKey } from "./map-types";
import { mockMapPayload, mockRankingPayload, mockSchedulePayload, mockStopsForCounty } from "./mock-plan";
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

export function detectCountyFromMessage(message: string, fallback: CountyKey = "bronx"): CountyKey {
  const lower = message.toLowerCase();
  if (lower.includes("fulton") || lower.includes("atlanta") || lower.includes("13121")) {
    return "fulton";
  }
  if (lower.includes("bronx") || lower.includes("36005")) {
    return "bronx";
  }
  return fallback;
}

function textPart(text: string) {
  return { text };
}

function responsePart(name: string, response: unknown) {
  return { functionResponse: { name, response } };
}

function planEvents(stamp: number, message: string, county: CountyKey): AdkEvent[] {
  const countyDisplay = county === "fulton" ? "Fulton County, GA" : "The Bronx, NY";
  const mapPayload = message.includes("#badcard")
    ? { title: "Broken map", stops: [{ rank: 1 }] }
    : mockMapPayload(county);
  const auditNote =
    county === "fulton"
      ? "Stops 1 to 3 clear the isolated equity check across Southwest Atlanta and South Fulton. Stop 4 (Outer South Fulton) has a 15+ km safety-net gap and is flagged for review."
      : "Stops 1 to 3 pass the isolated equity check across Black and Hispanic high-need neighborhoods. Stop 4 (Hunts Point, 36005009302) covers only 512 residents — consider swapping Day 4 to dense Melrose (36005006700).";

  return [
    {
      id: `${stamp}-planner`,
      author: "planner",
      content: {
        parts: [
          textPart(`Here are 4 suggested Saturday clinic locations in ${countyDisplay} for "${withoutHooks(message)}". Each stop represents the van's location for that day.`),
          { functionCall: { name: "rank_tracts", args: { county: countyDisplay, limit: 4 } } },
        ],
      },
    },
    { id: `${stamp}-planner-map`, author: "planner", content: { parts: [responsePart("show_map", mapPayload)] } },
    {
      id: `${stamp}-planner-ranking`,
      author: "planner",
      content: { parts: [responsePart("propose_ranking", mockRankingPayload(county))] },
    },
    {
      id: `${stamp}-auditor`,
      author: "auditor",
      content: { parts: [textPart(auditNote)] },
    },
    {
      id: `${stamp}-explainer`,
      author: "explainer",
      content: {
        parts: [
          textPart(
            "Drag or tap the arrows to choose which neighborhood is visited on Day 1 through Day 4, then confirm your 4-day schedule. You can also tap any neighborhood on the Map tab to assign it to a specific day.",
          ),
        ],
      },
    },
  ];
}

function scheduleEvents(stamp: number, order: number[], saved: boolean, county: CountyKey): AdkEvent[] {
  const countyDisplay = county === "fulton" ? "Fulton County, GA" : "The Bronx, NY";
  const text = saved
    ? `Your 4-day mobile clinic schedule for ${countyDisplay} is set. Each Saturday runs 9:00 AM to 2:00 PM at the selected neighborhood.`
    : "I built your 4-day schedule, but the calendar could not save it yet.";
  return [
    {
      id: `${stamp}-scheduler`,
      author: "explainer",
      content: { parts: [textPart(text), responsePart("set_schedule", mockSchedulePayload(order, saved, county))] },
    },
  ];
}

function confirmedOrder(message: string, stopCount: number): number[] | null {
  const candidate = withoutHooks(message).replace(orderPrefixPattern, "");
  const result = parseTypedOrder(candidate, stopCount);
  return result.kind === "valid" ? result.order : null;
}

/**
 * Returns a county-aware mock agent reply for one message when AGENT_URL is not set.
 */
export function mockReply(message: string, county: CountyKey = "bronx"): MockReply {
  const failCode = mockFailCode(message);
  if (failCode) {
    return { kind: "error", code: failCode };
  }
  const activeCounty = detectCountyFromMessage(message, county);
  const stops = mockStopsForCounty(activeCounty);
  const stamp = Date.now();
  if (saveAgainPattern.test(message)) {
    return {
      kind: "turns",
      turns: toChatTurns(scheduleEvents(stamp, stops.map((stop) => stop.rank), true, activeCounty)),
    };
  }
  const order = confirmedOrder(message, stops.length);
  const events = order
    ? scheduleEvents(stamp, order, !message.includes("#unsaved"), activeCounty)
    : planEvents(stamp, message, activeCounty);
  return { kind: "turns", turns: toChatTurns(events) };
}
