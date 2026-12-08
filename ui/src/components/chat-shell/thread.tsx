"use client";

import { useEffect, useRef } from "react";
import { Bear } from "@/components/bear/bear";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import styles from "./thread.module.css";
import type { ThreadItem } from "./thread-items";
import { ErrorNotice, PendingLine, SessionNote } from "./thread-notices";
import { TurnView } from "./turn-view";

type ThreadProps = {
  items: ThreadItem[];
  pending: boolean;
  panelOpen: boolean;
  actions: CardActions;
  onRetry: (errorId: string, message: string) => void;
};

export function EmptyThread({ panelOpen }: { panelOpen: boolean }) {
  return (
    <div className={styles.empty}>
      <div className={panelOpen ? styles.bearWhenPanelClosed : undefined}>
        <Bear animation="idle" size={160} />
      </div>
      <p className={styles.emptyText}>Ask the nurse bear to plan your clinic stops.</p>
    </div>
  );
}

export function Thread({ items, pending, panelOpen, actions, onRetry }: ThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [items.length, pending]);

  if (items.length === 0 && !pending) {
    return <EmptyThread panelOpen={panelOpen} />;
  }

  return (
    <div className={styles.thread}>
      <ol className={styles.items}>
        {items.map((item) => (
          <li key={item.type === "turn" ? item.turn.id : item.id}>
            {item.type === "turn" && <TurnView turn={item.turn} actions={actions} />}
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
