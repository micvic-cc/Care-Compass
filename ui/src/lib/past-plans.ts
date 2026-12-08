import type { AgentPlan, CountyKey } from "./map-types";

export type PastPlan = {
  id: string;
  title: string;
  county: CountyKey;
  firstSaturday: string;
  status: "approved" | "draft";
  plan: AgentPlan;
};

/**
 * Sample plans from earlier weeks, so a demo can open a plan without a
 * live agent run. The stops are real census tracts and the reasons quote
 * their real figures. The plans themselves are sample data.
 */
export const pastPlans: readonly PastPlan[] = [
  {
    id: "bronx-asthma",
    title: "Asthma and COPD screening",
    county: "bronx",
    firstSaturday: "2026-10-03",
    status: "approved",
    plan: {
      status: "planned",
      county_fips: "36005",
      stops: [
        { saturday: 1, tract_geoid: "36005005300", resolution: "tract", reason: "Adults with asthma 15.1%; adults with COPD 12.2%; 4,371 residents." },
        { saturday: 2, tract_geoid: "36005039800", resolution: "tract", reason: "Adults with asthma 14.8%; adults with COPD 9.3%; 3,347 residents." },
        { saturday: 3, tract_geoid: "36005014500", resolution: "tract", reason: "Adults with asthma 14.5%; adults with COPD 12.0%; 7,055 residents." },
        { saturday: 4, tract_geoid: "36005038600", resolution: "tract", reason: "Adults with asthma 14.1%; adults with COPD 6.7%; 7,949 residents." },
      ],
    },
  },
  {
    id: "bronx-uninsured",
    title: "People without health insurance",
    county: "bronx",
    firstSaturday: "2026-11-07",
    status: "approved",
    plan: {
      status: "planned",
      county_fips: "36005",
      stops: [
        { saturday: 1, tract_geoid: "36005002701", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 27.8%; households with no vehicle 78.2%." },
        { saturday: 2, tract_geoid: "36005006700", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 27.5%; households with no vehicle 86.2%." },
        { saturday: 3, tract_geoid: "36005005002", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 26.6%; households with no vehicle 78.8%." },
        { saturday: 4, tract_geoid: "36005023703", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 24.9%; households with no vehicle 88.9%." },
      ],
    },
  },
  {
    id: "fulton-distance",
    title: "Far from a safety-net clinic",
    county: "fulton",
    firstSaturday: "2026-10-17",
    status: "approved",
    plan: {
      status: "planned",
      county_fips: "13121",
      stops: [
        { saturday: 1, tract_geoid: "13121011421", resolution: "tract", reason: "14.6 km to the nearest safety-net clinic; adults with no health insurance 22.7%." },
        { saturday: 2, tract_geoid: "13121011431", resolution: "tract", reason: "13.9 km to the nearest safety-net clinic; adults with no health insurance 34.6%." },
        { saturday: 3, tract_geoid: "13121011430", resolution: "tract", reason: "13.5 km to the nearest safety-net clinic; adults with no health insurance 24.9%." },
        { saturday: 4, tract_geoid: "13121010540", resolution: "tract", reason: "6.8 km to the nearest safety-net clinic; adults with no health insurance 16.0%." },
      ],
    },
  },
  {
    id: "fulton-diabetes",
    title: "Diabetes screening",
    county: "fulton",
    firstSaturday: "2026-11-21",
    status: "draft",
    plan: {
      status: "planned",
      county_fips: "13121",
      stops: [
        { saturday: 1, tract_geoid: "13121007807", resolution: "tract", reason: "Adults with diabetes 27.9%; adults with high blood pressure 56.1%." },
        { saturday: 2, tract_geoid: "13121008302", resolution: "tract", reason: "Adults with diabetes 26.5%; adults with high blood pressure 56.5%." },
        { saturday: 3, tract_geoid: "13121007603", resolution: "tract", reason: "Adults with diabetes 25.1%; adults with high blood pressure 54.6%." },
        { saturday: 4, tract_geoid: "13121008202", resolution: "tract", reason: "Adults with diabetes 23.7%; adults with high blood pressure 52.4%." },
      ],
    },
  },
];
