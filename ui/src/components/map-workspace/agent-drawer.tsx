"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BearAvatar } from "@/components/bear/bear";
import { AgentCollaborationViz } from "@/components/chat-shell/agent-collaboration-viz";
import { formatFlyerWithParking } from "@/lib/stream-parser";
import type {
  AgentAudit,
  AgentPlan,
  BilingualFlyer,
  CountyCaveats,
  CountyKey,
  PipelineStages,
  RankedLocation,
  StageState,
  StreamTurn,
  TractProperties,
} from "@/lib/map-types";
import styles from "./map-workspace.module.css";

export type DrawerTab = "plan" | "workflow" | "flyer" | "chat";

type AgentDrawerProps = {
  county: CountyKey;
  countyName: string;
  activeTab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  onClose: () => void;
  stages: PipelineStages;
  source: "agent" | "mock" | null;
  pending: boolean;
  error: string | null;
  turns: StreamTurn[];
  plan: AgentPlan | null;
  rankedLocations: RankedLocation[];
  audit: AgentAudit | null;
  auditStale: boolean;
  auditingCustom: boolean;
  flyer: BilingualFlyer | null;
  caveats: CountyCaveats | null;
  tractIndex: Map<string, TractProperties>;
  selectedTractId: string | null;
  onFocusStop: (geoid: string) => void;
  onDrillStreet?: (day: number, geoid: string) => void;
  onSwapDays?: (dayA: number, dayB: number) => void;
  onSwapAlternate: (day: number, alt: RankedLocation) => void;
  onReAuditCustom: () => void;
  onSendPrompt: (message: string) => void;
  onReset: () => void;
};

const DEMO_PROMPTS: Record<CountyKey, string[]> = {
  bronx: [
    "Plan 4 Saturday mobile clinic stops in The Bronx.",
    "Plan 4 Saturday stops in The Bronx prioritizing mobility difficulty and ADA subway gaps.",
    "Plan 4 Saturday stops in The Bronx and document why 12 km PM2.5 and unavailable respiratory trends cannot rank neighborhoods.",
  ],
  fulton: [
    "Plan 4 Saturday mobile clinic stops in Fulton County, GA.",
    "Plan 4 Saturday stops in Fulton County, GA prioritizing safety-net clinic distance gaps and no-vehicle households.",
    "Plan 4 Saturday stops in Fulton County, GA and document empty federal HPSA shortage areas and 12 km PM2.5 limits.",
  ],
};

function stageClass(state: StageState): string {
  if (state === "running") return styles.stageRunning;
  if (state === "done") return styles.stageDone;
  if (state === "revise") return styles.stageRevise;
  return "";
}

function stageLabel(state: StageState): string {
  if (state === "running") return "Working…";
  if (state === "done") return "Complete";
  if (state === "revise") return "Revise flagged";
  return "Waiting";
}

function formatScale(scale: string): string {
  if (scale === "grid_12km") return "12 km grid";
  if (scale === "health_service_area") return "Multi-county HSA";
  if (scale === "facility") return "Facility point";
  return "Census tract";
}

export function AgentDrawer({
  county,
  countyName,
  activeTab,
  onTabChange,
  onClose,
  stages,
  source,
  pending,
  error,
  turns,
  plan,
  rankedLocations,
  audit,
  auditStale,
  auditingCustom,
  flyer,
  caveats,
  tractIndex,
  selectedTractId,
  onFocusStop,
  onDrillStreet,
  onSwapDays,
  onSwapAlternate,
  onReAuditCustom,
  onSendPrompt,
  onReset,
}: AgentDrawerProps) {
  const [draft, setDraft] = useState("");
  const [lang, setLang] = useState<"en" | "es">("en");
  const [copied, setCopied] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!pending) {
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => {
      clearInterval(id);
      setElapsedSec(0);
    };
  }, [pending]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const msg = draft.trim();
    if (!msg || pending) return;
    setDraft("");
    onSendPrompt(msg);
  }

  const renderedFlyerText = flyer
    ? formatFlyerWithParking(flyer, plan?.stops ?? [], lang === "es" ? "es" : "en")
    : "";

  async function copyFlyer() {
    if (!flyer) return;
    try {
      await navigator.clipboard.writeText(renderedFlyerText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  const findingByTract = new Map<string, { severity: "pass" | "warn" | "fail"; detail: string }>();
  for (const f of audit?.findings ?? []) {
    findingByTract.set(f.tract_geoid, { severity: f.severity, detail: f.detail });
  }

  return (
    <aside className={styles.drawer} aria-label="Three-agent clinic planning drawer">
      <div className={styles.sheetHandleRow} aria-hidden="true">
        <span className={styles.sheetHandle} />
      </div>
      <header className={styles.drawerHeader}>
        <div className={styles.drawerBrand}>
          <BearAvatar size={38} />
          <div>
            <div className={styles.drawerTitle}>Clinic Plan Broker</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
              <span className={styles.microLabel}>{countyName}</span>
              {source && (
                <span className={`${styles.sourceTag} ${source === "agent" ? styles.sourceTagLive : ""}`}>
                  {source === "agent" ? "Live ADK" : "No agent run yet"}
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className={styles.smallBtn} onClick={onReset} disabled={pending}>
            Reset
          </button>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Collapse drawer">
            ×
          </button>
        </div>
      </header>

      {/* Live 3-Stage Architecture Pipeline */}
      <div className={styles.pipeline} aria-label="Multi-agent pipeline status">
        <div className={`${styles.stage} ${stageClass(stages.planner)}`}>
          <div className={styles.stageTop}>
            <span className={styles.stageDot} />
            1. Planner
          </div>
          <span className={styles.stageSub}>
            <span className={styles.stagePrefix}>No race input · </span>
            {stageLabel(stages.planner)}
          </span>
        </div>
        <div className={`${styles.stage} ${stageClass(stages.auditor)}`}>
          <div className={styles.stageTop}>
            <span className={styles.stageDot} />
            2. Auditor
          </div>
          <span className={styles.stageSub}>
            <span className={styles.stagePrefix}>Equity check · </span>
            {stageLabel(stages.auditor)}
          </span>
        </div>
        <div className={`${styles.stage} ${stageClass(stages.explainer)}`}>
          <div className={styles.stageTop}>
            <span className={styles.stageDot} />
            3. Explainer
          </div>
          <span className={styles.stageSub}>
            <span className={styles.stagePrefix}>EN/ES flyer · </span>
            {stageLabel(stages.explainer)}
          </span>
        </div>
      </div>

      {/* Drawer Tabs */}
      <nav className={styles.tabBar} aria-label="Drawer sections">
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "plan" ? styles.tabBtnActive : ""}`}
          onClick={() => onTabChange("plan")}
        >
          Schedule{plan ? ` (${plan.stops.length})` : ""}
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "workflow" ? styles.tabBtnActive : ""}`}
          onClick={() => onTabChange("workflow")}
        >
          Workflow
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "flyer" ? styles.tabBtnActive : ""}`}
          onClick={() => onTabChange("flyer")}
        >
          Flyer
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "chat" ? styles.tabBtnActive : ""}`}
          onClick={() => onTabChange("chat")}
        >
          Trace
        </button>
      </nav>

      {/* Drawer Body */}
      <div className={styles.drawerBody}>
        {activeTab === "plan" && (
          <>
            {auditStale && plan && plan.stops.length > 0 && (
              <div className={styles.verdictBanner} style={{ background: "#fffbeb", borderColor: "#d97706", color: "#78350f" }}>
                <span className={styles.verdictHeadline}>Stops Changed — Re-Audit Required</span>
                <span className={styles.stopReason}>
                  You modified the 4 daily stops. Run a live isolated equity audit on your current selection.
                </span>
                <button
                  type="button"
                  className={styles.askTractBtn}
                  style={{ marginTop: 6 }}
                  disabled={auditingCustom || pending}
                  onClick={onReAuditCustom}
                >
                  {auditingCustom ? "Re-Auditing Live…" : "Re-Audit Custom 4 Stops"}
                </button>
              </div>
            )}

            {audit && (
              <div
                className={`${styles.verdictBanner} ${
                  audit.verdict === "revise" ? styles.verdictRevise : styles.verdictApprove
                }`}
              >
                <span className={styles.verdictHeadline}>
                  {audit.verdict === "revise"
                    ? "Revision Requested — Auditor Disagrees with Planner"
                    : "Equity Audit Approved"}
                </span>
                <span className={styles.stopReason}>
                  {audit.verdict === "revise"
                    ? "The isolated Equity Auditor checked demographics denied to the Planner and flagged a stop below."
                    : "All proposed stops cleared the isolated demographic and resolution audit."}
                </span>
              </div>
            )}

            {plan && plan.stops.length > 0 ? (
              <ol className={styles.stopList}>
                {plan.stops.map((stop) => {
                  const tract = tractIndex.get(stop.tract_geoid);
                  const finding = findingByTract.get(stop.tract_geoid);
                  const hood = tract?.neighborhood || tract?.tract_name || `Tract ${stop.tract_geoid}`;
                  const isSelected = selectedTractId === stop.tract_geoid;
                  return (
                    <li
                      key={`${stop.saturday}-${stop.tract_geoid}`}
                      className={`${styles.stopCard} ${
                        finding?.severity === "fail"
                          ? styles.stopCardFail
                          : isSelected
                            ? styles.stopCardSelected
                            : ""
                      }`}
                      onClick={() => onFocusStop(stop.tract_geoid)}
                    >
                      <div className={styles.stopHeader}>
                        <div className={styles.stopBadgeRow}>
                          <span className={styles.satBadge}>Day {stop.saturday} · Sat {stop.saturday}</span>
                          <strong>{hood}</strong>
                        </div>
                        <div className={styles.stopBadgeRow}>
                          {onSwapDays && stop.saturday > 1 && (
                            <button
                              type="button"
                              className={styles.slotIconBtn}
                              aria-label={`Move ${hood} to Day ${stop.saturday - 1}`}
                              title={`Move to Day ${stop.saturday - 1}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSwapDays(stop.saturday, stop.saturday - 1);
                              }}
                            >
                              ↑
                            </button>
                          )}
                          {onSwapDays && stop.saturday < 4 && (
                            <button
                              type="button"
                              className={styles.slotIconBtn}
                              aria-label={`Move ${hood} to Day ${stop.saturday + 1}`}
                              title={`Move to Day ${stop.saturday + 1}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSwapDays(stop.saturday, stop.saturday + 1);
                              }}
                            >
                              ↓
                            </button>
                          )}
                          {finding && (
                            <span
                              className={`${styles.sevBadge} ${
                                finding.severity === "fail"
                                  ? styles.sevFail
                                  : finding.severity === "warn"
                                    ? styles.sevWarn
                                    : styles.sevPass
                              }`}
                            >
                              {finding.severity}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className={styles.stopBadgeRow} style={{ justifyContent: "space-between" }}>
                        <div className={styles.stopBadgeRow}>
                          <span className={styles.microLabel}>{stop.tract_geoid}</span>
                          <span className={styles.resBadge}>Scale: {formatScale(stop.resolution)}</span>
                        </div>
                        {onDrillStreet && (
                          <button
                            type="button"
                            className={styles.slotCurbBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDrillStreet(stop.saturday, stop.tract_geoid);
                            }}
                          >
                            Street &amp; Curb →
                          </button>
                        )}
                      </div>
                      {stop.parking && (
                        <div className={styles.curbInlineBox}>
                          <strong>Park van at:</strong> {stop.parking.label}
                          <div className={styles.microLabel} style={{ marginTop: 2 }}>
                            {stop.parking.cornerOrBay}
                          </div>
                        </div>
                      )}
                      <p className={styles.stopReason}>{stop.reason}</p>
                      {finding && (
                        <div
                          className={`${styles.auditNote} ${
                            finding.severity === "fail"
                              ? styles.auditNoteFail
                              : finding.severity === "warn"
                                ? styles.auditNoteWarn
                                : styles.auditNotePass
                          }`}
                        >
                          <strong>Auditor ({finding.severity.toUpperCase()}):</strong> {finding.detail}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className={styles.emptyState}>
                <p>No 4-Saturday plan generated yet for {countyName}.</p>
                <button
                  type="button"
                  className={styles.askTractBtn}
                  disabled={pending}
                  onClick={() => {
                    onTabChange("chat");
                    onSendPrompt(DEMO_PROMPTS[county][0]);
                  }}
                >
                  Run 3-Agent Placing Plan for {countyName}
                </button>
              </div>
            )}

            {plan && plan.stops.length > 0 && rankedLocations.length > 0 && (() => {
              const activeIds = new Set(plan.stops.map((s) => s.tract_geoid));
              const alts = rankedLocations.filter((loc) => !activeIds.has(loc.tract_geoid));
              if (alts.length === 0) return null;
              return (
                <section className={styles.caveatsBox} aria-label="Ranked alternate stops">
                  <span className={styles.microLabel}>
                    Ranked Alternates (#5–#{rankedLocations.length}) · Swap into any day
                  </span>
                  <ol className={styles.stopList}>
                    {alts.map((alt) => {
                      const tract = tractIndex.get(alt.tract_geoid);
                      const hood = alt.name || tract?.neighborhood || tract?.tract_name || `Tract ${alt.tract_geoid}`;
                      return (
                        <li key={alt.tract_geoid} className={styles.stopCard} style={{ cursor: "default" }}>
                          <div className={styles.stopHeader}>
                            <div className={styles.stopBadgeRow}>
                              <span className={styles.resBadge}>Rank #{alt.position}</span>
                              <strong>{hood}</strong>
                            </div>
                            <button
                              type="button"
                              className={styles.smallBtn}
                              onClick={() => onFocusStop(alt.tract_geoid)}
                            >
                              Map
                            </button>
                          </div>
                          <p className={styles.stopReason}>{alt.reason}</p>
                          <div className={styles.dayPickerGrid}>
                            {[1, 2, 3, 4].map((day) => (
                              <button
                                key={day}
                                type="button"
                                className={styles.dayPickBtn}
                                onClick={() => onSwapAlternate(day, alt)}
                              >
                                → Day {day}
                              </button>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })()}

            {caveats && (
              <section className={styles.caveatsBox} aria-label="Data resolution caveats">
                <span className={styles.microLabel}>What we could not tell you ({countyName})</span>
                <ul className={styles.caveatsList}>
                  <li>
                    <strong>Air quality (12 km grid):</strong> PM2.5 p90/p10 is{" "}
                    <strong>{caveats.pm25_p90_to_p10 ?? "—"}×</strong> ({caveats.pm25_min ?? "—"}–
                    {caveats.pm25_max ?? "—"} µg/m³); cannot distinguish neighborhoods.
                  </li>
                  <li>
                    <strong>Respiratory trend (multi-county HSA):</strong>{" "}
                    <strong>
                      {caveats.disease_usable_weeks} / {caveats.disease_total_weeks}
                    </strong>{" "}
                    usable weeks
                    {caveats.hsa_counties ? ` across ${caveats.hsa_counties}` : ""}.
                  </li>
                  <li>
                    <strong>Federal shortage areas:</strong>{" "}
                    <strong>{caveats.live_shortage_areas}</strong> designated areas (vs.{" "}
                    {caveats.shortage_facilities} shortage facilities — kept strictly separate).
                  </li>
                  <li>
                    <strong>Care distances:</strong> Straight-line upper bounds to federal CMS/HRSA facilities only
                    (free/county clinics and pharmacies excluded).
                  </li>
                </ul>
              </section>
            )}
          </>
        )}

        {activeTab === "workflow" && (
          <AgentCollaborationViz
            countyName={countyName}
            stages={stages}
            pending={pending}
            stopCount={plan?.stops.length ?? 0}
            alternateCount={Math.max(0, rankedLocations.length - (plan?.stops.length ?? 0))}
            audit={audit}
            plannerTools={Array.from(new Set(turns
              .filter((t) => t.author.toLowerCase().includes("plan"))
              .flatMap((t) => t.toolCalls.map((c) => c.name))))}
            auditorTools={Array.from(new Set(turns
              .filter((t) => t.author.toLowerCase().includes("audit"))
              .flatMap((t) => t.toolCalls.map((c) => c.name))))}
            explainerTools={Array.from(new Set(turns
              .filter((t) => t.author.toLowerCase().includes("explain"))
              .flatMap((t) => t.toolCalls.map((c) => c.name))))}
            onSelectAgent={() => onTabChange("chat")}
          />
        )}

        {activeTab === "flyer" && (
          <>
            {flyer ? (
              <>
                <div className={styles.flyerControls}>
                  <div className={styles.langToggle} role="group" aria-label="Flyer language">
                    <button
                      type="button"
                      className={`${styles.langBtn} ${lang === "en" ? styles.langBtnActive : ""}`}
                      onClick={() => setLang("en")}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      className={`${styles.langBtn} ${lang === "es" ? styles.langBtnActive : ""}`}
                      onClick={() => setLang("es")}
                    >
                      Español
                    </button>
                  </div>
                  <div className={styles.actionRow}>
                    <button type="button" className={styles.smallBtn} onClick={copyFlyer}>
                      {copied ? "Copied!" : "Copy"}
                    </button>
                    <button type="button" className={styles.smallBtn} onClick={() => window.print()}>
                      Print
                    </button>
                  </div>
                </div>
                <span className={styles.microLabel}>
                  Agent 3 (Explainer) — Plain-language bus-stop notice (no statistical jargon)
                </span>
                <article className={styles.flyerSheet}>{renderedFlyerText}</article>
              </>
            ) : (
              <div className={styles.emptyState}>
                <p>Run a placing plan first to generate the bilingual English &amp; Spanish resident flyer.</p>
                <button
                  type="button"
                  className={styles.askTractBtn}
                  disabled={pending}
                  onClick={() => onSendPrompt(DEMO_PROMPTS[county][0])}
                >
                  Generate Plan &amp; Bilingual Flyer
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === "chat" && (
          <>
            {turns.length === 0 && (
              <div className={styles.promptChips}>
                <span className={styles.microLabel}>One-click {countyName} demo prompts</span>
                {DEMO_PROMPTS[county].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className={styles.promptChip}
                    disabled={pending}
                    onClick={() => onSendPrompt(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            <ol className={styles.turnList}>
              {turns.map((turn) => (
                <li
                  key={turn.id}
                  className={`${styles.turnCard} ${turn.author === "you" ? styles.turnUser : ""}`}
                >
                  <span className={styles.microLabel}>{turn.author}</span>
                  {turn.toolCalls.length > 0 && (
                    <div className={styles.toolChips}>
                      {turn.toolCalls.map((call, idx) => (
                        <code key={`${call.name}-${idx}`} className={styles.toolChip}>
                          {call.name}()
                        </code>
                      ))}
                    </div>
                  )}
                  {turn.text && <p className={styles.turnText}>{turn.text}</p>}
                </li>
              ))}
              {pending && (
                <li className={styles.microLabel}>
                  Running 3-agent workflow (typically 60–110s)… {elapsedSec}s
                </li>
              )}
            </ol>
          </>
        )}

        {error && (
          <div className={`${styles.verdictBanner} ${styles.verdictRevise}`}>
            <span className={styles.verdictHeadline}>Stream Error</span>
            <span className={styles.stopReason}>{error}</span>
          </div>
        )}
      </div>

      {/* Persistent Chat Composer */}
      <form className={styles.composer} onSubmit={handleSubmit}>
        <input
          className={styles.composerInput}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Ask the 3 agents about ${countyName}…`}
          aria-label="Message the three agents"
        />
        <button type="submit" className={styles.sendBtn} disabled={pending || !draft.trim()}>
          Send
        </button>
      </form>
    </aside>
  );
}
