"use client";

import { Bear } from "@/components/bear/bear";
import { getVanKitSpecs } from "@/lib/van-toolkits";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";
import styles from "./screens.module.css";

type ScheduleScreenProps = {
  ws: ClinicWorkspaceState;
  onInspectOnMap: (geoid: string) => void;
  onDrillStreetOnMap: (day: number, geoid: string) => void;
  onOpenAudit: () => void;
  onOpenFlyers: () => void;
  onOpenMissionSetup: () => void;
};

function fmtPct(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${v.toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toLocaleString("en-US");
}

function formatScale(scale: string): string {
  if (scale === "grid_12km") return "12 km grid";
  if (scale === "health_service_area") return "Multi-county HSA";
  if (scale === "facility") return "Facility point";
  return "Census tract";
}

export function ScheduleScreen({
  ws,
  onInspectOnMap,
  onDrillStreetOnMap,
  onOpenAudit,
  onOpenFlyers,
  onOpenMissionSetup,
}: ScheduleScreenProps) {
  const stops = ws.plan?.stops ?? [];
  const equippedSpecs = getVanKitSpecs(ws.selectedKits);
  const findingByTract = new Map(
    (ws.audit?.findings ?? []).map((f) => [f.tract_geoid, f]),
  );

  const directPop = stops.reduce((sum, s) => {
    const t = ws.tractIndex.get(s.tract_geoid);
    return sum + (t?.total_pop ?? 0);
  }, 0);

  const uninsVals = stops
    .map((s) => ws.tractIndex.get(s.tract_geoid)?.pct_uninsured)
    .filter((v): v is number => typeof v === "number");
  const avgUninsured =
    uninsVals.length > 0 ? uninsVals.reduce((a, b) => a + b, 0) / uninsVals.length : null;

  const defaultPrompt = ws.missionPrompt;

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <div className={styles.kicker}>
              <span>Part 1 · Deployment Calendar</span>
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
            <h1 className={styles.title}>Four-Saturday Mobile Clinic Schedule</h1>
            <p className={styles.subtitle}>
              Each selection assigns one neighborhood location for that Saturday (9:00 AM – 2:00 PM) in{" "}
              <strong>{ws.countyLabel}</strong>
              {ws.audit?.rankingLabel ? ` — ranked under “${ws.audit.rankingLabel}”.` : "."}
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
              className={styles.secondaryBtn}
              onClick={onOpenMissionSetup}
            >
              Van Kit ({ws.selectedKits.length}) · Setup
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => window.print()}
              disabled={stops.length === 0}
            >
              Print Schedule
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Agents Working…" : stops.length > 0 ? "Re-run Plan" : "Generate 4-Saturday Plan"}
            </button>
          </div>
        </header>

        {/* Equipped Van Clinical Loadout Summary */}
        <section className={styles.panel} aria-label="Equipped mobile van clinical loadout">
          <div className={styles.panelHeaderRow}>
            <div>
              <span className={styles.kicker}>Equipped Van Clinical Loadout · {equippedSpecs.length} Active Kits</span>
              <h2 className={styles.panelTitle}>Onboard Screening &amp; Treatment Capabilities</h2>
            </div>
            <button type="button" className={styles.secondaryBtn} onClick={onOpenMissionSetup}>
              Edit Van Tools →
            </button>
          </div>
          <div className={styles.badgeRow}>
            {equippedSpecs.map((kit) => (
              <span key={kit.id} className={styles.satNumber}>
                ✓ {kit.title}
              </span>
            ))}
            {ws.customTools.trim() && (
              <span className={styles.scaleBadge}>+ {ws.customTools.trim()}</span>
            )}
          </div>
          <p className={styles.kpiHint}>
            <strong>Target conditions &amp; equipment:</strong>{" "}
            {equippedSpecs.map((k) => `${k.shortTag} (${k.equipment})`).join(" · ")}
          </p>
        </section>

        {stops.length > 0 ? (
          <>
            {ws.auditStale && (
              <div className={styles.staleBanner} role="status">
                <div>
                  <strong>Custom stop selection changed — Equity Re-Audit required</strong>
                  <p className={styles.prose}>
                    The previous equity audit covered the original 4 suggested stops. Re-audit your current 4
                    locations live against isolated Census/SVI demographics (<code>a4i_audit.tract_demographics</code>).
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={ws.auditingCustom || ws.pending}
                  onClick={() => void ws.reAuditCustomStops()}
                >
                  {ws.auditingCustom ? "Re-Auditing Live…" : "Re-Audit These 4 Stops Now"}
                </button>
              </div>
            )}

            <section className={styles.kpiGrid} aria-label="Schedule summary metrics">
              <div className={styles.kpiCard}>
                <span className={styles.kicker}>Scheduled Stops</span>
                <span className={styles.kpiValue}>{stops.length} Saturdays</span>
                <span className={styles.kpiHint}>One mobile van · 9:00 AM – 2:00 PM</span>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kicker}>Direct Tract Residents</span>
                <span className={styles.kpiValue}>{fmtNum(directPop)}</span>
                <span className={styles.kpiHint}>
                  {ws.audit?.catchmentResidents
                    ? `${fmtNum(ws.audit.catchmentResidents)} within ${ws.audit.catchmentKm ?? 1} km catchment`
                    : "Combined population of the 4 selected tracts"}
                </span>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kicker}>Avg Uninsured (18–64)</span>
                <span className={styles.kpiValue}>{fmtPct(avgUninsured)}</span>
                <span className={styles.kpiHint}>CDC PLACES modeled prevalence</span>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kicker}>Equity Audit Status</span>
                <span className={styles.kpiValue}>
                  {ws.auditStale
                    ? "Re-Audit Needed"
                    : ws.audit
                      ? ws.audit.verdict === "approve"
                        ? "Approved"
                        : "Revise Flagged"
                      : "Pending"}
                </span>
                <span className={styles.kpiHint}>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    style={{ marginTop: 6, width: "100%", minHeight: 36, padding: "6px 10px" }}
                    onClick={onOpenAudit}
                  >
                    Open Audit →
                  </button>
                </span>
              </div>
            </section>

            <section className={styles.scheduleGrid} aria-label="Four Saturday clinic stops">
              {stops.map((stop) => {
                const tract = ws.tractIndex.get(stop.tract_geoid);
                const finding = findingByTract.get(stop.tract_geoid);
                const hood = tract?.neighborhood || tract?.tract_name || `Census Tract ${stop.tract_geoid}`;
                const noVeh = tract?.pct_no_vehicle_acs2024 ?? tract?.pct_no_vehicle;

                return (
                  <article
                    key={`${stop.saturday}-${stop.tract_geoid}`}
                    className={`${styles.stopCard} ${
                      finding?.severity === "fail" ? styles.stopCardFail : ""
                    }`}
                  >
                    <div className={styles.stopCardTop}>
                      <div className={styles.stopDayTag}>
                        <span className={styles.satNumber}>Day {stop.saturday} · Saturday {stop.saturday}</span>
                        <span className={styles.kicker}>Tract {stop.tract_geoid}</span>
                      </div>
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
                          Audit: {finding.severity}
                        </span>
                      )}
                    </div>

                    <div className={styles.stopBody}>
                      <div>
                        <h2 className={styles.stopTitle}>{hood}</h2>
                        <div className={styles.badgeRow} style={{ marginTop: 6 }}>
                          <span className={styles.scaleBadge}>Scale: {formatScale(stop.resolution)}</span>
                          {tract?.max_hpsa_score !== null && tract?.max_hpsa_score !== undefined && (
                            <span className={styles.scaleBadge}>HPSA Score {tract.max_hpsa_score}</span>
                          )}
                          {tract?.pct_limited_english !== null && tract?.pct_limited_english !== undefined && (
                            <span className={styles.scaleBadge}>
                              {tract.pct_limited_english.toFixed(1)}% Limited English
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={styles.miniMetrics}>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>Pop</span>
                          <div className={styles.miniVal}>{fmtNum(tract?.total_pop)}</div>
                        </div>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>Uninsured</span>
                          <div className={styles.miniVal}>{fmtPct(tract?.pct_uninsured)}</div>
                        </div>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>No Vehicle</span>
                          <div className={styles.miniVal}>{fmtPct(noVeh)}</div>
                        </div>
                        <div className={styles.miniCell}>
                          <span className={styles.kicker}>
                            {ws.county === "bronx" ? "ADA Gap" : "Safety-Net"}
                          </span>
                          <div className={styles.miniVal}>
                            {ws.county === "bronx"
                              ? tract?.ada_subway_gap_m !== null && tract?.ada_subway_gap_m !== undefined
                                ? `+${Math.round(tract.ada_subway_gap_m)} m`
                                : "—"
                              : tract?.km_to_safety_net !== null && tract?.km_to_safety_net !== undefined
                                ? `${tract.km_to_safety_net.toFixed(1)} km`
                                : "—"}
                          </div>
                        </div>
                      </div>

                      <p className={styles.prose}>{stop.reason}</p>

                      {/* Street-Level Van Parking & Driver Dispatch Block */}
                      <div className={styles.parkingDispatchBox}>
                        <div className={styles.panelHeaderRow}>
                          <span className={styles.kicker}>Exact Street Parking &amp; Driver Dispatch</span>
                          {stop.parking && (
                            <span className={styles.scaleBadge}>
                              {stop.parking.adaAccessible ? "ADA Curb Boarding" : "Verify Curb Ramp"}
                            </span>
                          )}
                        </div>
                        {stop.parking ? (
                          <>
                            <strong className={styles.parkingTitle}>📍 {stop.parking.label}</strong>
                            <p className={styles.prose}>{stop.parking.cornerOrBay}</p>
                            <p className={styles.kpiHint}>
                              <strong>Van spec:</strong> {stop.parking.vanClearanceNote}
                            </p>
                            <p className={styles.kpiHint}>
                              <strong>Permit:</strong> {stop.parking.permitNote} · <strong>GPS:</strong>{" "}
                              {stop.parking.latitude.toFixed(5)}, {stop.parking.longitude.toFixed(5)}
                            </p>
                            <div className={styles.badgeRow} style={{ marginTop: 4 }}>
                              <button
                                type="button"
                                className={styles.primaryBtn}
                                style={{ padding: "6px 12px", minHeight: 34 }}
                                onClick={() => onDrillStreetOnMap(stop.saturday, stop.tract_geoid)}
                              >
                                Adjust Street Curb on Map →
                              </button>
                              <a
                                className={styles.secondaryBtn}
                                style={{ padding: "6px 12px", minHeight: 34, textDecoration: "none" }}
                                href={`https://www.google.com/maps/search/?api=1&query=${stop.parking.latitude},${stop.parking.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Google Maps ↗
                              </a>
                            </div>
                          </>
                        ) : (
                          <div className={styles.panelHeaderRow}>
                            <span className={styles.kpiHint}>
                              Scanning nearby sheltered curbs &amp; transit plazas…
                            </span>
                            <button
                              type="button"
                              className={styles.primaryBtn}
                              style={{ padding: "6px 12px", minHeight: 34 }}
                              onClick={() => onDrillStreetOnMap(stop.saturday, stop.tract_geoid)}
                            >
                              Pick Exact Street Curb →
                            </button>
                          </div>
                        )}
                      </div>

                      {tract?.nearest_subway_name && (
                        <div className={styles.transitStrip}>
                          <strong>Transit context:</strong> Nearest subway is{" "}
                          <strong>{tract.nearest_subway_name}</strong> (
                          {tract.nearest_subway_ada === 1 ? "ADA elevator" : "stairs only"}); nearest ADA
                          station is <strong>{tract.nearest_ada_subway_name ?? "—"}</strong>. Bus shelters
                          within 400 m: <strong>{tract.bus_shelters_400m ?? 0}</strong> of{" "}
                          <strong>{tract.bus_stops_400m ?? 0}</strong> stops.
                        </div>
                      )}
                    </div>

                    <div className={styles.stopFooter}>
                      <span className={styles.kicker}>
                        Nearest federal safety-net:{" "}
                        {tract?.km_to_safety_net !== null && tract?.km_to_safety_net !== undefined
                          ? `${tract.km_to_safety_net.toFixed(2)} km (upper bound)`
                          : "—"}
                      </span>
                      <div className={styles.badgeRow}>
                        {stop.saturday > 1 && (
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={() => ws.swapStopDays(stop.saturday, stop.saturday - 1)}
                            title={`Swap with Day ${stop.saturday - 1}`}
                          >
                            ← Day {stop.saturday - 1}
                          </button>
                        )}
                        {stop.saturday < 4 && (
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={() => ws.swapStopDays(stop.saturday, stop.saturday + 1)}
                            title={`Swap with Day ${stop.saturday + 1}`}
                          >
                            Day {stop.saturday + 1} →
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() => onInspectOnMap(stop.tract_geoid)}
                        >
                          Change / View on Map →
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Ranked Alternates (#5–#8) from `ranked_locations` */}
            {ws.rankedLocations.length > 0 && (() => {
              const activeStopIds = new Set(stops.map((s) => s.tract_geoid));
              const alternates = ws.rankedLocations.filter((loc) => !activeStopIds.has(loc.tract_geoid));
              if (alternates.length === 0) return null;
              return (
                <section className={styles.panel} aria-label="Ranked alternate locations">
                  <div className={styles.panelHeaderRow}>
                    <div>
                      <span className={styles.kicker}>
                        Operator Ranked List · {ws.rankedLocations.length} Spaced Locations
                      </span>
                      <h2 className={styles.panelTitle}>Alternates Ready to Swap In</h2>
                      <p className={styles.kpiHint}>
                        The scheduler ranks and the operator decides. Tap any day button to swap an alternate
                        neighborhood into that Saturday, then re-audit.
                      </p>
                    </div>
                  </div>
                  <div className={styles.caveatGrid}>
                    {alternates.map((alt) => {
                      const tract = ws.tractIndex.get(alt.tract_geoid);
                      const hood = alt.name || tract?.neighborhood || tract?.tract_name || `Tract ${alt.tract_geoid}`;
                      return (
                        <article key={alt.tract_geoid} className={styles.caveatCard}>
                          <div className={styles.badgeRow} style={{ justifyContent: "space-between" }}>
                            <span className={styles.satNumber}>Rank #{alt.position}</span>
                            {alt.rank_in_county !== null && (
                              <span className={styles.scaleBadge}>County #{alt.rank_in_county}</span>
                            )}
                          </div>
                          <strong>{hood}</strong>
                          <span className={styles.kicker}>
                            Tract {alt.tract_geoid}
                            {alt.score !== null ? ` · Score ${alt.score.toFixed(1)}` : ""}
                          </span>
                          <p className={styles.prose}>{alt.reason}</p>
                          <div className={styles.swapRow} role="group" aria-label={`Swap ${hood} into a day`}>
                            {[1, 2, 3, 4].map((day) => (
                              <button
                                key={day}
                                type="button"
                                className={styles.swapBtn}
                                onClick={() => ws.swapAlternateIntoDay(day, alt)}
                              >
                                → Day {day}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            style={{ marginTop: 4 }}
                            onClick={() => onInspectOnMap(alt.tract_geoid)}
                          >
                            View on Map →
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })()}

            <div className={styles.footerActions}>
              <button type="button" className={styles.secondaryBtn} onClick={onOpenAudit}>
                Review Equity Audit →
              </button>
              <button type="button" className={styles.primaryBtn} onClick={onOpenFlyers}>
                Open Bilingual Resident Flyers →
              </button>
            </div>
          </>
        ) : (
          <section className={styles.emptyHero}>
            <Bear animation={ws.pending ? "map" : "clipboard"} size={136} />
            <h2 className={styles.stopTitle}>
              {ws.pending
                ? `Building the 4-Saturday schedule for ${ws.countyLabel}…`
                : `No Saturday schedule yet for ${ws.countyLabel}`}
            </h2>
            <p className={styles.subtitle}>
              Run the 3-agent pipeline (Placing Planner → Isolated Equity Auditor → Bilingual Explainer) to
              generate four ranked Saturday stops with tract-level evidence.
            </p>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Agents Working…" : `Generate 4-Saturday Plan for ${ws.countyLabel}`}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
