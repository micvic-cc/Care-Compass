import type {
  AgentAudit,
  AgentPlan,
  BilingualFlyer,
  CountyKey,
  RankedLocation,
} from "./map-types";

export type ToolCall = {
  name: string;
  args: Record<string, unknown>;
};

export type MapStop = { rank: number; tractId: string; label: string; x: number; y: number; flagged?: boolean };
export type MapComponent = { kind: "map"; title: string; stops: MapStop[] };
export type RankingItem = { id: string; label: string; detail: string; flagged?: boolean };
export type RankingComponent = { kind: "ranking"; prompt: string; items: RankingItem[] };
export type ScheduleDay = { date: string; label: string; reach: number; reachUnit: "people" | "places" };
export type ScheduleComponent = { kind: "schedule"; days: ScheduleDay[]; saved: boolean };
export type ChatComponent = MapComponent | RankingComponent | ScheduleComponent;

export type ChatTurn = {
  id: string;
  author: string;
  text: string;
  toolCalls: ToolCall[];
  components: ChatComponent[];
  invalidComponent?: boolean;
};

export type ChatRequest = {
  sessionId?: string;
  message: string;
  county?: CountyKey;
};

export type ChatSource = "agent" | "mock";

export type ChatErrorCode =
  | "bad_request"
  | "agent_unreachable"
  | "agent_error"
  | "timeout"
  | "session_lost"
  | "empty_reply";

export type ChatError = {
  code: ChatErrorCode;
  message: string;
  retryable: boolean;
};

export type ChatWorkspaceSync = {
  plan?: AgentPlan | null;
  rankedLocations?: RankedLocation[];
  audit?: AgentAudit | null;
  flyer?: BilingualFlyer | null;
};

export type ChatSuccess = ChatWorkspaceSync & {
  ok: true;
  sessionId: string;
  turns: ChatTurn[];
  source: ChatSource;
};

export type ChatFailure = {
  ok: false;
  error: ChatError;
};

export type ChatResponse = ChatSuccess | ChatFailure;
