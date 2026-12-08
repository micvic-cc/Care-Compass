import { AdkHttpError, createSession, readAdkConfig, type AdkConfig } from "@/lib/adk-client";
import type { ChatStreamEvent, CountyKey } from "@/lib/map-types";
import { generateMockSseEvents } from "@/lib/mock-stream";
import {
  detectAgentRole,
  extractTurnFromAdkEvent,
  parseAgentAudit,
  parseAgentPlan,
  splitBilingualFlyer,
  type RawAdkEvent,
} from "@/lib/stream-parser";

const AGENT_TIMEOUT_MS = 120_000;

type StreamRequest = {
  sessionId?: string;
  message?: string;
  county?: CountyKey;
};

function formatSse(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

async function openAdkSse(
  config: AdkConfig,
  sessionId: string,
  message: string,
  signal: AbortSignal,
): Promise<Response> {
  const response = await fetch(`${config.baseUrl}/run_sse`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      appName: config.appName,
      userId: config.userId,
      sessionId,
      streaming: false,
      newMessage: { role: "user", parts: [{ text: message }] },
    }),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new AdkHttpError(response.status, detail);
  }
  return response;
}

async function fetchSessionState(
  config: AdkConfig,
  sessionId: string,
  signal: AbortSignal,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(
      `${config.baseUrl}/apps/${config.appName}/users/${config.userId}/sessions/${sessionId}`,
      { signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { state?: Record<string, unknown> };
    return data.state ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let body: StreamRequest;
  try {
    body = (await request.json()) as StreamRequest;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return Response.json({ error: "Message is empty." }, { status: 400 });
  }
  const county: CountyKey = body.county === "fulton" ? "fulton" : "bronx";
  const incomingSessionId = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : undefined;
  const config = readAdkConfig();

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: ChatStreamEvent) => {
        controller.enqueue(encoder.encode(formatSse(ev)));
      };

      try {
        if (!config) {
          const sid = incomingSessionId ?? `mock-${county}-${Date.now()}`;
          for await (const ev of generateMockSseEvents(county, message, sid)) {
            send(ev);
          }
          return;
        }

        const signal = AbortSignal.timeout(AGENT_TIMEOUT_MS);
        let sessionId = incomingSessionId ?? (await createSession(config, signal));
        let upstream: Response;
        try {
          upstream = await openAdkSse(config, sessionId, message, signal);
        } catch (err) {
          if (err instanceof AdkHttpError && err.status === 404) {
            sessionId = await createSession(config, signal);
            upstream = await openAdkSse(config, sessionId, message, signal);
          } else {
            throw err;
          }
        }

        send({ type: "meta", sessionId, source: "agent" });
        send({ type: "stage", agent: "planner", state: "running" });

        const reader = upstream.body?.getReader();
        if (!reader) {
          throw new Error("ADK /run_sse response had no readable stream body.");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let eventIndex = 0;
        let sawPlan = false;
        let sawAudit = false;
        let sawExplanation = false;
        let activeRole: "planner" | "auditor" | "explainer" = "planner";

        const handleAdkPayload = (rawJson: string) => {
          let adkEvent: RawAdkEvent;
          try {
            adkEvent = JSON.parse(rawJson) as RawAdkEvent;
          } catch {
            return;
          }
          eventIndex += 1;

          const role = detectAgentRole(adkEvent.author);
          if (role && role !== activeRole) {
            if (activeRole === "planner" && !sawPlan) {
              send({ type: "stage", agent: "planner", state: "done" });
            }
            if (activeRole === "auditor" && !sawAudit) {
              send({ type: "stage", agent: "auditor", state: "done" });
            }
            activeRole = role;
            send({ type: "stage", agent: role, state: "running" });
          }

          const turn = extractTurnFromAdkEvent(adkEvent, `adk-${eventIndex}`);
          if (turn) {
            send({ type: "turn", turn });
          }

          const delta = adkEvent.actions?.stateDelta ?? {};
          const planCandidate = delta.plan ?? (role === "planner" ? turn?.text : null);
          if (planCandidate) {
            const parsedPlan = parseAgentPlan(planCandidate);
            if (parsedPlan) {
              sawPlan = true;
              send({ type: "plan", plan: parsedPlan });
              send({ type: "stage", agent: "planner", state: "done" });
            }
          }

          const auditCandidate = delta.audit ?? (role === "auditor" ? turn?.text : null);
          if (auditCandidate) {
            const parsedAudit = parseAgentAudit(auditCandidate);
            if (parsedAudit) {
              sawAudit = true;
              send({ type: "audit", audit: parsedAudit });
              send({
                type: "stage",
                agent: "auditor",
                state: parsedAudit.verdict === "revise" ? "revise" : "done",
              });
            }
          }

          const explanationCandidate =
            typeof delta.explanation === "string"
              ? delta.explanation
              : role === "explainer" && turn?.text
                ? turn.text
                : null;
          if (explanationCandidate) {
            sawExplanation = true;
            send({ type: "explanation", flyer: splitBilingualFlyer(explanationCandidate) });
            send({ type: "stage", agent: "explainer", state: "done" });
          }
        };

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
              handleAdkPayload(dataLines.join("\n"));
            }
          }
        }

        // Reconcile final session.state in case ADK persisted output_key silently
        if (!sawPlan || !sawAudit || !sawExplanation) {
          const state = await fetchSessionState(config, sessionId, signal);
          if (state) {
            if (!sawPlan && state.plan) {
              const parsedPlan = parseAgentPlan(state.plan);
              if (parsedPlan) {
                sawPlan = true;
                send({ type: "plan", plan: parsedPlan });
                send({ type: "stage", agent: "planner", state: "done" });
              }
            }
            if (!sawAudit && state.audit) {
              const parsedAudit = parseAgentAudit(state.audit);
              if (parsedAudit) {
                sawAudit = true;
                send({ type: "audit", audit: parsedAudit });
                send({
                  type: "stage",
                  agent: "auditor",
                  state: parsedAudit.verdict === "revise" ? "revise" : "done",
                });
              }
            }
            if (!sawExplanation && typeof state.explanation === "string" && state.explanation.trim()) {
              sawExplanation = true;
              send({ type: "explanation", flyer: splitBilingualFlyer(state.explanation) });
              send({ type: "stage", agent: "explainer", state: "done" });
            }
          }
        }

        send({ type: "done" });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        console.error("Chat SSE stream failed:", err);
        send({ type: "error", message: detail });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
