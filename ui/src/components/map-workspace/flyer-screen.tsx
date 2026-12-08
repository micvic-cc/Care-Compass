"use client";

import { useState } from "react";
import { Bear } from "@/components/bear/bear";
import { getVanKitSpecs } from "@/lib/van-toolkits";
import type { ClinicWorkspaceState } from "./use-clinic-workspace";
import styles from "./screens.module.css";

type FlyerScreenProps = {
  ws: ClinicWorkspaceState;
  onOpenSchedule: () => void;
  onOpenMissionSetup: () => void;
};

export function FlyerScreen({ ws, onOpenSchedule, onOpenMissionSetup }: FlyerScreenProps) {
  const [copiedLang, setCopiedLang] = useState<"en" | "es" | null>(null);
  const [mobileLang, setMobileLang] = useState<"en" | "es" | "both">("en");
  const defaultPrompt = ws.missionPrompt;
  const equippedSpecs = getVanKitSpecs(ws.selectedKits);

  const stopsWithParking = (ws.plan?.stops ?? []).filter((s) => Boolean(s.parking));
  const primaryParkingAddress = stopsWithParking[0]?.parking
    ? `${stopsWithParking[0].parking.label} (${stopsWithParking[0].parking.streetAddress})`
    : null;

  function fillPlaceTokens(text: string): string {
    if (!primaryParkingAddress) return text;
    return text.replaceAll("[place]", primaryParkingAddress).replaceAll("[lugar]", primaryParkingAddress);
  }

  const englishFlyerText = ws.flyer ? fillPlaceTokens(ws.flyer.english) : "";
  const spanishFlyerText = ws.flyer ? fillPlaceTokens(ws.flyer.spanish) : "";

  async function copy(lang: "en" | "es") {
    if (!ws.flyer) return;
    try {
      await navigator.clipboard.writeText(lang === "es" ? spanishFlyerText : englishFlyerText);
      setCopiedLang(lang);
      setTimeout(() => setCopiedLang(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <div className={styles.kicker}>
              <span>Part 4 · Agent 3 (Explainer) · Plain-Language Community Outreach</span>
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
            <h1 className={styles.title}>Bilingual Neighborhood Flyers &amp; SMS</h1>
            <p className={styles.subtitle}>
              Written by a separate Outreach Agent with contradictory instructions from the Auditor: warm,
              direct, zero statistical jargon, in English and Español for somebody standing at a bus stop.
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
            <button type="button" className={styles.secondaryBtn} onClick={onOpenMissionSetup}>
              Van Kit ({ws.selectedKits.length}) · Setup
            </button>
            <button type="button" className={styles.secondaryBtn} onClick={onOpenSchedule}>
              ← Schedule
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={!ws.flyer}
              onClick={() => window.print()}
            >
              Print Flyers
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Writing Flyers…" : ws.flyer ? "Regenerate" : "Generate Flyers"}
            </button>
          </div>
        </header>

        <section className={styles.panel} aria-label="Onboard clinical services advertised in flyers">
          <div className={styles.panelHeaderRow}>
            <div>
              <span className={styles.kicker}>Onboard Clinical Services Included in Outreach</span>
              <div className={styles.badgeRow} style={{ marginTop: 6 }}>
                {equippedSpecs.map((kit) => (
                  <span key={kit.id} className={styles.satNumber}>
                    ✓ {kit.shortTag}: {kit.conditionsTargeted}
                  </span>
                ))}
                {ws.customTools.trim() && (
                  <span className={styles.scaleBadge}>+ {ws.customTools.trim()}</span>
                )}
              </div>
            </div>
            <button type="button" className={styles.secondaryBtn} onClick={onOpenMissionSetup}>
              Edit Van Tools →
            </button>
          </div>
        </section>

        {stopsWithParking.length > 0 && (
          <section className={styles.panel} aria-label="Confirmed street-level parking locations for flyers">
            <div>
              <span className={styles.kicker}>Confirmed Street-Level Van Curb Locations (9:00 AM – 2:00 PM)</span>
              <h2 className={styles.panelTitle}>Where Neighbors Find the Mobile Van</h2>
            </div>
            <div className={styles.caveatGrid}>
              {stopsWithParking.map((s) => {
                const t = ws.tractIndex.get(s.tract_geoid);
                const hood = t?.neighborhood || t?.tract_name || `Tract ${s.tract_geoid}`;
                return (
                  <div key={`${s.saturday}-${s.tract_geoid}`} className={styles.caveatCard}>
                    <span className={styles.satNumber}>Day {s.saturday} · Saturday {s.saturday}</span>
                    <strong>{hood}</strong>
                    <span className={styles.prose}>📍 {s.parking!.label}</span>
                    <span className={styles.kpiHint}>{s.parking!.cornerOrBay}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {ws.flyer ? (
          <>
            <div className={styles.mobileLangBar} role="group" aria-label="Flyer language filter">
              <button
                type="button"
                className={`${styles.segBtn} ${mobileLang === "en" ? styles.segBtnActive : ""}`}
                onClick={() => setMobileLang("en")}
              >
                English
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${mobileLang === "es" ? styles.segBtnActive : ""}`}
                onClick={() => setMobileLang("es")}
              >
                Español
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${mobileLang === "both" ? styles.segBtnActive : ""}`}
                onClick={() => setMobileLang("both")}
              >
                Both
              </button>
            </div>
            <section className={styles.flyerSplit} aria-label="English and Spanish bus-stop flyers">
              <article
                className={`${styles.flyerCard} ${
                  mobileLang === "es" ? styles.flyerCardHiddenMobile : ""
                }`}
              >
                <div className={styles.panelHeaderRow}>
                  <span className={styles.satNumber}>English</span>
                  <button type="button" className={styles.secondaryBtn} onClick={() => void copy("en")}>
                    {copiedLang === "en" ? "Copied!" : "Copy English"}
                  </button>
                </div>
                <div className={styles.flyerText}>{englishFlyerText}</div>
              </article>

              <article
                className={`${styles.flyerCard} ${
                  mobileLang === "en" ? styles.flyerCardHiddenMobile : ""
                }`}
              >
                <div className={styles.panelHeaderRow}>
                  <span className={styles.satNumber}>Español</span>
                  <button type="button" className={styles.secondaryBtn} onClick={() => void copy("es")}>
                    {copiedLang === "es" ? "¡Copiado!" : "Copy Español"}
                  </button>
                </div>
                <div className={styles.flyerText}>{spanishFlyerText}</div>
              </article>
            </section>
          </>
        ) : (
          <section className={styles.emptyHero}>
            <Bear animation={ws.pending ? "clipboard" : "idle"} size={136} />
            <h2 className={styles.stopTitle}>
              {ws.pending
                ? `Drafting English & Spanish flyers for ${ws.countyLabel}…`
                : `No flyers drafted yet for ${ws.countyLabel}`}
            </h2>
            <p className={styles.subtitle}>
              Generate a 4-Saturday plan to create bilingual bus-stop flyers, text messages, and plain-language
              “why this street and not next door” scripts for every stop.
            </p>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={ws.pending}
              onClick={() => void ws.sendPrompt(defaultPrompt)}
            >
              {ws.pending ? "Writing Flyers…" : `Generate Plan & Bilingual Flyers`}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
