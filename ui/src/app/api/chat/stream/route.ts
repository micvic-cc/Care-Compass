import { AdkHttpError, createSession, readAdkConfig, type AdkConfig } from "@/lib/adk-client";
import type { ChatStreamEvent, CountyKey } from "@/lib/map-types";
import {
  detectAgentRole,
  extractTurnFromAdkEvent,
  parseAgentAudit,
  parseAgentPlan,
  parseRankedLocations,
  parseWorkflowAudit,
  parseWorkflowFlyer,
  parseWorkflowPlan,
  splitBilingualFlyer,
  type RawAdkEvent,
} from "@/lib/stream-parser";

const AGENT_TIMEOUT_MS = 300_000;
const HEARTBEAT_MS = 15_000;

type StreamRequest = {
  sessionId?: string;
  message?: string;
  county?: CountyKey;
};

function formatSse(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * Ensures the map's county selector always reaches the ADK workflow's
 * `choose_county` node even when a typed prompt omits the county name.
 */
function withCountyContext(message: string, county: CountyKey): string {
  const lower = message.toLowerCase();
  const mentionsCounty =
    lower.includes("bronx") ||
    lower.includes("36005") ||
    lower.includes("fulton") ||
    lower.includes("13121") ||
    lower.includes("atlanta");
  if (mentionsCounty) {
    return message;
  }
  const label = county === "fulton" ? "Fulton County, GA (13121)" : "The Bronx, NY (36005)";
  return `[County: ${label}] ${message}`;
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
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          // Stream already closed
        }
      }, HEARTBEAT_MS);

      try {
        if (!config) {
          // No canned plan. A screen that cannot reach the agents says so and shows nothing.
          send({
            type: "error",
            message:
              "The agents are not connected: AGENT_URL is not set on the UI server. " +
              "No plan is shown, because nothing here is drawn from sample data.",
          });
          return;
        }

        const agentMessage = withCountyContext(message, county);
        const signal = AbortSignal.timeout(AGENT_TIMEOUT_MS);
        let sessionId = incomingSessionId ?? (await createSession(config, signal));
        let upstream: Response;
        try {
          upstream = await openAdkSse(config, sessionId, agentMessage, signal);
        } catch (err) {
          if (err instanceof AdkHttpError && err.status === 404) {
            sessionId = await createSession(config, signal);
            upstream = await openAdkSse(config, sessionId, agentMessage, signal);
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
        const mergedState: Record<string, unknown> = {};

        const emitStructuredFromState = (stateObj: Record<string, unknown>, forceReconcile = false) => {
          // 1. Workflow or simple-schema Plan (prefer code-built `plan` if present for exact stop reasons)
          if (forceReconcile || stateObj.draft_plan || stateObj.final_plan || stateObj.plan) {
            const simplePlan = stateObj.plan ? parseAgentPlan(stateObj.plan) : null;
            const wfPlan = parseWorkflowPlan(mergedState);
            const resolvedPlan = simplePlan ?? wfPlan;
            if (resolvedPlan) {
              sawPlan = true;
              send({ type: "plan", plan: resolvedPlan });
              send({ type: "stage", agent: "planner", state: "done" });
            }
          }

          // 1b. Operator's 8-location ranked list (4 suggested Saturdays + 4 alternates to swap in)
          if (forceReconcile || stateObj.ranked_locations) {
            const ranked = parseRankedLocations(mergedState);
            if (ranked && ranked.length > 0) {
              send({ type: "ranked_locations", locations: ranked });
            }
          }

          // 2. Workflow or simple-schema Audit
          if (forceReconcile || stateObj.audit_report || stateObj.audit) {
            const wfAudit = parseWorkflowAudit(mergedState);
            const simpleAudit = stateObj.audit ? parseAgentAudit(stateObj.audit) : null;
            const resolvedAudit = wfAudit ?? simpleAudit;
            if (resolvedAudit) {
              sawAudit = true;
              send({ type: "audit", audit: resolvedAudit });
              send({
                type: "stage",
                agent: "auditor",
                state: resolvedAudit.verdict === "revise" ? "revise" : "done",
              });
            }
          }

          // 3. Workflow outreach_materials or plain explanation
          if (forceReconcile || stateObj.outreach_materials || stateObj.explanation) {
            const wfFlyer = parseWorkflowFlyer(mergedState.outreach_materials);
            const plainFlyer =
              !wfFlyer && typeof mergedState.explanation === "string" && mergedState.explanation.trim()
                ? splitBilingualFlyer(mergedState.explanation)
                : null;
            const resolvedFlyer = wfFlyer ?? plainFlyer;
            if (resolvedFlyer) {
              sawExplanation = true;
              send({ type: "explanation", flyer: resolvedFlyer });
              send({ type: "stage", agent: "explainer", state: "done" });
            }
          }
        };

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
          if (Object.keys(delta).length > 0) {
            Object.assign(mergedState, delta);
            emitStructuredFromState(delta);
          }

          // Fallback text parsing for simple-schema agents without stateDelta
          if (!sawPlan && role === "planner" && turn?.text) {
            const parsedPlan = parseAgentPlan(turn.text);
            if (parsedPlan) {
              sawPlan = true;
              send({ type: "plan", plan: parsedPlan });
              send({ type: "stage", agent: "planner", state: "done" });
            }
          }
          if (!sawAudit && role === "auditor" && turn?.text) {
            const parsedAudit = parseAgentAudit(turn.text);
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
          if (!sawExplanation && role === "explainer" && turn?.text) {
            sawExplanation = true;
            send({ type: "explanation", flyer: splitBilingualFlyer(turn.text) });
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

        // Always reconcile final session.state so full 4-stop outreach_materials,
        // final_plan, and audit_report are captured even if omitted from SSE deltas
        const state = await fetchSessionState(config, sessionId, signal);
        if (state) {
          Object.assign(mergedState, state);
          emitStructuredFromState(state, true);
        }

        send({ type: "done" });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        console.error("Chat SSE stream failed:", err);
        send({ type: "error", message: detail });
      } finally {
        clearInterval(heartbeat);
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
