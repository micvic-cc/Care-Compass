"use client";

import type { ChatTurn } from "@/lib/chat-types";
import type { AgentAudit, PipelineStages, StageState } from "@/lib/map-types";
import { plainText } from "@/lib/plain-text";
import { detectAgentRole } from "@/lib/stream-parser";
import styles from "./assistant-panel.module.css";

type AgentRole = keyof PipelineStages;

type WorkflowViewProps = {
  turns: readonly ChatTurn[];
  stages: PipelineStages;
  audit: AgentAudit | null;
};

const agents: { role: AgentRole; title: string; job: string }[] = [
  { role: "planner", title: "Planner", job: "Ranks neighborhoods from health, access and transit data. It never sees race or ethnicity." },
  { role: "auditor", title: "Auditor", job: "Checks who the stops reach against census demographics, and can reject the plan." },
  { role: "explainer", title: "Explainer", job: "Writes why each stop was chosen, in plain words for residents." },
];

const stateWords: Record<StageState, string> = {
  idle: "Waiting",
  running: "Working",
  done: "Done",
  revise: "Asked for a change",
};

function auditText(audit: AgentAudit): string {
  const lines = [audit.summary ?? ""];
  for (const [index, attempt] of (audit.attempts ?? []).entries()) {
    const verdict = attempt.verdict === "accept" ? "accepted" : "rejected";
    lines.push(`Attempt ${index + 1}, ${attempt.label}: ${verdict}. ${attempt.finding}`);
  }
  return lines.filter(Boolean).join("\n\n");
}

/**
 * The three agents of the latest run, as cards. Each card fills in when
 * its agent answers, so the user watches the work arrive.
 */
export function WorkflowView({ turns, stages, audit }: WorkflowViewProps) {
  return (
    <ol className={styles.workflow}>
      {agents.map(({ role, title, job }) => {
        const own = turns.filter((turn) => detectAgentRole(turn.author) === role);
        const text =
          role === "auditor" && audit
            ? auditText(audit)
            : own
                .map((turn) => turn.text)
                .filter(Boolean)
                .join("\n\n");
        const queries = Array.from(new Set(own.flatMap((turn) => turn.toolCalls.map((call) => call.name))));
        return (
          <li key={role} className={styles.agentCard} data-state={stages[role]}>
            <div className={styles.agentHeader}>
              <span className={styles.agentTitle}>{title}</span>
              <span className={styles.agentState}>{stateWords[stages[role]]}</span>
            </div>
            <p className={styles.agentText}>{text ? plainText(text) : job}</p>
            {queries.length > 0 && <p className={styles.agentQueries}>Queries: {queries.join(", ")}</p>}
          </li>
        );
      })}
    </ol>
  );
}
