import { toChatTurns, type AdkEvent } from "./adk-events";
import type { ChatTurn } from "./chat-types";

export type AdkConfig = {
  baseUrl: string;
  appName: string;
  userId: string;
};

/**
 * Reads the agent server settings from the environment.
 *
 * Returns null when AGENT_URL is not set. The chat then uses mock turns, so
 * the front end works before the agent is deployed.
 */
export function readAdkConfig(): AdkConfig | null {
  const baseUrl = process.env.AGENT_URL;
  if (!baseUrl) {
    return null;
  }
  return {
    baseUrl: baseUrl.replace(/\/$/, ""),
    appName: process.env.AGENT_APP_NAME ?? "clinic_plan",
    userId: process.env.AGENT_USER_ID ?? "ui",
  };
}

/**
 * The agent server answered with an HTTP status that is not a success.
 * The status lets the route tell a missing session (404) from other
 * failures.
 */
export class AdkHttpError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Agent server returned ${status}: ${detail}`);
    this.name = "AdkHttpError";
  }
}

async function postJson(url: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new AdkHttpError(response.status, detail);
  }
  return response.json();
}

export async function createSession(config: AdkConfig, signal?: AbortSignal): Promise<string> {
  const session = (await postJson(
    `${config.baseUrl}/apps/${config.appName}/users/${config.userId}/sessions`,
    {},
    signal,
  )) as { id: string };
  return session.id;
}

export async function runAgent(
  config: AdkConfig,
  sessionId: string,
  message: string,
  signal?: AbortSignal,
): Promise<ChatTurn[]> {
  const events = (await postJson(
    `${config.baseUrl}/run`,
    {
      appName: config.appName,
      userId: config.userId,
      sessionId,
      newMessage: { role: "user", parts: [{ text: message }] },
    },
    signal,
  )) as AdkEvent[];
  return toChatTurns(Array.isArray(events) ? events : []);
}
