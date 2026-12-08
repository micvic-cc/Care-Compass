import { isChatErrorCode } from "@/lib/chat-errors";
import type { ChatErrorCode, ChatResponse, ChatSource, ChatSuccess, ChatTurn } from "@/lib/chat-types";
import type {
  AgentAudit,
  AgentPlan,
  BilingualFlyer,
  ChatStreamEvent,
  CountyKey,
  RankedLocation,
  StreamTurn,
} from "@/lib/map-types";

// Longer than the chat route's own limit (300 s), so a slow plan ends with the route's
// answer and not a browser abort.
const clientTimeoutMs = 310_000;

export type SendResult = { ok: true; data: ChatSuccess } | { ok: false; code: ChatErrorCode };

function codeForStatus(status: number): ChatErrorCode {
  if (status === 400) {
    return "bad_request";
  }
  return status === 504 ? "timeout" : "agent_unreachable";
}

function codeForStreamError(message: string): ChatErrorCode {
  const lower = message.toLowerCase();
  if (lower.includes("not connected") || lower.includes("agent_url") || lower.includes("econnrefused") || lower.includes("fetch failed")) {
    return "agent_unreachable";
  }
  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborted")) {
    return "timeout";
  }
  return "agent_error";
}

function appendStreamTurn(turns: ChatTurn[], incoming: StreamTurn): void {
  const next: ChatTurn = {
    id: incoming.id,
    author: incoming.author,
    text: incoming.text,
    toolCalls: incoming.toolCalls.map((c) => ({ name: c.name, args: c.args ?? {} })),
    components: [],
  };
  const previous = turns.at(-1);
  if (previous && previous.author === next.author) {
    turns[turns.length - 1] = {
      id: previous.id,
      author: previous.author,
      text: [previous.text, next.text].filter(Boolean).join("\n\n"),
      toolCalls: [...previous.toolCalls, ...next.toolCalls],
      components: [...previous.components, ...next.components],
    };
  } else {
    turns.push(next);
  }
}

async function sendChatBatchFallback(
  message: string,
  sessionId: string | undefined,
  county?: CountyKey,
): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, message, county }),
      signal: AbortSignal.timeout(clientTimeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: timedOut ? "timeout" : "agent_unreachable" };
  }
  let body: ChatResponse;
  try {
    body = (await response.json()) as ChatResponse;
  } catch {
    return { ok: false, code: codeForStatus(response.status) };
  }
  if (body && body.ok === true && Array.isArray(body.turns)) {
    return { ok: true, data: body };
  }
  const code = body && body.ok === false ? body.error?.code : undefined;
  return { ok: false, code: isChatErrorCode(code) ? code : codeForStatus(response.status) };
}

/**
 * Streams one message through `/api/chat/stream` so live agent stage transitions,
 * keep-alive heartbeats, and structured `plan` / `ranked_locations` / `audit` / `flyer`
 * artifacts synchronize in real time with the Map, Schedule, Audit, and Flyers views.
 */
export async function sendChat(
  message: string,
  sessionId: string | undefined,
  county?: CountyKey,
  onProgress?: (event: ChatStreamEvent) => void,
): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ sessionId, message, county }),
      signal: AbortSignal.timeout(clientTimeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: timedOut ? "timeout" : "agent_unreachable" };
  }

  if (!response.ok) {
    return { ok: false, code: codeForStatus(response.status) };
  }
  if (!response.body) {
    return sendChatBatchFallback(message, sessionId, county);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let resolvedSessionId = sessionId ?? "";
  let resolvedSource: ChatSource = "agent";
  const turns: ChatTurn[] = [];
  let plan: AgentPlan | null | undefined;
  let rankedLocations: RankedLocation[] | undefined;
  let audit: AgentAudit | null | undefined;
  let flyer: BilingualFlyer | null | undefined;
  let streamError: string | null = null;

  const handleEvent = (ev: ChatStreamEvent) => {
    onProgress?.(ev);
    if (ev.type === "meta") {
      resolvedSessionId = ev.sessionId;
      resolvedSource = ev.source;
    } else if (ev.type === "turn") {
      appendStreamTurn(turns, ev.turn);
    } else if (ev.type === "plan") {
      plan = ev.plan;
    } else if (ev.type === "ranked_locations") {
      rankedLocations = ev.locations;
    } else if (ev.type === "audit") {
      audit = ev.audit;
    } else if (ev.type === "explanation") {
      flyer = ev.flyer;
    } else if (ev.type === "error") {
      streamError = ev.message;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const dataLines = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim());
        if (dataLines.length > 0) {
          try {
            handleEvent(JSON.parse(dataLines.join("\n")) as ChatStreamEvent);
          } catch {
            // Ignore malformed partial SSE frame
          }
        }
      }
    }
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: timedOut ? "timeout" : "agent_unreachable" };
  }

  if (streamError && turns.length === 0) {
    return { ok: false, code: codeForStreamError(streamError) };
  }
  if (turns.length === 0) {
    return { ok: false, code: "empty_reply" };
  }

  return {
    ok: true,
    data: {
      ok: true,
      sessionId: resolvedSessionId,
      turns,
      source: resolvedSource,
      plan,
      rankedLocations,
      audit,
      flyer,
    },
  };
}
