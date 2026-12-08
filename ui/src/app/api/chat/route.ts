import { AdkHttpError, createSession, readAdkConfig, runAgent, type AdkConfig } from "@/lib/adk-client";
import { chatFailure, httpStatusFor } from "@/lib/chat-errors";
import type { ChatErrorCode, ChatRequest, ChatSource, ChatSuccess, ChatTurn } from "@/lib/chat-types";
import { hasSlowHook, mockReply, slowHookDelayMs } from "@/lib/mock-agent";

const agentTimeoutMs = 150_000;
const missingSessionStatus = 404;

class SessionLostError extends Error {}

function failureResponse(code: ChatErrorCode) {
  return Response.json(chatFailure(code), { status: httpStatusFor(code) });
}

function successResponse(sessionId: string, turns: ChatTurn[], source: ChatSource) {
  if (turns.length === 0) {
    return failureResponse("empty_reply");
  }
  const reply: ChatSuccess = { ok: true, sessionId, turns, source };
  return Response.json(reply);
}

async function readMessage(request: Request): Promise<{ sessionId?: string; message: string } | null> {
  try {
    const body = (await request.json()) as Partial<ChatRequest>;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const sessionId = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : undefined;
    return message ? { sessionId, message } : null;
  } catch {
    return null;
  }
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function answerFromMock(sessionId: string | undefined, message: string) {
  if (hasSlowHook(message)) {
    await wait(slowHookDelayMs);
  }
  const reply = mockReply(message);
  if (reply.kind === "error") {
    return failureResponse(reply.code);
  }
  return successResponse(sessionId ?? "mock", reply.turns, "mock");
}

/**
 * Runs the agent once. When the agent server does not know the session,
 * it starts one new session and tries again. A second failure means the
 * session is lost.
 */
async function runWithSession(config: AdkConfig, sessionId: string | undefined, message: string, signal: AbortSignal) {
  const firstSessionId = sessionId ?? (await createSession(config, signal));
  try {
    return { sessionId: firstSessionId, turns: await runAgent(config, firstSessionId, message, signal) };
  } catch (error) {
    if (!(error instanceof AdkHttpError) || error.status !== missingSessionStatus) {
      throw error;
    }
  }
  try {
    const newSessionId = await createSession(config, signal);
    return { sessionId: newSessionId, turns: await runAgent(config, newSessionId, message, signal) };
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new SessionLostError(error instanceof Error ? error.message : String(error));
  }
}

function errorCodeFor(error: unknown, signal: AbortSignal): ChatErrorCode {
  if (signal.aborted) {
    return "timeout";
  }
  if (error instanceof SessionLostError) {
    return "session_lost";
  }
  if (error instanceof AdkHttpError || error instanceof SyntaxError) {
    return "agent_error";
  }
  return "agent_unreachable";
}

export async function POST(request: Request) {
  const input = await readMessage(request);
  if (!input) {
    return failureResponse("bad_request");
  }
  try {
    const config = readAdkConfig();
    if (!config) {
      return await answerFromMock(input.sessionId, input.message);
    }
    const signal = AbortSignal.timeout(agentTimeoutMs);
    try {
      const { sessionId, turns } = await runWithSession(config, input.sessionId, input.message, signal);
      return successResponse(sessionId, turns, "agent");
    } catch (error) {
      console.error("Agent call failed", error);
      return failureResponse(errorCodeFor(error, signal));
    }
  } catch (error) {
    console.error("Chat route failed", error);
    return failureResponse("agent_error");
  }
}
