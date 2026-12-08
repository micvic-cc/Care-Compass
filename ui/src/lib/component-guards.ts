import type {
  ChatComponent,
  MapComponent,
  MapStop,
  RankingComponent,
  RankingItem,
  ScheduleComponent,
  ScheduleDay,
} from "./chat-types";

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isUnitPosition(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}

function isOptionalFlag(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

function isNonEmptyListOf<T>(value: unknown, guard: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.length > 0 && value.every(guard);
}

export function isMapStop(value: unknown): value is MapStop {
  return (
    isFields(value) &&
    Number.isInteger(value.rank) &&
    isText(value.tractId) &&
    isText(value.label) &&
    isUnitPosition(value.x) &&
    isUnitPosition(value.y) &&
    isOptionalFlag(value.flagged)
  );
}

export function isRankingItem(value: unknown): value is RankingItem {
  return (
    isFields(value) &&
    isText(value.id) &&
    isText(value.label) &&
    typeof value.detail === "string" &&
    isOptionalFlag(value.flagged)
  );
}

export function isScheduleDay(value: unknown): value is ScheduleDay {
  return (
    isFields(value) &&
    isText(value.date) &&
    !Number.isNaN(Date.parse(value.date)) &&
    isText(value.label) &&
    typeof value.reach === "number" &&
    value.reach >= 0 &&
    (value.reachUnit === "people" || value.reachUnit === "places")
  );
}

function toMap(payload: unknown): MapComponent | null {
  if (!isFields(payload) || !isText(payload.title) || !isNonEmptyListOf(payload.stops, isMapStop)) {
    return null;
  }
  return { kind: "map", title: payload.title, stops: payload.stops };
}

function toRanking(payload: unknown): RankingComponent | null {
  if (!isFields(payload) || typeof payload.prompt !== "string" || !isNonEmptyListOf(payload.items, isRankingItem)) {
    return null;
  }
  const ids = new Set(payload.items.map((item) => item.id));
  if (ids.size !== payload.items.length) {
    return null;
  }
  return { kind: "ranking", prompt: payload.prompt, items: payload.items };
}

function toSchedule(payload: unknown): ScheduleComponent | null {
  if (!isFields(payload) || typeof payload.saved !== "boolean" || !isNonEmptyListOf(payload.days, isScheduleDay)) {
    return null;
  }
  return { kind: "schedule", days: payload.days, saved: payload.saved };
}

const componentBuilders: Record<string, (payload: unknown) => ChatComponent | null> = {
  show_map: toMap,
  propose_ranking: toRanking,
  set_schedule: toSchedule,
};

export type ComponentMatch =
  | { kind: "notComponent" }
  | { kind: "valid"; component: ChatComponent }
  | { kind: "invalid" };

/**
 * Maps a tool response to a chat component. Only the tools show_map,
 * propose_ranking and set_schedule make components. A payload with the
 * wrong shape is invalid, so the UI shows a fallback and not broken data.
 */
export function matchComponent(toolName: string, payload: unknown): ComponentMatch {
  const build = componentBuilders[toolName];
  if (!build) {
    return { kind: "notComponent" };
  }
  const component = build(payload);
  return component ? { kind: "valid", component } : { kind: "invalid" };
}
