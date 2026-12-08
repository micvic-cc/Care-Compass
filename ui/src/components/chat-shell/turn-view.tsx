"use client";

import { useRef, type CSSProperties } from "react";
import { BearAvatar } from "@/components/bear/bear";
import { CardFallback } from "@/components/chat-cards/card-fallback";
import { ChatComponentView, type CardActions } from "@/components/chat-cards/chat-component-view";
import type { ChatTurn, ToolCall } from "@/lib/chat-types";
import { RevealText } from "./reveal-text";
import type { TurnReveal } from "./reveal-timing";
import styles from "./thread.module.css";
import { useTurnReveal } from "./use-turn-reveal";

type TurnViewProps = {
  turn: ChatTurn;
  actions: CardActions;
  reveal?: TurnReveal;
  onRevealed?: (turnId: string) => void;
};

function formatToolCall(call: ToolCall): string {
  const args = Object.entries(call.args)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(", ");
  return `${call.name}(${args})`;
}

function delayStyle(ms: number): CSSProperties {
  return { "--reveal-delay": `${ms}ms` } as CSSProperties;
}

/**
 * Shows one turn. A turn with a reveal plan arrives with motion: the
 * user message rises in, and an agent turn shows its label, then its
 * words, then its cards.
 */
export function TurnView({ turn, actions, reveal, onRevealed }: TurnViewProps) {
  const turnRef = useRef<HTMLDivElement>(null);
  useTurnReveal(turn.id, reveal, turnRef, onRevealed);

  if (turn.author === "you") {
    return (
      <div ref={turnRef} className={styles.userTurn}>
        <p
          className={reveal ? `${styles.userBubble} ${styles.messageEnter}` : styles.userBubble}
          style={reveal ? delayStyle(reveal.startMs) : undefined}
        >
          {turn.text}
        </p>
      </div>
    );
  }

  const fadeClass = reveal ? styles.fadeEnter : "";
  const fadeStyle = reveal ? delayStyle(reveal.startMs) : undefined;
  const hasCards = turn.components.length > 0 || turn.invalidComponent === true;

  return (
    <div ref={turnRef} className={styles.agentTurn}>
      <span className={`${styles.avatar} ${fadeClass}`} style={fadeStyle}>
        <BearAvatar size={36} />
      </span>
      <div className={styles.agentBody}>
        <span className={`${styles.label} ${fadeClass}`} style={fadeStyle}>
          {turn.author}
        </span>
        {turn.toolCalls.map((call, index) => (
          <code key={index} className={`${styles.tool} ${fadeClass}`} style={fadeStyle}>
            {formatToolCall(call)}
          </code>
        ))}
        {turn.text && (
          <p className={styles.text}>
            {reveal ? <RevealText text={turn.text} startMs={reveal.textStartMs} wordGapMs={reveal.wordGapMs} /> : turn.text}
          </p>
        )}
        {hasCards && (
          <div className={reveal ? `${styles.cards} ${styles.cardEnter}` : styles.cards} style={reveal ? delayStyle(reveal.cardStartMs) : undefined}>
            {turn.components.map((component, index) => (
              <ChatComponentView key={`${component.kind}-${index}`} component={component} actions={actions} />
            ))}
            {turn.invalidComponent && <CardFallback />}
          </div>
        )}
      </div>
    </div>
  );
}
