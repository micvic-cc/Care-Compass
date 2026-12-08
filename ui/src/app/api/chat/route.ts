import { createSession, readAdkConfig, runAgent } from "@/lib/adk-client";
import type { ChatRequest, ChatResponse } from "@/lib/chat-types";
import { mockTurns } from "@/lib/mock-agent";

export async function POST(request: Request) {
  const body = (await request.json()) as ChatRequest;
  const message = body.message?.trim();
  if (!message) {
    return Response.json({ error: "Message is empty." }, { status: 400 });
  }

  const config = readAdkConfig();
  if (!config) {
    const reply: ChatResponse = {
      sessionId: body.sessionId ?? "mock",
      turns: mockTurns(message),
      source: "mock",
    };
    return Response.json(reply);
  }

  try {
    const sessionId = body.sessionId ?? (await createSession(config));
    const turns = await runAgent(config, sessionId, message);
    const reply: ChatResponse = { sessionId, turns, source: "agent" };
    return Response.json(reply);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: detail }, { status: 502 });
  }
}
