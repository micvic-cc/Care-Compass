import { BearAvatar } from "@/components/bear/bear";
import { CardFallback } from "@/components/chat-cards/card-fallback";
import { ChatComponentView, type CardActions } from "@/components/chat-cards/chat-component-view";
import type { ChatTurn, ToolCall } from "@/lib/chat-types";
import styles from "./thread.module.css";

function formatToolCall(call: ToolCall): string {
  const args = Object.entries(call.args)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(", ");
  return `${call.name}(${args})`;
}

export function TurnView({ turn, actions }: { turn: ChatTurn; actions: CardActions }) {
  if (turn.author === "you") {
    return (
      <div className={styles.userTurn}>
        <p className={styles.userBubble}>{turn.text}</p>
      </div>
    );
  }
  return (
    <div className={styles.agentTurn}>
      <span className={styles.speaker}>
        <BearAvatar size={32} />
        <span className={styles.label}>{turn.author}</span>
      </span>
      <div className={styles.agentBody}>
        {turn.toolCalls.map((call, index) => (
          <code key={index} className={styles.tool}>
            {formatToolCall(call)}
          </code>
        ))}
        {turn.text && <p className={styles.text}>{turn.text}</p>}
        {turn.components.map((component, index) => (
          <ChatComponentView key={`${component.kind}-${index}`} component={component} actions={actions} />
        ))}
        {turn.invalidComponent && <CardFallback />}
      </div>
    </div>
  );
}
