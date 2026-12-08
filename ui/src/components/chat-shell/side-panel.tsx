"use client";

import { useState } from "react";
import { CloseIcon } from "@/components/icons/icons";
import type { RankingComponent, ScheduleComponent, ToolCall } from "@/lib/chat-types";
import type { AgentAudit, AgentPlan, PipelineStages } from "@/lib/map-types";
import { AgentCollaborationViz, type AgentRoleKey } from "./agent-collaboration-viz";
import styles from "./side-panel.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

export const planPanelId = "plan-panel";

export type SupportingAgentEntry = {
  id: string;
  role: AgentRoleKey;
  authorLabel: string;
  text: string;
  toolCalls: ToolCall[];
};

export type AuditDrawerTab = "workflow" | "agents" | "plan";

type SidePanelProps = {
  open: boolean;
  countyName?: string;
  ranking?: RankingComponent;
  schedule?: ScheduleComponent;
  plan?: AgentPlan | null;
  audit?: AgentAudit | null;
  alternateCount?: number;
  stages?: PipelineStages;
  supportingAgents?: SupportingAgentEntry[];
  pending: boolean;
  bearMood: BearMood;
  canClear: boolean;
  onBearDone: () => void;
  onClear: () => void;
  onClose: () => void;
  onOpenMap?: () => void;
  onOpenAudit?: () => void;
  onOpenFlyers?: () => void;
};

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "UTC" });
const countFormat = new Intl.NumberFormat("en-US");

const DEFAULT_STAGES: PipelineStages = {
  planner: "idle",
  auditor: "idle",
  explainer: "idle",
};

function formatToolCall(call: ToolCall): string {
  const args = Object.entries(call.args ?? {})
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(", ");
  return `${call.name}(${args})`;
}

function roleLabel(role: AgentRoleKey): string {
  if (role === "planner") return "1 · Placing Planner";
  if (role === "auditor") return "2 · Isolated Equity Auditor";
  return "3 · Bilingual Explainer";
}

function PlanRow({ small, large, title, detail }: { small?: string; large: string; title: string; detail: string }) {
  return (
    <li className={styles.planRow}>
      <span className={styles.planKey}>
        {small && <span className={styles.planKeySmall}>{small}</span>}
        <span className={styles.planKeyLarge}>{large}</span>
      </span>
      <span className={styles.planText}>
        <span className={styles.planTitle}>{title}</span>
        <span className={styles.planDetail}>{detail}</span>
      </span>
    </li>
  );
}

function PlanList({
  ranking,
  schedule,
  plan,
}: Pick<SidePanelProps, "ranking" | "schedule" | "plan">) {
  if (schedule) {
    return (
      <ol className={styles.plan}>
        {schedule.days.map((day, idx) => {
          const date = new Date(day.date);
          const reach = `${countFormat.format(day.reach)} ${day.reachUnit}`;
          return (
            <PlanRow
              key={`${day.date}-${day.label}`}
              small={`Day ${idx + 1} · ${monthFormat.format(date)}`}
              large={dayFormat.format(date)}
              title={day.label}
              detail={schedule.saved ? reach : `${reach}, not saved yet`}
            />
          );
        })}
      </ol>
    );
  }
  if (ranking) {
    return (
      <ol className={styles.plan}>
        {ranking.items.map((item, index) => (
          <PlanRow key={item.id} small="Day" large={String(index + 1)} title={item.label} detail={item.detail} />
        ))}
      </ol>
    );
  }
  if (plan && plan.stops.length > 0) {
    return (
      <ol className={styles.plan}>
        {plan.stops.map((stop) => (
          <PlanRow
            key={`${stop.saturday}-${stop.tract_geoid}`}
            small="Day"
            large={String(stop.saturday)}
            title={`Tract ${stop.tract_geoid}`}
            detail={stop.reason}
          />
        ))}
      </ol>
    );
  }
  return <p className={styles.planEmpty}>No 4-day plan yet. Ask Cubby to plan stops for {countyNameFallback}.</p>;
}

const countyNameFallback = "your county";

/**
 * Supporting Agents & Audit Drawer for the Chat view.
 *
 * Works as a smooth slide-in right panel on desktop (>=900px) and a native
 * bottom sheet with backdrop scrim on mobile (<900px), mirroring the Map
 * workspace's 3-agent drawer. Includes an interactive visualization of how
 * the Planner, Isolated Equity Auditor, and Bilingual Explainer collaborate.
 */
export function SidePanel({
  open,
  countyName = "The Bronx, NY",
  ranking,
  schedule,
  plan,
  audit,
  alternateCount = 0,
  stages = DEFAULT_STAGES,
  supportingAgents = [],
  pending,
  bearMood,
  canClear,
  onBearDone,
  onClear,
  onClose,
  onOpenMap,
  onOpenAudit,
  onOpenFlyers,
}: SidePanelProps) {
  const [drawerTab, setDrawerTab] = useState<AuditDrawerTab>("workflow");
  const [roleFilter, setRoleFilter] = useState<AgentRoleKey | "all">("all");

  const plannerTools = Array.from(new Set(supportingAgents
    .filter((e) => e.role === "planner")
    .flatMap((e) => e.toolCalls.map((c) => c.name))));
  const auditorTools = Array.from(new Set(supportingAgents
    .filter((e) => e.role === "auditor")
    .flatMap((e) => e.toolCalls.map((c) => c.name))));
  const explainerTools = Array.from(new Set(supportingAgents
    .filter((e) => e.role === "explainer")
    .flatMap((e) => e.toolCalls.map((c) => c.name))));

  const stopCount = schedule?.days.length ?? ranking?.items.length ?? plan?.stops.length ?? 0;

  const filteredAgents =
    roleFilter === "all"
      ? supportingAgents
      : supportingAgents.filter((entry) => entry.role === roleFilter);

  function handleSelectAgentNode(role: AgentRoleKey) {
    setRoleFilter(role);
    setDrawerTab("agents");
  }

  return (
    <>
      {open && <div className={styles.mobileBackdrop} aria-hidden="true" onClick={onClose} />}
      <div className={open ? `${styles.slot} ${styles.slotOpen}` : styles.slot} inert={!open}>
        <aside id={planPanelId} className={styles.panel} aria-label="Supporting agents and equity audit drawer">
          <div className={styles.sheetHandleRow} aria-hidden="true">
            <span className={styles.sheetHandle} />
          </div>

          <header className={styles.drawerHeader}>
            <div className={styles.headerBrand}>
              <button type="button" className={styles.bearButton} aria-label="Hide audit drawer" onClick={onClose}>
                <TopBear mood={open ? bearMood : "idle"} restSize={44} activeSize={52} onDone={onBearDone} />
              </button>
              <div className={styles.headerText}>
                <p className={styles.name}>Supporting Agents &amp; Audit</p>
                <p className={styles.status}>
                  <span className={pending ? styles.dotBusy : styles.dot} aria-hidden="true" />
                  {pending ? "3 agents collaborating…" : `${countyName} · Ready`}
                </p>
              </div>
            </div>
            <button type="button" className={styles.close} aria-label="Close audit drawer" onClick={onClose}>
              <CloseIcon size={18} />
            </button>
          </header>

          {/* Drawer Tabs */}
          <nav className={styles.tabBar} aria-label="Audit drawer sections">
            <button
              type="button"
              className={`${styles.tabBtn} ${drawerTab === "workflow" ? styles.tabBtnActive : ""}`}
              onClick={() => setDrawerTab("workflow")}
            >
              Workflow
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${drawerTab === "agents" ? styles.tabBtnActive : ""}`}
              onClick={() => setDrawerTab("agents")}
            >
              Agents ({supportingAgents.length})
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${drawerTab === "plan" ? styles.tabBtnActive : ""}`}
              onClick={() => setDrawerTab("plan")}
            >
              Plan{stopCount > 0 ? ` (${stopCount})` : ""}
            </button>
          </nav>

          {/* Scrollable Drawer Body */}
          <div className={styles.drawerBody}>
            {drawerTab === "workflow" && (
              <>
                <AgentCollaborationViz
                  countyName={countyName}
                  stages={stages}
                  pending={pending}
                  stopCount={stopCount}
                  alternateCount={alternateCount}
                  audit={audit}
                  plannerTools={plannerTools}
                  auditorTools={auditorTools}
                  explainerTools={explainerTools}
                  onSelectAgent={handleSelectAgentNode}
                />
                <p className={styles.vizHint}>
                  Tap any agent card above to inspect its exact tool calls, reasoning, and audit notes.
                </p>
              </>
            )}

            {drawerTab === "agents" && (
              <>
                <div className={styles.filterRow} role="group" aria-label="Filter supporting agents">
                  {(["all", "planner", "auditor", "explainer"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`${styles.filterChip} ${roleFilter === key ? styles.filterChipActive : ""}`}
                      onClick={() => setRoleFilter(key)}
                    >
                      {key === "all"
                        ? `All (${supportingAgents.length})`
                        : key === "planner"
                          ? "1. Planner"
                          : key === "auditor"
                            ? "2. Auditor"
                            : "3. Explainer"}
                    </button>
                  ))}
                </div>

                {filteredAgents.length > 0 ? (
                  <ol className={styles.traceList}>
                    {filteredAgents.map((entry) => (
                      <li
                        key={entry.id}
                        className={`${styles.traceCard} ${
                          entry.role === "auditor"
                            ? styles.traceAuditor
                            : entry.role === "explainer"
                              ? styles.traceExplainer
                              : styles.tracePlanner
                        }`}
                      >
                        <div className={styles.traceHeader}>
                          <span className={styles.traceRole}>{roleLabel(entry.role)}</span>
                        </div>
                        {entry.toolCalls.length > 0 && (
                          <div className={styles.traceTools}>
                            {entry.toolCalls.map((call, idx) => (
                              <code key={`${call.name}-${idx}`} className={styles.traceToolCode}>
                                {formatToolCall(call)}
                              </code>
                            ))}
                          </div>
                        )}
                        {entry.text && <p className={styles.traceText}>{entry.text}</p>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={styles.planEmpty}>
                    No supporting agent activity yet{roleFilter !== "all" ? ` for ${roleLabel(roleFilter)}` : ""}. Ask
                    Cubby to plan 4 Saturday stops to watch the Planner, Isolated Equity Auditor, and Bilingual
                    Explainer collaborate.
                  </p>
                )}
              </>
            )}

            {drawerTab === "plan" && (
              <>
                <PlanList ranking={ranking} schedule={schedule} plan={plan} />
                {(onOpenMap || onOpenAudit || onOpenFlyers) && (
                  <div className={styles.quickLinks}>
                    {onOpenMap && (
                      <button
                        type="button"
                        className={styles.quickLinkBtn}
                        onClick={() => {
                          onClose();
                          onOpenMap();
                        }}
                      >
                        Open Map →
                      </button>
                    )}
                    {onOpenAudit && (
                      <button
                        type="button"
                        className={styles.quickLinkBtn}
                        onClick={() => {
                          onClose();
                          onOpenAudit();
                        }}
                      >
                        Full Equity Audit →
                      </button>
                    )}
                    {onOpenFlyers && (
                      <button
                        type="button"
                        className={styles.quickLinkBtn}
                        onClick={() => {
                          onClose();
                          onOpenFlyers();
                        }}
                      >
                        Bilingual Flyers →
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <footer className={styles.drawerFooter}>
            <button type="button" className={styles.clear} disabled={!canClear} onClick={onClear}>
              Clear chat
            </button>
          </footer>
        </aside>
      </div>
    </>
  );
}
