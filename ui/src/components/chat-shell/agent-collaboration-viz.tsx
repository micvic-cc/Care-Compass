"use client";

import type { AgentAudit, PipelineStages, StageState } from "@/lib/map-types";
import styles from "./agent-collaboration-viz.module.css";

export type AgentRoleKey = "planner" | "auditor" | "explainer";

type AgentCollaborationVizProps = {
  countyName: string;
  stages: PipelineStages;
  pending: boolean;
  stopCount: number;
  alternateCount?: number;
  audit?: AgentAudit | null;
  plannerTools?: string[];
  auditorTools?: string[];
  explainerTools?: string[];
  onSelectAgent?: (role: AgentRoleKey) => void;
};

function nodeClass(state: StageState): string {
  if (state === "running") return styles.nodeRunning;
  if (state === "done") return styles.nodeDone;
  if (state === "revise") return styles.nodeRevise;
  return "";
}

function stateText(state: StageState, role: AgentRoleKey): string {
  if (state === "running") {
    if (role === "planner") return "Ranking…";
    if (role === "auditor") return "Auditing…";
    return "Drafting…";
  }
  if (state === "done") return "Complete";
  if (state === "revise") return "Revise Flagged";
  return "Waiting";
}

function FlowArrow({ active, color }: { active?: boolean; color?: string }) {
  const stroke = color ?? (active ? "#15171c" : "#94a3b8");
  return (
    <svg className={styles.connectorLine} viewBox="0 0 24 22" fill="none" aria-hidden="true">
      <line x1="12" y1="0" x2="12" y2="16" stroke={stroke} strokeWidth="2" strokeDasharray={active ? undefined : "3 3"} />
      <path d="M7 13L12 19L17 13" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Interactive architecture visualization showing how the 3 supporting agents
 * collaborate across a strict data-isolation boundary:
 *   Parallel BigQuery Intake -> 1. Placing Planner (no race)
 *     -- [ISOLATION WALL] --> 2. Equity Auditor (+ a4i_audit.tract_demographics, revise loop)
 *     --> 3. Bilingual Explainer (EN/ES bus-stop flyers)
 */
export function AgentCollaborationViz({
  countyName,
  stages,
  pending,
  stopCount,
  alternateCount = 0,
  audit,
  plannerTools = [],
  auditorTools = [],
  explainerTools = [],
  onSelectAgent,
}: AgentCollaborationVizProps) {
  const uniquePlannerTools = Array.from(new Set(plannerTools));
  const uniqueAuditorTools = Array.from(new Set(auditorTools));
  const uniqueExplainerTools = Array.from(new Set(explainerTools));

  const hasRevise =
    stages.auditor === "revise" ||
    audit?.verdict === "revise" ||
    Boolean(audit?.attempts?.some((a) => a.verdict === "reject"));
  const attemptCount = audit?.attempts?.length ?? 0;

  const worstRatio = audit?.worstRepresentation ?? null;
  const ratioPct = worstRatio !== null ? Math.min(100, (worstRatio / 1.5) * 100) : 0;
  const ratioBreach = Boolean(audit?.breached || (worstRatio !== null && worstRatio < 0.8));

  const statusPillClass = pending
    ? styles.liveBadgeWorking
    : hasRevise
      ? styles.liveBadgeRevise
      : stages.explainer === "done" || audit?.verdict === "approve"
        ? styles.liveBadgePass
        : "";

  const statusPillLabel = pending
    ? "3 Agents Collaborating"
    : hasRevise
      ? "Auditor Flagged Revision"
      : stages.explainer === "done" || audit?.verdict === "approve"
        ? "Verified Pipeline"
        : "Ready";

  return (
    <section className={styles.viz} aria-label="Multi-agent collaboration workflow">
      <div className={styles.headerRow}>
        <span className={styles.kicker}>How Agents Work Together</span>
        <span className={`${styles.liveBadge} ${statusPillClass}`}>{statusPillLabel}</span>
      </div>

      {/* Parallel BigQuery Data Intake (Non-Demographic) */}
      <div className={styles.intakeGrid} aria-label="Parallel non-demographic data sources">
        <div className={styles.dataChip}>
          <span className={styles.dataChipTitle}>Burden</span>
          <span className={styles.dataChipSub}>CDC PLACES</span>
        </div>
        <div className={styles.dataChip}>
          <span className={styles.dataChipTitle}>Care Access</span>
          <span className={styles.dataChipSub}>HRSA / CMS</span>
        </div>
        <div className={styles.dataChip}>
          <span className={styles.dataChipTitle}>Transit</span>
          <span className={styles.dataChipSub}>ACS / ADA</span>
        </div>
      </div>

      <div className={styles.connector}>
        <FlowArrow active={stages.planner !== "idle"} />
        <span className={styles.connectorLabel}>
          Parallel BigQuery gather for <strong>{countyName}</strong> (no race/ethnicity columns)
        </span>
      </div>

      {/* Agent 1: Placing Planner */}
      <button
        type="button"
        className={`${styles.node} ${nodeClass(stages.planner)}`}
        onClick={() => onSelectAgent?.("planner")}
      >
        <div className={styles.nodeTop}>
          <span className={styles.nodeTitleGroup}>
            <span className={styles.stepDot} />
            <span className={styles.nodeTitle}>1. Placing Planner</span>
          </span>
          <span className={styles.nodeState}>{stateText(stages.planner, "planner")}</span>
        </div>
        <p className={styles.nodeDesc}>
          {stopCount > 0
            ? `Ranked ${stopCount + alternateCount} spaced locations and suggested ${stopCount} Saturday clinic stops using burden, transit, and access need only.`
            : "Scores census tracts on chronic burden, uninsured rate, and transit gaps to propose 4 Saturday stops + 4 alternates."}
        </p>
        <div className={styles.tagRow}>
          <span className={styles.guardTag}>Denied Race Input</span>
          {uniquePlannerTools.slice(0, 3).map((tool, idx) => (
            <code key={`${tool}-${idx}`} className={styles.toolMini}>
              {tool}()
            </code>
          ))}
        </div>
      </button>

      {/* Architectural Isolation Wall */}
      <div className={styles.firewall} role="separator" aria-label="Demographic isolation boundary">
        <span className={styles.firewallLine} />
        <span className={styles.firewallLabel}>Isolation Boundary · Tract IDs Only</span>
        <span className={styles.firewallLine} />
      </div>

      {/* Agent 2: Isolated Equity Auditor */}
      <button
        type="button"
        className={`${styles.node} ${nodeClass(stages.auditor)}`}
        onClick={() => onSelectAgent?.("auditor")}
      >
        <div className={styles.nodeTop}>
          <span className={styles.nodeTitleGroup}>
            <span className={styles.stepDot} />
            <span className={styles.nodeTitle}>2. Isolated Equity Auditor</span>
          </span>
          <span className={styles.nodeState}>{stateText(stages.auditor, "auditor")}</span>
        </div>
        <p className={styles.nodeDesc}>
          Receives only the 4 selected tract IDs (never the planner’s rationale) and measures demographic reach
          against high-need county baselines.
        </p>
        <div className={styles.tagRow}>
          <span className={styles.auditSourceTag}>+ a4i_audit.tract_demographics</span>
          {uniqueAuditorTools.slice(0, 2).map((tool, idx) => (
            <code key={`${tool}-${idx}`} className={styles.toolMini}>
              {tool}()
            </code>
          ))}
        </div>

        {worstRatio !== null && audit?.worstGroup && (
          <div className={styles.parityMini}>
            <div className={styles.headerRow}>
              <span className={styles.kicker}>Lowest Parity: {audit.worstGroup}</span>
              <strong style={{ fontSize: 12 }}>
                {worstRatio.toFixed(2)}× {ratioBreach ? "(< 0.80× floor)" : "(≥ 0.80× pass)"}
              </strong>
            </div>
            <div className={styles.parityBarRow}>
              <div className={styles.parityTrack} title="Red marker = 0.80 equity floor">
                <div
                  className={`${styles.parityFill} ${ratioBreach ? styles.parityFillBreach : ""}`}
                  style={{ width: `${ratioPct}%` }}
                />
                <span className={styles.parityFloor} />
              </div>
            </div>
          </div>
        )}
      </button>

      {/* Revise / Rejection Feedback Loop Indicator */}
      <div className={`${styles.reviseLoop} ${hasRevise ? styles.reviseLoopActive : ""}`}>
        <span aria-hidden="true" style={{ fontSize: 15, fontWeight: 700 }}>
          ↺
        </span>
        <span>
          {hasRevise
            ? `Disagreement loop triggered${attemptCount > 1 ? ` (${attemptCount} attempts)` : ""}: Auditor flagged shortfall so operator can revise or swap ranked alternates without leaking demographics to the Planner.`
            : "Disagreement loop: if any judged group falls under 0.80× of its share of need, the Auditor rejects the draft and routes to the next ranked choice."}
        </span>
      </div>

      <div className={styles.connector}>
        <FlowArrow active={stages.explainer !== "idle"} color={stages.explainer === "done" ? "#15803d" : undefined} />
        <span className={styles.connectorLabel}>
          Passes verified stops + limited-English &amp; no-internet flags
        </span>
      </div>

      {/* Agent 3: Bilingual Explainer */}
      <button
        type="button"
        className={`${styles.node} ${nodeClass(stages.explainer)}`}
        onClick={() => onSelectAgent?.("explainer")}
      >
        <div className={styles.nodeTop}>
          <span className={styles.nodeTitleGroup}>
            <span className={styles.stepDot} />
            <span className={styles.nodeTitle}>3. Bilingual Outreach Explainer</span>
          </span>
          <span className={styles.nodeState}>{stateText(stages.explainer, "explainer")}</span>
        </div>
        <p className={styles.nodeDesc}>
          Operates under a conflicting plain-language prompt: strips statistical jargon and writes English &amp;
          Español bus-stop flyers + SMS notices.
        </p>
        <div className={styles.tagRow}>
          <span className={styles.guardTag}>EN / ES · Zero Jargon</span>
          {uniqueExplainerTools.slice(0, 2).map((tool, idx) => (
            <code key={`${tool}-${idx}`} className={styles.toolMini}>
              {tool}()
            </code>
          ))}
        </div>
      </button>
    </section>
  );
}
