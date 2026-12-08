"use client";

import type { AgentAudit, AgentPlan, TractProperties } from "@/lib/map-types";
import styles from "./map-workspace.module.css";

type TractInspectorProps = {
  tract: TractProperties;
  plan: AgentPlan | null;
  audit: AgentAudit | null;
  tractIndex: Map<string, TractProperties>;
  pending: boolean;
  onClose: () => void;
  onAssignToDay: (day: number, tract: TractProperties) => void;
  onDrillStreet?: (day: number, geoid: string) => void;
  onViewInPlan: () => void;
  onReplanAroundTract: (tract: TractProperties) => void;
};

function fmtPct(v: number | null): string {
  return v === null ? "N/A" : `${v.toFixed(1)}%`;
}

function fmtNum(v: number | null): string {
  return v === null ? "N/A" : v.toLocaleString("en-US");
}

function avgOf(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function TractInspector({
  tract,
  plan,
  audit,
  tractIndex,
  pending,
  onClose,
  onAssignToDay,
  onDrillStreet,
  onViewInPlan,
  onReplanAroundTract,
}: TractInspectorProps) {
  const stop = plan?.stops.find((s) => s.tract_geoid === tract.geo_id) ?? null;
  const finding = audit?.findings.find((f) => f.tract_geoid === tract.geo_id) ?? null;
  const title = tract.neighborhood || tract.tract_name || `Census Tract ${tract.geo_id}`;
  const noVeh = tract.pct_no_vehicle_acs2024 ?? tract.pct_no_vehicle;

  const plannedTracts = (plan?.stops ?? [])
    .map((s) => tractIndex.get(s.tract_geoid))
    .filter((t): t is TractProperties => Boolean(t));
  const plannedAvgUnins = avgOf(plannedTracts.map((t) => t.pct_uninsured));
  const plannedAvgMob = avgOf(plannedTracts.map((t) => t.pct_mobility_difficulty));
  const plannedAvgKm = avgOf(plannedTracts.map((t) => t.km_to_safety_net));

  return (
    <section className={styles.inspector} aria-label="Selected census tract details">
      <div className={styles.inspectorTop}>
        <div>
          <span className={styles.microLabel}>
            Tract {tract.geo_id} · Pop {fmtNum(tract.total_pop)}
          </span>
          <h3 className={styles.inspectorTitle}>{title}</h3>
        </div>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close tract inspector">
          ×
        </button>
      </div>

      {stop && (
        <div className={styles.stopBadgeRow}>
          <span className={styles.satBadge}>Day {stop.saturday} Location · Saturday {stop.saturday}</span>
          <span className={styles.resBadge}>{stop.resolution}</span>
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
      )}

      {/* Explicit Day-by-Day Location Assignment */}
      <div className={styles.dayPickerBox}>
        <span className={styles.microLabel}>
          {stop
            ? `Selected for Day ${stop.saturday} — tap another day to move`
            : "Assign this neighborhood as the location for a day:"}
        </span>
        <div className={styles.dayPickerGrid} role="group" aria-label="Assign tract to a Saturday clinic day">
          {[1, 2, 3, 4].map((day) => {
            const isAssigned = stop?.saturday === day;
            return (
              <button
                key={day}
                type="button"
                className={`${styles.dayPickBtn} ${isAssigned ? styles.dayPickBtnActive : ""}`}
                aria-pressed={isAssigned}
                onClick={() => onAssignToDay(day, tract)}
              >
                {isAssigned ? `✓ Day ${day}` : `Day ${day}`}
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.metricGrid}>
        <div className={styles.metricCell}>
          <span className={styles.microLabel}>Uninsured (18–64)</span>
          <div className={styles.metricValue}>{fmtPct(tract.pct_uninsured)}</div>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.microLabel}>Lack Transport</span>
          <div className={styles.metricValue}>{fmtPct(tract.pct_lack_transport)}</div>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.microLabel}>Mobility Diff</span>
          <div className={styles.metricValue}>{fmtPct(tract.pct_mobility_difficulty)}</div>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.microLabel}>No Vehicle HH</span>
          <div className={styles.metricValue}>{fmtPct(noVeh)}</div>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.microLabel}>Safety-Net Clinic</span>
          <div className={styles.metricValue}>
            {tract.km_to_safety_net !== null ? `${tract.km_to_safety_net.toFixed(2)} km` : "N/A"}
          </div>
        </div>
        {tract.ada_subway_gap_m !== null ? (
          <div className={styles.metricCell}>
            <span className={styles.microLabel}>ADA Subway Gap</span>
            <div className={styles.metricValue}>+{Math.round(tract.ada_subway_gap_m)} m</div>
          </div>
        ) : (
          <div className={styles.metricCell}>
            <span className={styles.microLabel}>Extra km Uninsured</span>
            <div className={styles.metricValue}>
              {tract.extra_km_if_uninsured !== null ? `+${tract.extra_km_if_uninsured.toFixed(2)} km` : "N/A"}
            </div>
          </div>
        )}
      </div>

      {tract.schedule_rank && (
        <div className={styles.auditNote} style={{ borderLeft: "3px solid #10b981", background: "rgba(16, 185, 129, 0.08)", marginTop: 8 }}>
          <strong>BigQuery Scheduling Priority #{tract.schedule_rank}</strong>
          {tract.target_saturday_date && ` · Date: ${tract.target_saturday_date}`}
          {tract.priority_score !== null && tract.priority_score !== undefined && ` · Score: ${tract.priority_score}`}
          {tract.resident_explanation && (
            <p style={{ marginTop: 4, marginBottom: 0, fontSize: "0.82rem", lineHeight: 1.4, color: "inherit" }}>
              {tract.resident_explanation}
            </p>
          )}
        </div>
      )}

      {tract.pollution_rank && (
        <div className={styles.auditNote} style={{ borderLeft: "3px solid #f59e0b", background: "rgba(245, 158, 11, 0.08)", marginTop: 8 }}>
          <strong>⚠️ High Pollution & Respiratory Risk (Rank #{tract.pollution_rank})</strong>
          {tract.mean_pm !== null && tract.mean_pm !== undefined && ` · Annual PM2.5: ${tract.mean_pm.toFixed(2)} µg/m³`}
          {tract.composite_bad_score !== null && tract.composite_bad_score !== undefined && ` · Risk Score: ${tract.composite_bad_score}`}
          <p style={{ marginTop: 4, marginBottom: 0, fontSize: "0.82rem", lineHeight: 1.4, color: "inherit" }}>
            Identified by Placing & Location Agents from BigQuery (<code>agent_loc_worst_risk_areas</code>) as an area where particulate pollution intersects with respiratory vulnerability.
          </p>
        </div>
      )}

      {!stop && plannedTracts.length > 0 && !tract.schedule_rank && (
        <div className={styles.auditNote}>
          <strong>Why not in the current 4 stops?</strong> Compared to the 4 planned stops’ average (
          {fmtPct(plannedAvgUnins)} uninsured, {fmtPct(plannedAvgMob)} mobility diff,{" "}
          {plannedAvgKm !== null ? `${plannedAvgKm.toFixed(2)} km` : "—"} to safety-net), this tract ranks lower
          on combined need or sits closer to existing care.
        </div>
      )}

      {tract.nearest_subway_name && (
        <p className={styles.legendNote}>
          Nearest subway: <strong>{tract.nearest_subway_name}</strong> (
          {tract.nearest_subway_ada === 1 ? "ADA elevator" : "stairs only"}). Nearest ADA station:{" "}
          <strong>{tract.nearest_ada_subway_name ?? "N/A"}</strong>. Sheltered bus stops within 400 m:{" "}
          <strong>
            {tract.bus_shelters_400m ?? 0} / {tract.bus_stops_400m ?? 0}
          </strong>
          .
        </p>
      )}

      {stop ? (
        <div className={styles.actionRow} style={{ flexWrap: "wrap" }}>
          {onDrillStreet && (
            <button
              type="button"
              className={styles.askTractBtn}
              onClick={() => onDrillStreet(stop.saturday, tract.geo_id)}
            >
              Zoom to Street Level &amp; Pick Exact Van Curb →
            </button>
          )}
          <button type="button" className={styles.smallBtn} style={{ width: "100%" }} onClick={onViewInPlan}>
            View Day {stop.saturday} schedule &amp; audit details
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={styles.askTractBtn}
          disabled={pending}
          onClick={() => onReplanAroundTract(tract)}
        >
          Re-run 4-Saturday plan prioritizing this area
        </button>
      )}
    </section>
  );
}
