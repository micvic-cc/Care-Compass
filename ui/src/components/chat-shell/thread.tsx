"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import type { ChatTurn } from "@/lib/chat-types";
import type { CountyKey } from "@/lib/map-types";
import { detectAgentRole } from "@/lib/stream-parser";
import { planFilters, suggestedPromptsTitle } from "./suggested-prompts";
import styles from "./thread.module.css";
import type { ThreadItem } from "./thread-items";
import { ErrorNotice, PendingLine, SessionNote } from "./thread-notices";
import { TurnView } from "./turn-view";
import { threadScrollSelector } from "./use-turn-reveal";

type ThreadProps = {
  items: ThreadItem[];
  pending: boolean;
  pendingStep: string;
  county: CountyKey;
  actions: CardActions;
  renderPlan: (item: Extract<ThreadItem, { type: "plan" }>) => ReactNode;
  onRetry: (errorId: string, message: string) => void;
  onRevealed: (turnId: string) => void;
  onSuggest: (prompt: string) => void;
  onShowReasoning: () => void;
};

type EmptyThreadProps = {
  county: CountyKey;
  onSuggest: (prompt: string) => void;
  disabled: boolean;
};

/**
 * The demo's first screen in the chat: one filter per ranking. A click
 * sends the filter's prompt on the same path as a typed message.
 */
export function EmptyThread({ county, onSuggest, disabled }: EmptyThreadProps) {
  const countyName = county === "fulton" ? "Fulton County, GA" : "The Bronx, NY";
  return (
    <div className={styles.empty}>
      <span className={styles.label}>Planning for {countyName}</span>
      <h1 className={styles.emptyTitle}>{suggestedPromptsTitle}</h1>
      <ul className={styles.suggestions}>
        {planFilters(county).map(({ label, prompt }) => (
          <li key={label}>
            <button type="button" className={styles.suggestion} onClick={() => onSuggest(prompt)} disabled={disabled}>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Reply = { turns: ChatTurn[]; rest: ThreadItem[] };

type Block = { kind: "item"; item: ThreadItem } | { kind: "reply"; key: string; reply: Reply; live: boolean };

function isAgentTurn(item: ThreadItem): item is Extract<ThreadItem, { type: "turn" }> {
  return item.type === "turn" && item.turn.author !== "you";
}

function toBlocks(items: readonly ThreadItem[], pending: boolean): Block[] {
  const blocks: Block[] = [];
  let reply: Reply | null = null;
  for (const item of items) {
    if (isAgentTurn(item) || item.type === "plan") {
      if (!reply) {
        reply = { turns: [], rest: [] };
        blocks.push({ kind: "reply", key: item.type === "plan" ? item.id : item.turn.id, reply, live: false });
      }
      if (item.type === "plan") reply.rest.push(item);
      else reply.turns.push(item.turn);
      continue;
    }
    reply = null;
    blocks.push({ kind: "item", item });
  }
  const last = blocks.at(-1);
  if (pending && last?.kind === "reply") last.live = true;
  return blocks;
}

/**
 * The turns of a finished reply that the thread shows: the planner's
 * recommendation and any cards. The other agents' work is in Workflow.
 */
function visibleTurns(turns: readonly ChatTurn[]): ChatTurn[] {
  const shown = turns.filter(
    (turn) => turn.components.length > 0 || turn.invalidComponent || (detectAgentRole(turn.author) === "planner" && turn.text),
  );
  if (shown.length > 0) return shown;
  const lastText = turns.findLast((turn) => turn.text);
  return lastText ? [lastText] : [];
}

export function Thread({
  items,
  pending,
  pendingStep,
  county,
  actions,
  renderPlan,
  onRetry,
  onRevealed,
  onSuggest,
  onShowReasoning,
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

  const blocks = toBlocks(items, pending);
  const waiting = pending && blocks.at(-1)?.kind !== "reply";

  return (
    <div className={styles.thread}>
      <ol className={styles.items}>
        {blocks.map((block) => {
          if (block.kind === "reply") {
            if (block.live) {
              return (
                <li key={block.key}>
                  <PendingLine step={pendingStep} />
                </li>
              );
            }
            return (
              <li key={block.key} className={styles.reply}>
                {visibleTurns(block.reply.turns).map((turn) => (
                  <TurnView key={turn.id} turn={turn} actions={actions} onRevealed={onRevealed} hideSupportingTrace />
                ))}
                {block.reply.rest.map((item) => (item.type === "plan" ? <div key={item.id}>{renderPlan(item)}</div> : null))}
                {block.reply.turns.length > 0 && (
                  <button type="button" className={styles.reasoningButton} onClick={onShowReasoning}>
                    Show reasoning
                  </button>
                )}
              </li>
            );
          }
          const { item } = block;
          return (
            <li key={item.type === "turn" ? item.turn.id : item.id}>
              {item.type === "turn" && (
                <TurnView turn={item.turn} actions={actions} reveal={item.reveal} onRevealed={onRevealed} />
              )}
              {item.type === "error" && (
                <ErrorNotice code={item.code} disabled={actions.disabled} onRetry={() => onRetry(item.id, item.message)} />
              )}
              {item.type === "sessionNote" && <SessionNote />}
            </li>
          );
        })}
        {waiting && (
          <li>
            <PendingLine step={pendingStep} />
          </li>
        )}
      </ol>
      <div ref={endRef} />
    </div>
  );
}
