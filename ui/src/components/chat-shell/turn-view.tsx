"use client";

import { useRef, type CSSProperties } from "react";
import { CardFallback } from "@/components/chat-cards/card-fallback";
import { ChatComponentView, type CardActions } from "@/components/chat-cards/chat-component-view";
import type { ChatTurn, ToolCall } from "@/lib/chat-types";
import { plainText } from "@/lib/plain-text";
import { RevealText } from "./reveal-text";
import type { TurnReveal } from "./reveal-timing";
import styles from "./thread.module.css";
import { useTurnReveal } from "./use-turn-reveal";

type TurnViewProps = {
  turn: ChatTurn;
  actions: CardActions;
  reveal?: TurnReveal;
  onRevealed?: (turnId: string) => void;
  hideSupportingTrace?: boolean;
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
 * Shows one turn. An agent turn puts its label, tool calls and text on a
 * soft block, and its cards follow under the block, so a card never sits
 * inside another surface. A turn with a reveal plan arrives with motion:
 * the user message rises in, and an agent turn shows its block and
 * label, then its words, then its cards.
 */
export function TurnView({ turn, actions, reveal, onRevealed, hideSupportingTrace = false }: TurnViewProps) {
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

  const showBubble = Boolean(turn.text) || (!hideSupportingTrace && turn.toolCalls.length > 0);
  const bubbleAuthor = hideSupportingTrace && turn.author !== "you" ? "Care Compass" : turn.author;

  return (
    <div ref={turnRef} className={styles.agentTurn}>
      {showBubble && (
        <div className={`${styles.agentBubble} ${fadeClass}`} style={fadeStyle}>
          <span className={styles.label}>{bubbleAuthor}</span>
          {!hideSupportingTrace &&
            turn.toolCalls.map((call, index) => (
              <code key={index} className={styles.tool}>
                {formatToolCall(call)}
              </code>
            ))}
          {turn.text && (
            <p className={hideSupportingTrace ? `${styles.text} ${styles.textClamped}` : styles.text}>
              {reveal ? (
                <RevealText text={plainText(turn.text)} startMs={reveal.textStartMs} wordGapMs={reveal.wordGapMs} />
              ) : (
                plainText(turn.text)
              )}
            </p>
          )}
        </div>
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
  );
}
