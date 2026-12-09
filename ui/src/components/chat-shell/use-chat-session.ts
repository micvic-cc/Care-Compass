"use client";

import { useRef, useState } from "react";
import { streamChat } from "@/lib/chat-stream-client";
import { replayRecordedRun } from "@/lib/recorded-runs";
import type { ChatSource, ChatTurn } from "@/lib/chat-types";
import type { AgentPlan, ChatStreamEvent, CountyKey } from "@/lib/map-types";
import { detectCountyFromMessage } from "@/lib/county";
import { parseTypedOrder } from "@/lib/typed-order";
import { planReveal } from "./reveal-timing";
import { latestComponent, type ThreadItem } from "./thread-items";

export const emptyMessageText = "Write a message first.";

export function invalidOrderText(stopCount: number): string {
  return `Use each stop number once: 1 to ${stopCount}.`;
}

function userTurn(id: string, message: string): ThreadItem {
  const turn: ChatTurn = { id, author: "you", text: message, toolCalls: [], components: [] };
  return { type: "turn", turn, reveal: planReveal(turn, 0) };
}

type ChatSessionOptions = {
  online: boolean;
  county: CountyKey;
  onStreamEvent: (event: ChatStreamEvent, county: CountyKey) => void;
  onRunStart: (county: CountyKey) => void;
  replay: boolean;
};

/**
 * Holds the one chat that every page shares, and streams each reply from
 * the agents. Turns join the thread as they arrive. Every stream event
 * also goes to `onStreamEvent`, so the map and the schedule follow the
 * same run. When a run writes a plan, the thread gets a plan result card.
 */
export function useChatSession({ online, county, onStreamEvent, onRunStart, replay }: ChatSessionOptions) {
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [draft, setDraft] = useState("");
  const [composerError, setComposerError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [source, setSource] = useState<ChatSource | undefined>();
  const [sessionId, setSessionId] = useState<string | undefined>();
  const nextId = useRef(0);

  function itemId(prefix: string) {
    nextId.current += 1;
    return `${prefix}-${nextId.current}`;
  }

  async function deliver(message: string) {
    setPending(true);
    const sentSessionId = sessionId;
    const runCounty = replay ? "bronx" : detectCountyFromMessage(message, county);
    const run: { plan: AgentPlan | null } = { plan: null };
    onRunStart(runCounty);
    const onEvent = (event: ChatStreamEvent) => {
      onStreamEvent(event, runCounty);
      if (event.type === "meta") {
        if (sentSessionId !== undefined && event.sessionId !== sentSessionId) {
          setItems((current) => [...current, { type: "sessionNote", id: itemId("session") }]);
        }
        setSessionId(event.sessionId);
        setSource(event.source);
      } else if (event.type === "turn") {
        const turn: ChatTurn = event.turn;
        setItems((current) => [...current, { type: "turn", turn }]);
      } else if (event.type === "plan") {
        run.plan = event.plan;
      }
    };
    const result = replay
      ? await replayRecordedRun({ message, onEvent })
      : await streamChat({ message, sessionId: sentSessionId, county: runCounty, onEvent });
    setPending(false);
    const finalPlan = run.plan;
    if (result.ok) {
      if (finalPlan && finalPlan.stops.length > 0) {
        setItems((current) => [...current, { type: "plan", id: itemId("plan"), plan: finalPlan, county: runCounty }]);
      }
      return;
    }
    setDraft((current) => current || message);
    if (result.code === "bad_request") {
      setComposerError(emptyMessageText);
    } else if (result.code === "session_lost") {
      setSessionId(undefined);
      setItems((current) => [...current, { type: "sessionNote", id: itemId("session") }]);
    } else {
      const error: ThreadItem = { type: "error", id: itemId("error"), code: result.code, message };
      setItems((current) => [...current, error]);
    }
  }

  function send(message: string) {
    if (pending || !online) {
      return;
    }
    setComposerError(undefined);
    setDraft((current) => (current.trim() === message ? "" : current));
    setItems((current) => [...current, userTurn(itemId("user"), message)]);
    void deliver(message);
  }

  function submitMessage(text: string) {
    const message = text.trim();
    if (!message) {
      setComposerError(emptyMessageText);
      return;
    }
    const latest = latestComponent(items);
    if (latest?.kind === "ranking" && parseTypedOrder(message, latest.items.length).kind === "invalid") {
      setComposerError(invalidOrderText(latest.items.length));
      return;
    }
    send(message);
  }

  function submitDraft() {
    submitMessage(draft);
  }

  function retry(errorId: string, message: string) {
    if (pending || !online) {
      return;
    }
    setItems((current) => current.filter((item) => item.type !== "error" || item.id !== errorId));
    setDraft((current) => (current.trim() === message ? "" : current));
    void deliver(message);
  }

  function markRevealed(turnId: string) {
    setItems((current) =>
      current.map((item) => (item.type === "turn" && item.turn.id === turnId ? { ...item, reveal: undefined } : item)),
    );
  }

  /**
   * Empties the chat and forgets the agent session, so the next message
   * starts a new session. The draft stays, because the user may be typing
   * the next question.
   */
  function clearChat() {
    setItems([]);
    setComposerError(undefined);
    setSessionId(undefined);
    setSource(undefined);
  }

  function changeDraft(value: string) {
    setDraft(value);
    setComposerError(undefined);
  }

  return {
    items,
    draft,
    composerError,
    pending,
    source,
    sessionId,
    send,
    submitMessage,
    submitDraft,
    retry,
    changeDraft,
    markRevealed,
    clearChat,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
