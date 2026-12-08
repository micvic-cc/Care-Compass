"use client";

import { useEffect, useRef } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { suggestedPrompts, suggestedPromptsTitle } from "./suggested-prompts";
import styles from "./thread.module.css";
import type { ThreadItem } from "./thread-items";
import { ErrorNotice, PendingLine, SessionNote } from "./thread-notices";
import { TurnView } from "./turn-view";
import { threadScrollSelector } from "./use-turn-reveal";

type ThreadProps = {
  items: ThreadItem[];
  pending: boolean;
  actions: CardActions;
  onRetry: (errorId: string, message: string) => void;
  onRevealed: (turnId: string) => void;
  onSuggest: (prompt: string) => void;
};

type EmptyThreadProps = {
  onSuggest: (prompt: string) => void;
  disabled: boolean;
};

/**
 * Shows the suggested prompts on an empty chat. A click sends the prompt
 * on the same path as a typed message, so the chips are off while a
 * reply is pending or the app is offline.
 */
export function EmptyThread({ onSuggest, disabled }: EmptyThreadProps) {
  return (
    <div className={styles.empty}>
      <h1 className={styles.emptyTitle}>{suggestedPromptsTitle}</h1>
      <ul className={styles.suggestions}>
        {suggestedPrompts.map((prompt) => (
          <li key={prompt}>
            <button type="button" className={styles.suggestion} onClick={() => onSuggest(prompt)} disabled={disabled}>
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Thread({ items, pending, actions, onRetry, onRevealed, onSuggest }: ThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);

  const last = items.at(-1);
  const replyRevealing = last?.type === "turn" && last.reveal !== undefined && last.turn.author !== "you";
  const replyRevealingRef = useRef(replyRevealing);

  useEffect(() => {
    replyRevealingRef.current = replyRevealing;
  }, [replyRevealing]);

  useEffect(() => {
    if (!replyRevealingRef.current) {
      const scroller = endRef.current?.closest<HTMLElement>(threadScrollSelector);
      scroller?.scrollTo({ top: scroller.scrollHeight });
    }
  }, [items.length, pending]);

  if (items.length === 0 && !pending) {
    return <EmptyThread onSuggest={onSuggest} disabled={actions.disabled} />;
  }

  return (
    <div className={styles.thread}>
      <ol className={styles.items}>
        {items.map((item) => (
          <li key={item.type === "turn" ? item.turn.id : item.id}>
            {item.type === "turn" && <TurnView turn={item.turn} actions={actions} reveal={item.reveal} onRevealed={onRevealed} />}
            {item.type === "error" && (
              <ErrorNotice code={item.code} disabled={actions.disabled} onRetry={() => onRetry(item.id, item.message)} />
            )}
            {item.type === "sessionNote" && <SessionNote />}
          </li>
        ))}
        {pending && (
          <li>
            <PendingLine />
          </li>
        )}
      </ol>
      <div ref={endRef} />
    </div>
  );
}
