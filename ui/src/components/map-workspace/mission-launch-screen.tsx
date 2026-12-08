"use client";

import { Bear } from "@/components/bear/bear";
import type { CountyKey, VanKitId } from "@/lib/map-types";
import { buildMissionPrompt, getVanKitSpecs, VAN_TOOLKITS } from "@/lib/van-toolkits";
import styles from "./mission-launch.module.css";

type MissionLaunchScreenProps = {
  county: CountyKey;
  selectedKits: VanKitId[];
  customTools: string;
  hasExistingPlan: boolean;
  onSelectCounty: (county: CountyKey) => void;
  onToggleKit: (kitId: VanKitId) => void;
  onChangeCustomTools: (value: string) => void;
  onLaunchMission: () => void;
  onSkipToMap: () => void;
};

export function MissionLaunchScreen({
  county,
  selectedKits,
  customTools,
  hasExistingPlan,
  onSelectCounty,
  onToggleKit,
  onChangeCustomTools,
  onLaunchMission,
  onSkipToMap,
}: MissionLaunchScreenProps) {
  const activeSpecs = getVanKitSpecs(selectedKits);
  const synthesizedPrompt = buildMissionPrompt(county, selectedKits, customTools);
  const countyLabel = county === "fulton" ? "Fulton County, GA" : "The Bronx, NY";

  return (
    <div className={styles.stage}>
      <div className={styles.container}>
        {/* Orchestrator Welcome Banner */}
        <header className={styles.hero}>
          <div className={styles.heroLeft}>
            <div className={styles.bearWrap}>
              <Bear animation="idle" size={88} />
              <span className={styles.bearTag}>Cubby · Orchestrator</span>
            </div>
            <div className={styles.heroText}>
              <span className={styles.kicker}>Care Compass · Step-by-Step Deployment Briefing</span>
              <h1 className={styles.heroTitle}>
                Set your van’s clinical toolkit &amp; launch the 3-agent placing broker
              </h1>
              <p className={styles.heroSub}>
                Tell the Orchestrator where your mobile van is deploying and which medical tools you have on board.
                Cubby will coordinate three isolated agents to build your 4-Saturday schedule, audit demographic
                equity, and pinpoint exact street-level parking curbs on the Map Cockpit.
              </p>
            </div>
          </div>
          <button type="button" className={styles.skipBtn} onClick={onSkipToMap}>
            {hasExistingPlan ? "Return to Map Cockpit →" : "Explore Map Manually →"}
          </button>
        </header>

        {/* Step 1: Select County */}
        <section className={styles.stepSection} aria-labelledby="step-1-heading">
          <div className={styles.stepHeader}>
            <div className={styles.stepBadgeRow}>
              <span className={styles.stepNumber}>Step 1</span>
              <h2 id="step-1-heading" className={styles.stepTitle}>
                Where is your mobile clinic deploying?
              </h2>
            </div>
            <span className={styles.stepHint}>One county, one mobile van, four upcoming Saturdays</span>
          </div>

          <div className={styles.countyGrid} role="radiogroup" aria-label="Deployment county">
            <button
              type="button"
              role="radio"
              aria-checked={county === "bronx"}
              className={`${styles.countyCard} ${county === "bronx" ? styles.countyCardActive : ""}`}
              onClick={() => onSelectCounty("bronx")}
            >
              <div className={styles.cardTopRow}>
                <span className={styles.cardTitle}>The Bronx, NY (36005)</span>
                <span className={`${styles.checkPill} ${county === "bronx" ? styles.checkPillActive : ""}`}>
                  {county === "bronx" ? "✓ Selected" : "Select"}
                </span>
              </div>
              <span className={styles.cardMeta}>
                347 census tracts · High no-vehicle share, 47 stairs-only subway stations (+ADA transit gaps), and 665
                sheltered bus-stop &amp; transit-plaza curb candidates.
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={county === "fulton"}
              className={`${styles.countyCard} ${county === "fulton" ? styles.countyCardActive : ""}`}
              onClick={() => onSelectCounty("fulton")}
            >
              <div className={styles.cardTopRow}>
                <span className={styles.cardTitle}>Fulton County, GA (13121)</span>
                <span className={`${styles.checkPill} ${county === "fulton" ? styles.checkPillActive : ""}`}>
                  {county === "fulton" ? "✓ Selected" : "Select"}
                </span>
              </div>
              <span className={styles.cardMeta}>
                326 census tracts · Wide South Fulton safety-net clinic distance gaps (up to 15+ km), zero active
                federal HPSA designations, and MARTA rail/bus corridor hubs.
              </span>
            </button>
          </div>
        </section>

        {/* Step 2: Equip Van Clinical Tools */}
        <section className={styles.stepSection} aria-labelledby="step-2-heading">
          <div className={styles.stepHeader}>
            <div className={styles.stepBadgeRow}>
              <span className={styles.stepNumber}>Step 2</span>
              <h2 id="step-2-heading" className={styles.stepTitle}>
                What clinical tools &amp; screening equipment are on your van?
              </h2>
            </div>
            <span className={styles.stepHint}>
              Select one or more toolkits — shapes neighborhood scoring, map layers, and resident flyers
            </span>
          </div>

          <div className={styles.kitGrid} role="group" aria-label="Available mobile clinic toolkits">
            {VAN_TOOLKITS.map((kit) => {
              const active = selectedKits.includes(kit.id);
              return (
                <button
                  key={kit.id}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.kitCard} ${active ? styles.kitCardActive : ""}`}
                  onClick={() => onToggleKit(kit.id)}
                >
                  <div className={styles.cardTopRow}>
                    <span className={styles.cardTitle}>{kit.title}</span>
                    <span className={`${styles.checkPill} ${active ? styles.checkPillActive : ""}`}>
                      {active ? "✓ Equipped" : "+ Equip"}
                    </span>
                  </div>
                  <span className={styles.kitFocusLine}>Treats / screens: {kit.conditionsTargeted}</span>
                  <span className={styles.cardMeta}>Tools: {kit.equipment}</span>
                </button>
              );
            })}
          </div>

          <label className={styles.customInputRow}>
            <span className={styles.kicker}>
              Additional specialty equipment, vaccines, or clinical notes (optional)
            </span>
            <input
              type="text"
              className={styles.customInput}
              value={customTools}
              onChange={(e) => onChangeCustomTools(e.target.value)}
              placeholder="e.g., Seasonal flu & COVID vaccines, pediatric spacers, maternal blood pressure checks…"
            />
          </label>
        </section>

        {/* Step 3: Orchestrator Pipeline Stage & Trigger */}
        <section className={styles.stepSection} aria-labelledby="step-3-heading">
          <div className={styles.stepHeader}>
            <div className={styles.stepBadgeRow}>
              <span className={styles.stepNumber}>Step 3</span>
              <h2 id="step-3-heading" className={styles.stepTitle}>
                Review the 3-Agent Orchestrator Handoff &amp; Launch
              </h2>
            </div>
            <span className={styles.stepHint}>
              {activeSpecs.length} clinical kit{activeSpecs.length === 1 ? "" : "s"} equipped for {countyLabel}
            </span>
          </div>

          <div className={styles.orchestratorBox}>
            <div className={styles.pipelineGrid}>
              <div className={styles.agentStageCard}>
                <span className={styles.kicker}>Agent 1 · Placing Planner (No Race Input)</span>
                <strong>Match tools to tract burden &amp; transit</strong>
                <span className={styles.cardMeta}>
                  Scores {county === "fulton" ? "326" : "347"} tracts on{" "}
                  <strong>{activeSpecs.map((s) => s.shortTag).join(", ")}</strong> need and ranks 8 spaced locations
                  (4 Saturdays + 4 alternates).
                </span>
              </div>

              <div className={`${styles.agentStageCard} ${styles.agentStageAuditor}`}>
                <span className={styles.kicker}>Agent 2 · Isolated Equity Auditor</span>
                <strong>Independent demographic parity check</strong>
                <span className={styles.cardMeta}>
                  Receives only the 4 selected tract IDs and checks <code>a4i_audit.tract_demographics</code> (≥0.80×
                  representation floor) — rejecting biased drafts.
                </span>
              </div>

              <div className={`${styles.agentStageCard} ${styles.agentStageExplainer}`}>
                <span className={styles.kicker}>Agent 3 · Outreach &amp; Street Curb Pinpoint</span>
                <strong>EN/ES flyers + exact van parking corners</strong>
                <span className={styles.cardMeta}>
                  Writes plain-language English &amp; Español bus-stop flyers listing your onboard kits and snaps
                  exact street-level parking curbs on the Map Cockpit.
                </span>
              </div>
            </div>

            <div className={styles.promptPreview}>
              <strong>Orchestrator brief to agents:</strong> “{synthesizedPrompt}”
            </div>

            <div className={styles.launchRow}>
              <span className={styles.cardMeta}>
                Opens the <strong>Map Cockpit</strong> live so you can watch pins 1–4, equity verdicts, and exact
                street parking curbs populate in real time.
              </span>
              <button type="button" className={styles.launchPrimaryBtn} onClick={onLaunchMission}>
                Trigger 3 Agents &amp; Open Map Cockpit →
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
