"use client";

import { useState, type FormEvent } from "react";
import { Bear, BearAvatar } from "@/components/bear/bear";
import type { ChatResponse, ChatTurn, ToolCall } from "@/lib/chat-types";
import styles from "./chat.module.css";

function formatToolCall(call: ToolCall): string {
  const args = Object.entries(call.args)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(", ");
  return `${call.name}(${args})`;
}

export function Chat() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [source, setSource] = useState<ChatResponse["source"] | undefined>();
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || pending) {
      return;
    }
    setDraft("");
    setError(undefined);
    setPending(true);
    setTurns((current) => [
      ...current,
      { id: `user-${Date.now()}`, author: "you", text: message, toolCalls: [] },
    ]);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message }),
      });
      const reply = await response.json();
      if (!response.ok) {
        throw new Error(reply.error ?? `Request failed with ${response.status}`);
      }
      const data = reply as ChatResponse;
      setSessionId(data.sessionId);
      setSource(data.source);
      setTurns((current) => [...current, ...data.turns]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setPending(false);
    }
  }

  function startOver() {
    setTurns([]);
    setSessionId(undefined);
    setError(undefined);
  }

  return (
    <main className={styles.chat}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.label}>
            {source === "mock" ? "Mock agent" : source === "agent" ? "Live agent" : "Agent test"}
            {source === "agent" && sessionId ? ` · Session ${sessionId.slice(0, 8)}` : ""}
          </span>
          <h1 className={styles.title}>Clinic Plan chat</h1>
        </div>
        <button type="button" className={styles.secondary} onClick={startOver}>
          New session
        </button>
      </header>

      <ol className={styles.turns}>
        {turns.length === 0 && (
          <li className={styles.empty}>
            Ask for a plan, for example: Plan four Saturday stops in Fulton County.
          </li>
        )}
        {turns.map((turn) => (
          <li key={turn.id} className={turn.author === "you" ? styles.userTurn : styles.agentTurn}>
            {turn.author === "you" ? (
              <span className={styles.label}>{turn.author}</span>
            ) : (
              <span className={styles.speaker}>
                <BearAvatar />
                <span className={styles.label}>{turn.author}</span>
              </span>
            )}
            {turn.toolCalls.map((call, index) => (
              <code key={index} className={styles.tool}>
                {formatToolCall(call)}
              </code>
            ))}
            {turn.text && <p className={styles.text}>{turn.text}</p>}
          </li>
        ))}
        {pending && (
          <li>
            <Bear animation="map" size={96} />
          </li>
        )}
      </ol>

      {error && <p className={styles.error}>{error}</p>}

      <form className={styles.composer} onSubmit={send}>
        <input
          className={styles.input}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Message the agents"
          aria-label="Message"
        />
        <button type="submit" className={styles.primary} disabled={pending || !draft.trim()}>
          Send
        </button>
      </form>
    </main>
  );
}
