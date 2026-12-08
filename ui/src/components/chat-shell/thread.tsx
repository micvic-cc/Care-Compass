"use client";

import { useEffect, useRef } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import styles from "./thread.module.css";
import type { ThreadItem } from "./thread-items";
import { ErrorNotice, PendingLine, SessionNote } from "./thread-notices";
import { TurnView } from "./turn-view";

type ThreadProps = {
  items: ThreadItem[];
  pending: boolean;
  actions: CardActions;
  onRetry: (errorId: string, message: string) => void;
  onRevealed: (turnId: string) => void;
};

export function EmptyThread() {
  return (
    <div className={styles.empty}>
      <p className={styles.emptyText}>Ask the nurse bear to plan your clinic stops.</p>
    </div>
  );
}

export function Thread({ items, pending, actions, onRetry, onRevealed }: ThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);

  const last = items.at(-1);
  const replyRevealing = last?.type === "turn" && last.reveal !== undefined && last.turn.author !== "you";
  const replyRevealingRef = useRef(replyRevealing);

  useEffect(() => {
    replyRevealingRef.current = replyRevealing;
  }, [replyRevealing]);

  useEffect(() => {
    if (!replyRevealingRef.current) {
      endRef.current?.scrollIntoView({ block: "end" });
    }
  }, [items.length, pending]);

  if (items.length === 0 && !pending) {
    return <EmptyThread />;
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
