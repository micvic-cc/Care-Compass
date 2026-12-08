import type { ChatErrorCode, ChatFailure } from "./chat-types";

export const chatErrorCodes: readonly ChatErrorCode[] = [
  "bad_request",
  "agent_unreachable",
  "agent_error",
  "timeout",
  "session_lost",
  "empty_reply",
];

const httpStatusByCode: Record<ChatErrorCode, number> = {
  bad_request: 400,
  agent_unreachable: 502,
  agent_error: 502,
  timeout: 504,
  session_lost: 502,
  empty_reply: 502,
};

const safeMessageByCode: Record<ChatErrorCode, string> = {
  bad_request: "The message is empty or not valid.",
  agent_unreachable: "The agent server did not answer.",
  agent_error: "The agent server returned an error.",
  timeout: "The agent server took too long.",
  session_lost: "The session was not found and a new one could not start.",
  empty_reply: "The agents finished without a reply.",
};

export function isChatErrorCode(value: unknown): value is ChatErrorCode {
  return typeof value === "string" && (chatErrorCodes as readonly string[]).includes(value);
}

export function httpStatusFor(code: ChatErrorCode): number {
  return httpStatusByCode[code];
}

/**
 * Builds a failure body with a fixed, safe message for each code. The
 * message never holds server details, so the browser cannot show them.
 */
export function chatFailure(code: ChatErrorCode): ChatFailure {
  return {
    ok: false,
    error: { code, message: safeMessageByCode[code], retryable: code !== "bad_request" },
  };
}
