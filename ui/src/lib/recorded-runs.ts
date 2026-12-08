import type { StreamResult } from "./chat-stream-client";
import type { ChatStreamEvent } from "./map-types";

type RecordedEvent = { t: number; event: ChatStreamEvent };

const replaySeconds = 25;
const fallbackRecording = "cannot-get-there";

const recordingPhrases: ReadonlyArray<[string, readonly string[]]> = [
  ["most-people", ["most people"]],
  ["screenable", ["can screen", "screenable"]],
  ["team-priority", ["team priority", "priority score"]],
  ["cannot-get-there", ["cannot get", "can't get"]],
];

function recordingFor(message: string): string {
  const lowered = message.toLowerCase();
  const match = recordingPhrases.find(([, phrases]) => phrases.some((phrase) => lowered.includes(phrase)));
  return match ? match[0] : fallbackRecording;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Plays back a real agent run that was recorded from the deployed agents
 * for The Bronx. The demo can then show the full flow (stages, reasoning,
 * plan, audit) without a network call. The run is shortened to about
 * `replaySeconds`, but the order and the content of the events are as
 * recorded.
 */
export async function replayRecordedRun({
  message,
  onEvent,
}: {
  message: string;
  onEvent: (event: ChatStreamEvent) => void;
}): Promise<StreamResult> {
  let events: RecordedEvent[];
  try {
    let response = await fetch(`/demo-runs/${recordingFor(message)}.json`);
    if (response.status === 404) response = await fetch(`/demo-runs/${fallbackRecording}.json`);
    if (!response.ok) return { ok: false, code: "agent_unreachable" };
    events = (await response.json()) as RecordedEvent[];
  } catch {
    return { ok: false, code: "agent_unreachable" };
  }
  const total = events.at(-1)?.t ?? 0;
  const scale = total > replaySeconds ? replaySeconds / total : 1;
  let previous = 0;
  let sawTurn = false;
  for (const { t, event } of events) {
    await wait((t - previous) * scale * 1000);
    previous = t;
    if (event.type === "error") return { ok: false, code: "agent_error" };
    if (event.type === "turn") sawTurn = true;
    onEvent(event);
  }
  return sawTurn ? { ok: true } : { ok: false, code: "empty_reply" };
}
