import { isChatErrorCode } from "@/lib/chat-errors";
import type { ChatErrorCode, ChatResponse, ChatSuccess } from "@/lib/chat-types";
import type { CountyKey } from "@/lib/map-types";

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

/**
 * Posts one message to the chat route and always returns a result, never
 * an exception. A network failure or a body that is not the expected
 * JSON becomes an error code, so the UI shows a calm message.
 */
export async function sendChat(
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
