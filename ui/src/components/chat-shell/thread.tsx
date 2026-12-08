"use client";

import { useEffect, useRef } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import type { CountyKey } from "@/lib/map-types";
import { suggestedPromptsByCounty, suggestedPromptsTitle } from "./suggested-prompts";
import styles from "./thread.module.css";
import type { ThreadItem } from "./thread-items";
import { ErrorNotice, PendingLine, SessionNote } from "./thread-notices";
import { TurnView } from "./turn-view";
import { threadScrollSelector } from "./use-turn-reveal";

type ThreadProps = {
  items: ThreadItem[];
  pending: boolean;
  county?: CountyKey;
  actions: CardActions;
  onRetry: (errorId: string, message: string) => void;
  onRevealed: (turnId: string) => void;
  onSuggest: (prompt: string) => void;
  onOpenAuditDrawer?: () => void;
  supportingAgentCount?: number;
};

type EmptyThreadProps = {
  county?: CountyKey;
  onSuggest: (prompt: string) => void;
  disabled: boolean;
};

/**
 * Shows the suggested prompts on an empty chat. A click sends the prompt
 * on the same path as a typed message, so the chips are off while a
 * reply is pending or the app is offline.
 */
export function EmptyThread({ county = "bronx", onSuggest, disabled }: EmptyThreadProps) {
  const prompts = suggestedPromptsByCounty[county];
  const countyName = county === "fulton" ? "Fulton County, GA" : "The Bronx, NY";
  return (
    <div className={styles.empty}>
      <span className={styles.label}>Planning for {countyName}</span>
      <h1 className={styles.emptyTitle}>{suggestedPromptsTitle}</h1>
      <ul className={styles.suggestions}>
        {prompts.map((prompt) => (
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

function isSupportingOnlyTurn(item: ThreadItem): boolean {
  if (item.type !== "turn") return false;
  const { author, components, invalidComponent } = item.turn;
  if (author === "you" || components.length > 0 || invalidComponent) {
    return false;
  }
  const lower = author.toLowerCase();
  return lower.includes("audit") || lower.includes("explain") || lower.includes("writer");
}

export function Thread({
  items,
  pending,
  county = "bronx",
  actions,
  onRetry,
  onRevealed,
  onSuggest,
  onOpenAuditDrawer,
  supportingAgentCount = 0,
}: ThreadProps) {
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
    return <EmptyThread county={county} onSuggest={onSuggest} disabled={actions.disabled} />;
  }

  const visibleItems = onOpenAuditDrawer ? items.filter((item) => !isSupportingOnlyTurn(item)) : items;

  return (
    <div className={styles.thread}>
      <ol className={styles.items}>
        {visibleItems.map((item) => (
          <li key={item.type === "turn" ? item.turn.id : item.id}>
            {item.type === "turn" && (
              <TurnView
                turn={item.turn}
                actions={actions}
                reveal={item.reveal}
                onRevealed={onRevealed}
                hideSupportingTrace={Boolean(onOpenAuditDrawer)}
              />
            )}
            {item.type === "error" && (
              <ErrorNotice code={item.code} disabled={actions.disabled} onRetry={() => onRetry(item.id, item.message)} />
            )}
            {item.type === "sessionNote" && <SessionNote />}
          </li>
        ))}
        {onOpenAuditDrawer && supportingAgentCount > 0 && !pending && (
          <li>
            <button type="button" className={styles.handoffPill} onClick={onOpenAuditDrawer}>
              <span className={styles.handoffDots} aria-hidden="true">
                <span className={styles.handoffDot} />
                <span className={styles.handoffDot} />
                <span className={styles.handoffDot} />
              </span>
              <span className={styles.handoffText}>
                <strong>Supporting Agents ({supportingAgentCount})</strong> — Planner → Isolated Auditor → Explainer
              </span>
              <span className={styles.handoffCta}>View workflow →</span>
            </button>
          </li>
        )}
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
