import type { ChoroplethMetric, TractProperties } from "@/lib/map-types";

export type MetricSpec = {
  key: ChoroplethMetric;
  label: string;
  shortLabel: string;
  unit: string;
  scaleTag: string;
  scaleWarning?: string;
  bronxOnly?: boolean;
  breaks: [number, number, number, number, number];
  colors: [string, string, string, string, string, string];
  format: (v: number) => string;
};

const WARM_RAMP: [string, string, string, string, string, string] = [
  "#f4f1ea",
  "#fde68a",
  "#fbbf24",
  "#f97316",
  "#dc2626",
  "#7f1d1d",
];

const TEAL_RAMP: [string, string, string, string, string, string] = [
  "#f1f5f9",
  "#bae6fd",
  "#38bdf8",
  "#0284c7",
  "#1e40af",
  "#172554",
];

const PURPLE_RAMP: [string, string, string, string, string, string] = [
  "#f5f3ff",
  "#ddd6fe",
  "#a78bfa",
  "#7c3aed",
  "#5b21b6",
  "#2e1065",
];

export const METRIC_SPECS: Record<ChoroplethMetric, MetricSpec> = {
  pct_uninsured: {
    key: "pct_uninsured",
    label: "Uninsured (18–64)",
    shortLabel: "Uninsured %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [6, 12, 18, 24, 30],
    colors: WARM_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  pct_high_bp: {
    key: "pct_high_bp",
    label: "High Blood Pressure",
    shortLabel: "High BP %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [24, 30, 35, 40, 45],
    colors: WARM_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  pct_diabetes: {
    key: "pct_diabetes",
    label: "Diabetes Prevalence",
    shortLabel: "Diabetes %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [9, 12, 15, 18, 22],
    colors: WARM_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  pct_asthma: {
    key: "pct_asthma",
    label: "Adult Asthma",
    shortLabel: "Asthma %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [9, 10.5, 12, 13.5, 15],
    colors: PURPLE_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  pct_lack_transport: {
    key: "pct_lack_transport",
    label: "Lack Reliable Transport",
    shortLabel: "Lack Transport %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [8, 14, 20, 26, 32],
    colors: WARM_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  pct_mobility_difficulty: {
    key: "pct_mobility_difficulty",
    label: "Mobility Difficulty",
    shortLabel: "Mobility Diff %",
    unit: "%",
    scaleTag: "Census tract · modeled (CDC PLACES)",
    breaks: [10, 16, 22, 27, 32],
    colors: PURPLE_RAMP,
    format: (v) => `${v.toFixed(1)}%`,
  },
  ada_subway_gap_m: {
    key: "ada_subway_gap_m",
    label: "ADA Subway Gap",
    shortLabel: "ADA Subway Gap",
    unit: "m",
    scaleTag: "Tract centroid → MTA station (straight-line)",
    bronxOnly: true,
    breaks: [1, 250, 500, 850, 1200],
    colors: PURPLE_RAMP,
    format: (v) => `+${Math.round(v)} m`,
  },
  km_to_safety_net: {
    key: "km_to_safety_net",
    label: "Safety-Net Clinic Distance",
    shortLabel: "Safety-Net km",
    unit: "km",
    scaleTag: "Tract centroid → federal clinic (upper bound)",
    breaks: [0.6, 1.5, 3.0, 6.0, 12.0],
    colors: TEAL_RAMP,
    format: (v) => `${v.toFixed(2)} km`,
  },
  mean_pm: {
    key: "mean_pm",
    label: "PM2.5 — 12 km Grid (Trap)",
    shortLabel: "PM2.5 (Trap)",
    unit: "µg/m³",
    scaleTag: "12 km EPA modeling grid wearing tract ID",
    scaleWarning: "Notice the flat single-color map: a 12 km grid cannot separate neighborhoods.",
    breaks: [6, 8, 10, 12, 15],
    colors: TEAL_RAMP,
    format: (v) => `${v.toFixed(2)} µg/m³`,
  },
};

export const METRIC_ORDER: ChoroplethMetric[] = [
  "pct_uninsured",
  "pct_high_bp",
  "pct_diabetes",
  "pct_asthma",
  "pct_lack_transport",
  "pct_mobility_difficulty",
  "ada_subway_gap_m",
  "km_to_safety_net",
  "mean_pm",
];

export function getTractMetricValue(props: TractProperties, metric: ChoroplethMetric): number | null {
  return props[metric];
}

export function colorForMetric(metric: ChoroplethMetric, value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "#e5e7eb";
  }
  const spec = METRIC_SPECS[metric];
  for (let i = 0; i < spec.breaks.length; i += 1) {
    if (value < spec.breaks[i]) {
      return spec.colors[i];
    }
  }
  return spec.colors[spec.colors.length - 1];
}
