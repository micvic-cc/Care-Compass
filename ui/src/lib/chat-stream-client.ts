import type { ChatErrorCode } from "./chat-types";
import type { ChatStreamEvent, CountyKey } from "./map-types";

const clientTimeoutMs = 310_000;

export type StreamResult = { ok: true } | { ok: false; code: ChatErrorCode };

type StreamChatInput = {
  message: string;
  sessionId?: string;
  county: CountyKey;
  onEvent: (event: ChatStreamEvent) => void;
};

function parseFrame(frame: string): ChatStreamEvent | null {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!data) return null;
  try {
    return JSON.parse(data) as ChatStreamEvent;
  } catch {
    return null;
  }
}

/**
 * Sends one message to the streaming chat route and passes each event to
 * `onEvent` as it arrives. It never throws: every failure becomes an
 * error code, so the thread can show a calm message.
 */
export async function streamChat({ message, sessionId, county, onEvent }: StreamChatInput): Promise<StreamResult> {
  let response: Response;
  try {
    response = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, message, county }),
      signal: AbortSignal.timeout(clientTimeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: timedOut ? "timeout" : "agent_unreachable" };
  }
  if (response.status === 400) return { ok: false, code: "bad_request" };
  if (!response.ok || !response.body) return { ok: false, code: "agent_unreachable" };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let failure: ChatErrorCode | null = null;
  let sawTurn = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const event = parseFrame(frame);
        if (!event) continue;
        if (event.type === "error") {
          failure = /not connected/i.test(event.message) ? "agent_unreachable" : "agent_error";
          continue;
        }
        if (event.type === "turn") sawTurn = true;
        onEvent(event);
      }
    }
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: timedOut ? "timeout" : "agent_unreachable" };
  }
  if (failure) return { ok: false, code: failure };
  return sawTurn ? { ok: true } : { ok: false, code: "empty_reply" };
}
