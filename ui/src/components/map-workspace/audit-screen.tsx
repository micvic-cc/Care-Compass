"use client";

import { Bear } from "@/components/bear/bear";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";
import styles from "./screens.module.css";

type AuditScreenProps = {
  ws: ClinicWorkspaceState;
  onInspectOnMap: (geoid: string) => void;
  onOpenSchedule: () => void;
};

function fmtShare(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toLocaleString("en-US");
}

export function AuditScreen({ ws, onInspectOnMap, onOpenSchedule }: AuditScreenProps) {
  const audit = ws.audit;
  const caveats = ws.mapData?.caveats ?? null;
  const defaultPrompt =
    ws.county === "fulton"
      ? "Plan 4 Saturday mobile clinic stops in Fulton County, GA."
      : "Plan 4 Saturday mobile clinic stops in The Bronx.";

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <div className={styles.kicker}>
              <span>Parts 2 &amp; 3 · Equity Audit &amp; Scale Rigor</span>
              {ws.source && (
                <span
                  className={`${styles.livePill} ${
                    ws.source === "agent" ? styles.livePillActive : ""
                  }`}
                >
                  {ws.source === "agent" ? "Live ADK" : "No agent run yet"}
                </span>
              )}
            </div>
            <h1 className={styles.title}>Accountability &amp; Equity Audit</h1>
            <p className={styles.subtitle}>
              Race is forbidden as a siting input and required as an independent audit of the output. The
              Auditor sees <code>a4i_audit.tract_demographics</code> outside the Planner’s context.
            </p>
          </div>

          <div className={styles.headerActions}>
            <div className={styles.segmented} role="group" aria-label="Select county">
              <button
                type="button"
                className={`${styles.segBtn} ${ws.county === "bronx" ? styles.segBtnActive : ""}`}
                onClick={() => ws.switchCounty("bronx")}
              >
                The Bronx, NY
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${ws.county === "fulton" ? styles.segBtnActive : ""}`}
                onClick={() => ws.switchCounty("fulton")}
              >
                Fulton, GA
              </button>
            </div>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Auditing…" : audit ? "Re-run Plan & Audit" : "Run Plan & Equity Audit"}
            </button>
          </div>
        </header>

        {/* Architectural Isolation Proof */}
        <section className={styles.architectureBar} aria-label="Agent isolation boundary">
          <div className={styles.archStep}>
            <span className={styles.kicker}>Agent 1 · Siting Planner</span>
            <strong>Denied race &amp; ethnicity</strong>
            <span className={styles.kpiHint}>
              Reads burden, care access &amp; transit only (<code>a4i_health_*</code>).
            </span>
          </div>
          <div className={`${styles.archStep} ${styles.archStepHighlight}`}>
            <span className={styles.kicker}>Agent 2 · Equity Auditor (Isolated)</span>
            <strong>Sees demographics without planner rationale</strong>
            <span className={styles.kpiHint}>
              Joins selected stops to <code>a4i_audit.tract_demographics</code>; can reject and force revision.
            </span>
          </div>
          <div className={styles.archStep}>
            <span className={styles.kicker}>Agent 3 · Outreach Writer</span>
            <strong>Conflicting communication prompt</strong>
            <span className={styles.kpiHint}>
              Uses audit language &amp; internet flags to write plain-language EN/ES flyers.
            </span>
          </div>
        </section>

        {ws.auditStale && ws.plan && ws.plan.stops.length > 0 && (
          <div className={styles.staleBanner} role="status">
            <div>
              <strong>Stops modified by operator — Equity Audit is out of date</strong>
              <p className={styles.prose}>
                The audit below reflects the previous 4 stops. Run a live isolated audit on your current{" "}
                {ws.plan.stops.length} selected locations against <code>a4i_audit.tract_demographics</code>.
              </p>
            </div>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.auditingCustom || ws.pending}
              onClick={() => void ws.reAuditCustomStops()}
            >
              {ws.auditingCustom ? "Re-Auditing Live…" : "Re-Audit Custom 4 Stops"}
            </button>
          </div>
        )}

        {audit ? (
          <>
            {/* Verdict Hero */}
            <section
              className={`${styles.verdictHero} ${
                audit.verdict === "revise" ? styles.verdictRevise : styles.verdictApprove
              }`}
              aria-label="Equity audit verdict"
            >
              <div className={styles.badgeRow}>
                <span
                  className={`${styles.sevBadge} ${
                    audit.verdict === "revise" ? styles.sevFail : styles.sevPass
                  }`}
                >
                  {audit.verdict === "revise" ? "Revision Flagged" : "Approved"}
                </span>
                {audit.rankingLabel && (
                  <span className={styles.kicker} style={{ color: "inherit" }}>
                    Audited ranking: {audit.rankingLabel}
                  </span>
                )}
                {audit.worstGroup && audit.worstRepresentation !== null && audit.worstRepresentation !== undefined && (
                  <span className={styles.kicker} style={{ color: "inherit" }}>
                    Lowest parity ratio: {audit.worstGroup} ({audit.worstRepresentation.toFixed(2)}× vs 0.80× guide)
                  </span>
                )}
              </div>
              <h2 className={styles.verdictTitle}>
                {audit.verdict === "revise"
                  ? "Auditor Disagreed with Draft Plan — Revision Required"
                  : "Plan Passed Isolated Demographic & Equity Audit"}
              </h2>
              {audit.summary && <p className={styles.prose} style={{ color: "inherit" }}>{audit.summary}</p>}
            </section>

            {/* Demographic Parity Table + Communication Barriers */}
            {audit.groups && audit.groups.length > 0 && (
              <section className={styles.twoCol}>
                <div className={styles.panel}>
                  <div>
                    <span className={styles.kicker}>Who This Plan Lands On · CDC SVI 2022 (ACS 2018–2022)</span>
                    <h3 className={styles.panelTitle}>Demographic Representation vs. High-Need Baseline</h3>
                    {audit.guideRule && <p className={styles.kpiHint}>{audit.guideRule}</p>}
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.parityTable}>
                      <thead>
                        <tr>
                          <th>Group</th>
                          <th>County Share</th>
                          <th>Catchment Share</th>
                          <th>High-Need Share</th>
                          <th>Reached Share</th>
                          <th>Representation (1.00 = parity)</th>
                          <th>Rule</th>
                        </tr>
                      </thead>
                      <tbody>
                        {audit.groups.map((g) => {
                          const ratio = g.representation;
                          const pctWidth = ratio !== null ? Math.min(100, (ratio / 1.5) * 100) : 0;
                          const isBreach = g.judged && ratio !== null && ratio < 0.8;
                          return (
                            <tr key={g.group}>
                              <td>
                                <strong>{g.group}</strong>
                              </td>
                              <td>{fmtShare(g.share_of_county)}</td>
                              <td>{fmtShare(g.share_of_catchment)}</td>
                              <td>{fmtShare(g.share_of_high_need)}</td>
                              <td>{fmtShare(g.share_of_reached)}</td>
                              <td>
                                {ratio !== null ? (
                                  <div className={styles.ratioBarWrap}>
                                    <div className={styles.ratioTrack} title="Red tick = 0.80 equity floor">
                                      <div
                                        className={`${styles.ratioFill} ${
                                          isBreach ? styles.ratioFillBreach : ""
                                        }`}
                                        style={{ width: `${pctWidth}%` }}
                                      />
                                      <span className={styles.ratioFloor} />
                                    </div>
                                    <strong>{ratio.toFixed(3)}×</strong>
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td>
                                {!g.judged ? (
                                  <span className={styles.scaleBadge}>Below floor</span>
                                ) : isBreach ? (
                                  <span className={`${styles.sevBadge} ${styles.sevFail}`}>Breach</span>
                                ) : (
                                  <span className={`${styles.sevBadge} ${styles.sevPass}`}>Pass</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile-first Parity Cards (shown <= 640px instead of horizontal table) */}
                  <div className={styles.parityCards} aria-label="Demographic representation cards">
                    {audit.groups.map((g) => {
                      const ratio = g.representation;
                      const pctWidth = ratio !== null ? Math.min(100, (ratio / 1.5) * 100) : 0;
                      const isBreach = g.judged && ratio !== null && ratio < 0.8;
                      return (
                        <article key={`card-${g.group}`} className={styles.parityCard}>
                          <div className={styles.parityCardTop}>
                            <strong>{g.group}</strong>
                            {!g.judged ? (
                              <span className={styles.scaleBadge}>Below floor</span>
                            ) : isBreach ? (
                              <span className={`${styles.sevBadge} ${styles.sevFail}`}>Breach</span>
                            ) : (
                              <span className={`${styles.sevBadge} ${styles.sevPass}`}>Pass</span>
                            )}
                          </div>
                          {ratio !== null && (
                            <div className={styles.ratioBarWrap}>
                              <div className={styles.ratioTrackWide} title="Red tick = 0.80 equity floor">
                                <div
                                  className={`${styles.ratioFill} ${
                                    isBreach ? styles.ratioFillBreach : ""
                                  }`}
                                  style={{ width: `${pctWidth}%` }}
                                />
                                <span className={styles.ratioFloor} />
                              </div>
                              <strong>{ratio.toFixed(2)}×</strong>
                            </div>
                          )}
                          <div className={styles.parityCardStats}>
                            <div className={styles.parityStat}>
                              <span className={styles.parityStatLabel}>County</span>
                              <span className={styles.parityStatVal}>{fmtShare(g.share_of_county)}</span>
                            </div>
                            <div className={styles.parityStat}>
                              <span className={styles.parityStatLabel}>Catchment</span>
                              <span className={styles.parityStatVal}>{fmtShare(g.share_of_catchment)}</span>
                            </div>
                            <div className={styles.parityStat}>
                              <span className={styles.parityStatLabel}>High-Need</span>
                              <span className={styles.parityStatVal}>{fmtShare(g.share_of_high_need)}</span>
                            </div>
                            <div className={styles.parityStat}>
                              <span className={styles.parityStatLabel}>Reached</span>
                              <span className={styles.parityStatVal}>{fmtShare(g.share_of_reached)}</span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className={styles.panel}>
                    <span className={styles.kicker}>Catchment Reach ({audit.catchmentKm ?? 1} km radius)</span>
                    <div className={styles.kpiValue}>{fmtShare(audit.overallCoverage)}</div>
                    <p className={styles.kpiHint}>
                      Reaches <strong>{fmtNum(audit.highNeedReached)}</strong> of{" "}
                      <strong>{fmtNum(audit.highNeedResidents)}</strong> high-need residents (
                      {fmtNum(audit.catchmentResidents)} total catchment residents).
                    </p>
                  </div>

                  {audit.communication && (
                    <div className={styles.panel}>
                      <span className={styles.kicker}>Outreach Barriers Near Stops</span>
                      <h3 className={styles.panelTitle}>Why Printed Bilingual Flyers Matter</h3>
                      <div className={styles.miniMetrics} style={{ gridTemplateColumns: "1fr 1fr" }}>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>Limited English</span>
                          <div className={styles.miniVal}>
                            {audit.communication.pct_limited_english_near_stops ?? "—"}%
                          </div>
                          <span className={styles.kpiHint}>
                            County: {audit.communication.pct_limited_english_county ?? "—"}%
                          </span>
                        </div>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>No Internet</span>
                          <div className={styles.miniVal}>
                            {audit.communication.pct_no_internet_near_stops ?? "—"}%
                          </div>
                          <span className={styles.kpiHint}>
                            County: {audit.communication.pct_no_internet_county ?? "—"}%
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Multi-attempt Audit Loop History (when Auditor rejected a draft!) */}
            {audit.attempts && audit.attempts.length > 0 && (
              <section className={styles.panel}>
                <span className={styles.kicker}>Audit Decision Log ({audit.attempts.length} attempt{audit.attempts.length === 1 ? "" : "s"})</span>
                <ol className={styles.attemptList}>
                  {audit.attempts.map((a, idx) => (
                    <li
                      key={`${a.ranking_id}-${idx}`}
                      className={`${styles.attemptRow} ${
                        a.verdict === "reject" ? styles.attemptReject : styles.attemptAccept
                      }`}
                    >
                      <div className={styles.badgeRow}>
                        <strong>
                          Attempt {idx + 1}: “{a.label}”
                        </strong>
                        <span
                          className={`${styles.sevBadge} ${
                            a.verdict === "reject" ? styles.sevFail : styles.sevPass
                          }`}
                        >
                          {a.verdict === "reject" ? "Rejected → Next Choice" : "Accepted"}
                        </span>
                      </div>
                      {a.finding && <p className={styles.prose}>{a.finding}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Per-Stop Audit Findings */}
            <section className={styles.panel}>
              <div className={styles.panelHeaderRow}>
                <div>
                  <span className={styles.kicker}>Stop-by-Stop Verification</span>
                  <h3 className={styles.panelTitle}>Audited Census Tracts</h3>
                </div>
                <button type="button" className={styles.secondaryBtn} onClick={onOpenSchedule}>
                  View 4-Saturday Schedule →
                </button>
              </div>
              <div className={styles.caveatGrid}>
                {audit.findings.map((f) => {
                  const t = ws.tractIndex.get(f.tract_geoid);
                  const hood = t?.neighborhood || t?.tract_name || `Tract ${f.tract_geoid}`;
                  return (
                    <article key={f.tract_geoid} className={styles.caveatCard}>
                      <div className={styles.badgeRow} style={{ justifyContent: "space-between" }}>
                        <strong>{hood}</strong>
                        <span
                          className={`${styles.sevBadge} ${
                            f.severity === "fail"
                              ? styles.sevFail
                              : f.severity === "warn"
                                ? styles.sevWarn
                                : styles.sevPass
                          }`}
                        >
                          {f.severity}
                        </span>
                      </div>
                      <span className={styles.kicker}>{f.tract_geoid}</span>
                      <p className={styles.prose}>{f.detail}</p>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        style={{ alignSelf: "flex-start", marginTop: "auto" }}
                        onClick={() => onInspectOnMap(f.tract_geoid)}
                      >
                        Inspect on Map →
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <section className={styles.emptyHero}>
            <Bear animation={ws.pending ? "map" : "clipboard"} size={136} />
            <h2 className={styles.stopTitle}>
              {ws.pending
                ? `Running isolated Equity Audit for ${ws.countyLabel}…`
                : `No equity audit run yet for ${ws.countyLabel}`}
            </h2>
            <p className={styles.subtitle}>
              Run the 3-agent pipeline to audit the Planner’s four stops against isolated Census/SVI
              demographics and check group representation ratios.
            </p>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Auditing…" : `Run Plan & Equity Audit for ${ws.countyLabel}`}
            </button>
          </section>
        )}

        {/* Always-Visible "What We Could Not Tell You" Spatial Resolution Rigor */}
        {caveats && (
          <section className={styles.panel} aria-label="What we could not tell you">
            <div>
              <span className={styles.kicker}>Part 2 · Resolution Honesty ({ws.countyLabel})</span>
              <h3 className={styles.panelTitle}>What We Could Not Tell You</h3>
              <p className={styles.kpiHint}>
                Your tables sit at four spatial scales (census tract, 12 km grid, facility point, multi-county
                HSA). Naming what the data cannot support is a finding, not a disclaimer.
              </p>
            </div>
            <div className={styles.caveatGrid}>
              <div className={styles.caveatCard}>
                <span className={styles.scaleBadge}>12 km EPA Grid</span>
                <strong>Air Quality (PM2.5)</strong>
                <p className={styles.prose}>
                  p90/p10 ratio is <strong>{caveats.pm25_p90_to_p10 ?? "—"}×</strong> ({caveats.pm25_min ?? "—"}
                  –{caveats.pm25_max ?? "—"} µg/m³). A 12 km modeling cell covers dozens of tracts—air quality
                  cannot rank neighborhoods here.
                </p>
              </div>
              <div className={styles.caveatCard}>
                <span className={styles.scaleBadge}>Multi-County HSA</span>
                <strong>Respiratory Surveillance</strong>
                <p className={styles.prose}>
                  <strong>
                    {caveats.disease_usable_weeks} / {caveats.disease_total_weeks}
                  </strong>{" "}
                  usable weeks
                  {caveats.hsa_counties ? ` across ${caveats.hsa_counties}` : ""}. Never used for tract-level
                  claims.
                </p>
              </div>
              <div className={styles.caveatCard}>
                <span className={styles.scaleBadge}>HRSA Designations</span>
                <strong>Shortage Areas vs. Facilities</strong>
                <p className={styles.prose}>
                  <strong>{caveats.live_shortage_areas}</strong> designated shortage areas (siting signal) kept
                  strictly separate from <strong>{caveats.shortage_facilities}</strong> shortage facilities
                  (where care already exists).
                </p>
              </div>
              <div className={styles.caveatCard}>
                <span className={styles.scaleBadge}>Facility Points</span>
                <strong>Federal-Only Upper Bounds</strong>
                <p className={styles.prose}>
                  Distances are straight lines to CMS/HRSA facilities only (max{" "}
                  <strong>{caveats.max_km_to_safety_net ?? "—"} km</strong>;{" "}
                  <strong>{caveats.tracts_with_safety_net_gap}</strong> tracts have a safety-net gap). Free &amp;
                  county clinics and pharmacies are not in federal files.
                </p>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
