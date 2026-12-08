import type { ChoroplethMetric, CountyKey, VanKitId } from "./map-types";

export type VanToolkitSpec = {
  id: VanKitId;
  title: string;
  shortTag: string;
  equipment: string;
  conditionsTargeted: string;
  preferredMetric: ChoroplethMetric;
  flyerLineEn: string;
  flyerLineEs: string;
};

export const VAN_TOOLKITS: readonly VanToolkitSpec[] = [
  {
    id: "cardiometabolic",
    title: "Cardiometabolic & Blood Pressure Kit",
    shortTag: "BP & A1c",
    equipment: "Automated blood pressure cuffs, point-of-care HbA1c & glucose meters, hypertension med review",
    conditionsTargeted: "Hypertension (high blood pressure) & Type 2 diabetes",
    preferredMetric: "pct_high_bp",
    flyerLineEn: "Blood pressure & blood sugar (A1c / diabetes) checks with a nurse practitioner",
    flyerLineEs: "Chequeos de presión arterial y azúcar en la sangre (diabetes / A1c)",
  },
  {
    id: "respiratory",
    title: "Asthma & Pulmonary Screening Kit",
    shortTag: "Asthma / COPD",
    equipment: "Portable spirometry, pulse oximeters, nebulizer station, inhaler & spacer coaching",
    conditionsTargeted: "Adult asthma & chronic COPD flare prevention",
    preferredMetric: "pct_asthma",
    flyerLineEn: "Asthma & breathing checkups, pulse oximetry, and inhaler coaching",
    flyerLineEs: "Chequeos de asma y respiración, oximetría y uso correcto de inhaladores",
  },
  {
    id: "primary_care",
    title: "Preventive Exam & Uninsured Navigation",
    shortTag: "Primary Care",
    equipment: "Mobile exam table, preventive adult checkups, sliding-scale FQHC & Medicaid enrollment desk",
    conditionsTargeted: "Uninsured working-age adults & overdue routine checkups",
    preferredMetric: "pct_uninsured",
    flyerLineEn: "Preventive health checkups and warm referrals to local sliding-scale clinics (no insurance needed)",
    flyerLineEs: "Chequeos médicos preventivos y conexión con clínicas comunitarias económicas (sin necesidad de seguro)",
  },
  {
    id: "mobility_access",
    title: "Wheelchair Lift & Street-Level Exam Bay",
    shortTag: "ADA Lift",
    equipment: "Hydraulic ADA wheelchair lift, zero-stair sidewalk boarding bay, fall-risk & mobility consults",
    conditionsTargeted: "Residents with mobility difficulty & stairs-only transit barriers",
    preferredMetric: "pct_mobility_difficulty",
    flyerLineEn: "Step-free wheelchair lift & street-level boarding (no stairs required)",
    flyerLineEs: "Elevador para sillas de ruedas y acceso a nivel de acera sin escaleras",
  },
  {
    id: "community_chw",
    title: "Bilingual CHW & Printed Bus-Stop Kit",
    shortTag: "EN/ES CHW",
    equipment: "Bilingual English/Español Community Health Worker, printed bus-stop flyers & SMS reminders",
    conditionsTargeted: "Limited-English & no-home-internet households",
    preferredMetric: "pct_uninsured",
    flyerLineEn: "Bilingual English & Español health navigation on site — walk right up",
    flyerLineEs: "Atención y orientación en español e inglés sin cita previa",
  },
] as const;

export const DEFAULT_VAN_KITS: VanKitId[] = ["cardiometabolic", "primary_care", "mobility_access"];

export function getVanKitSpecs(ids: readonly VanKitId[]): VanToolkitSpec[] {
  const set = new Set(ids);
  const matched = VAN_TOOLKITS.filter((k) => set.has(k.id));
  return matched.length > 0 ? matched : [VAN_TOOLKITS[0]];
}

export function recommendedMetricForKits(ids: readonly VanKitId[], county: CountyKey): ChoroplethMetric {
  const specs = getVanKitSpecs(ids);
  for (const spec of specs) {
    if (spec.id === "cardiometabolic") return "pct_high_bp";
    if (spec.id === "respiratory") return "pct_asthma";
    if (spec.id === "mobility_access") {
      return county === "bronx" ? "ada_subway_gap_m" : "pct_mobility_difficulty";
    }
  }
  return "pct_uninsured";
}

export function buildMissionPrompt(
  county: CountyKey,
  kitIds: readonly VanKitId[],
  customTools: string,
): string {
  const countyName = county === "fulton" ? "Fulton County, GA (13121)" : "The Bronx, NY (36005)";
  const specs = getVanKitSpecs(kitIds);
  const equipmentList = specs.map((s) => s.title).join(", ");
  const conditionsList = specs.map((s) => s.conditionsTargeted).join("; ");
  const extra = customTools.trim();

  return [
    `Plan 4 Saturday mobile clinic stops in ${countyName}.`,
    `Equipped van clinical tools: ${equipmentList}${extra ? `; plus ${extra}` : ""}.`,
    `Prioritize neighborhoods with high need across ${conditionsList} and transit/safety-net access barriers, audit demographic equity, and in the bilingual outreach flyers explicitly list only these onboard clinical services (${specs.map((s) => s.shortTag).join(", ")}${extra ? `, ${extra}` : ""}).`,
  ].join(" ");
}
