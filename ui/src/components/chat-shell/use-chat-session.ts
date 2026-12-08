"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatSource, ChatSuccess, ChatTurn } from "@/lib/chat-types";
import type { ChatStreamEvent, CountyKey } from "@/lib/map-types";
import { detectCountyFromMessage } from "@/lib/mock-agent";
import { parseTypedOrder } from "@/lib/typed-order";
import { planReplyReveals, planReveal } from "./reveal-timing";
import { sendChat } from "./send-chat";
import { latestComponent, type ThreadItem } from "./thread-items";

export const emptyMessageText = "Write a message first.";

export function invalidOrderText(stopCount: number): string {
  return `Use each stop number once: 1 to ${stopCount}.`;
}

function userTurn(id: string, message: string): ThreadItem {
  const turn: ChatTurn = { id, author: "you", text: message, toolCalls: [], components: [] };
  return { type: "turn", turn, reveal: planReveal(turn, 0) };
}

/**
 * Holds the chat thread and sends messages. Every failure becomes an item
 * in the thread or a message under the composer. The user message stays
 * in the thread and in the composer, so nothing the user wrote is lost.
 */
export function useChatSession(
  online: boolean,
  county: CountyKey = "bronx",
  onReply?: (reply: ChatSuccess, activeCounty: CountyKey) => void,
  onStreamEvent?: (event: ChatStreamEvent, activeCounty: CountyKey) => void,
) {
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [draft, setDraft] = useState("");
  const [composerError, setComposerError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [source, setSource] = useState<ChatSource | undefined>();
  const [sessionId, setSessionId] = useState<string | undefined>();
  const nextId = useRef(0);
  const onReplyRef = useRef(onReply);
  const onStreamEventRef = useRef(onStreamEvent);
  useEffect(() => {
    onReplyRef.current = onReply;
    onStreamEventRef.current = onStreamEvent;
  }, [onReply, onStreamEvent]);

  function itemId(prefix: string) {
    nextId.current += 1;
    return `${prefix}-${nextId.current}`;
  }

  async function deliver(message: string) {
    setPending(true);
    const sentSessionId = sessionId;
    const effectiveCounty = detectCountyFromMessage(message, county);
    onStreamEventRef.current?.({ type: "stage", agent: "planner", state: "running" }, effectiveCounty);
    const result = await sendChat(message, sentSessionId, effectiveCounty, (ev) => {
      onStreamEventRef.current?.(ev, effectiveCounty);
    });
    setPending(false);
    if (result.ok) {
      const replaced = sentSessionId !== undefined && result.data.sessionId !== sentSessionId;
      setSessionId(result.data.sessionId);
      setSource(result.data.source);
      const note: ThreadItem[] = replaced ? [{ type: "sessionNote", id: itemId("session") }] : [];
      const reveals = planReplyReveals(result.data.turns);
      const turns: ThreadItem[] = result.data.turns.map((turn: ChatTurn, index) => ({
        type: "turn",
        turn,
        reveal: reveals[index],
      }));
      setItems((current) => [...current, ...note, ...turns]);
      onReplyRef.current?.(result.data, effectiveCounty);
      return;
    }
    onStreamEventRef.current?.({ type: "error", message: result.code }, effectiveCounty);
    setDraft((current) => current || message);
    if (result.code === "bad_request") {
      setComposerError(emptyMessageText);
    } else if (result.code === "session_lost") {
      setSessionId(undefined);
      const note: ThreadItem = { type: "sessionNote", id: itemId("session") };
      setItems((current) => [...current, note]);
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
    const turn = userTurn(itemId("user"), message);
    setItems((current) => [...current, turn]);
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
   * Empties the one running chat and forgets the agent session, so the
   * next message starts a new session. The draft stays, because the user
   * may be typing the next question.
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
