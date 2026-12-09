"use client";

import { ArrowDownIcon, ArrowUpIcon, CloseIcon } from "@/components/icons/icons";
import type { AgentAudit, AgentPlan, TractProperties } from "@/lib/map-types";
import styles from "./assistant-panel.module.css";

type PlanViewProps = {
  plan: AgentPlan | null;
  audit: AgentAudit | null;
  auditStale: boolean;
  auditingCustom: boolean;
  approved: boolean;
  pending: boolean;
  tractIndex: Map<string, TractProperties>;
  onSwapDays: (dayA: number, dayB: number) => void;
  onRemoveDay: (day: number) => void;
  onShowOnMap: (geoid: string) => void;
  onReAudit: () => void;
  onApprove: () => void;
};

export function stopName(geoid: string, tractIndex: Map<string, TractProperties>): string {
  const tract = tractIndex.get(geoid);
  return tract?.neighborhood || tract?.tract_name || `Census tract ${geoid}`;
}

function auditLine(audit: AgentAudit | null, auditStale: boolean): string | null {
  if (auditStale) return "You changed the stops. Check them again before you approve.";
  if (!audit) return null;
  return audit.verdict === "approve"
    ? "The auditor checked who these stops reach and approved them."
    : "The auditor asked for a change. Read its note in Workflow.";
}

/**
 * The draft plan. The user reorders or removes stops here. Nothing is
 * final: every change marks the audit out of date until it runs again.
 */
export function PlanView({
  plan,
  audit,
  auditStale,
  auditingCustom,
  approved,
  pending,
  tractIndex,
  onSwapDays,
  onRemoveDay,
  onShowOnMap,
  onReAudit,
  onApprove,
}: PlanViewProps) {
  const stops = plan?.stops ?? [];
  if (stops.length === 0) {
    return (
      <p className={styles.empty}>
        {pending ? "The agents are building a plan." : "No plan yet. Pick a filter in the chat to start one."}
      </p>
    );
  }
  const note = auditLine(audit, auditStale);
  const lastDay = stops.at(-1)?.saturday ?? stops.length;
  return (
    <div className={styles.planView}>
      <p className={styles.draftLabel}>{approved ? "Approved plan" : "Draft plan"}</p>
      {note && <p className={styles.auditNote}>{note}</p>}
      {auditStale && (
        <button type="button" className={styles.textButton} disabled={auditingCustom} onClick={onReAudit}>
          {auditingCustom ? "Checking the stops" : "Check these stops again"}
        </button>
      )}
      <ol className={styles.stopList}>
        {stops.map((stop) => (
          <li key={`${stop.saturday}-${stop.tract_geoid}`} className={styles.stopCard}>
            <div className={styles.stopHeader}>
              <span className={styles.stopDay}>Saturday {stop.saturday}</span>
              <span className={styles.stopActions}>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Move Saturday ${stop.saturday} earlier`}
                  disabled={stop.saturday === 1}
                  onClick={() => onSwapDays(stop.saturday, stop.saturday - 1)}
                >
                  <ArrowUpIcon size={16} />
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Move Saturday ${stop.saturday} later`}
                  disabled={stop.saturday === lastDay}
                  onClick={() => onSwapDays(stop.saturday, stop.saturday + 1)}
                >
                  <ArrowDownIcon size={16} />
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Remove Saturday ${stop.saturday}`}
                  onClick={() => onRemoveDay(stop.saturday)}
                >
                  <CloseIcon size={16} />
                </button>
              </span>
            </div>
            <button type="button" className={styles.stopName} onClick={() => onShowOnMap(stop.tract_geoid)}>
              {stopName(stop.tract_geoid, tractIndex)}
            </button>
            <p className={styles.stopReason}>{stop.reason}</p>
          </li>
        ))}
      </ol>
      {approved ? (
        <p className={styles.auditNote}>You approved this plan. Any change makes it a draft again.</p>
      ) : (
        <button type="button" className={styles.approveButton} disabled={pending || auditStale} onClick={onApprove}>
          Approve plan
        </button>
      )}
    </div>
  );
}
