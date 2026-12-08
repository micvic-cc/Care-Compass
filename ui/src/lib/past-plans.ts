import type { AgentPlan, CountyKey, PlanStop } from "./map-types";

export type PastPlan = {
  id: string;
  title: string;
  county: CountyKey;
  firstSaturday: string;
  status: "approved" | "draft";
  plan: Omit<AgentPlan, "stops"> & { stops: PastStop[] };
};

export type PastStop = PlanStop & { name: string };

/**
 * The past plan without the stops the user unchecked. The remaining stops
 * keep their order and take Saturdays 1, 2, 3 and so on.
 */
export function withoutStops(past: PastPlan, removed: readonly string[]): PastPlan {
  if (removed.length === 0) return past;
  const stops = past.plan.stops
    .filter((stop) => !removed.includes(stop.tract_geoid))
    .map((stop, index) => ({ ...stop, saturday: index + 1 }));
  return { ...past, status: "draft", plan: { ...past.plan, stops } };
}

/**
 * Sample plans for the demo: past plans from earlier weeks, and the plans
 * on the December 2026 calendar. A demo can open one without a live agent run. The stops are real census tracts and the reasons quote
 * their real figures. The plans themselves are sample data.
 */
export const samplePlans: readonly PastPlan[] = [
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
        { saturday: 1, tract_geoid: "36005005300", name: "University Heights (South)-Morris Heights", resolution: "tract", reason: "Adults with asthma 15.1%; adults with COPD 12.2%; 4,371 residents." },
        { saturday: 2, tract_geoid: "36005039800", name: "Williamsbridge-Olinville", resolution: "tract", reason: "Adults with asthma 14.8%; adults with COPD 9.3%; 3,347 residents." },
        { saturday: 3, tract_geoid: "36005014500", name: "Claremont Village-Claremont (East)", resolution: "tract", reason: "Adults with asthma 14.5%; adults with COPD 12.0%; 7,055 residents." },
        { saturday: 4, tract_geoid: "36005038600", name: "Eastchester-Edenwald-Baychester", resolution: "tract", reason: "Adults with asthma 14.1%; adults with COPD 6.7%; 7,949 residents." },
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
        { saturday: 1, tract_geoid: "36005002701", name: "Mott Haven-Port Morris", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 27.8%; households with no vehicle 78.2%." },
        { saturday: 2, tract_geoid: "36005006700", name: "Melrose", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 27.5%; households with no vehicle 86.2%." },
        { saturday: 3, tract_geoid: "36005005002", name: "Soundview-Bruckner-Bronx River", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 26.6%; households with no vehicle 78.8%." },
        { saturday: 4, tract_geoid: "36005023703", name: "Fordham Heights", resolution: "tract", reason: "Adults 18 to 64 with no health insurance 24.9%; households with no vehicle 88.9%." },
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
        { saturday: 1, tract_geoid: "13121011421", name: "Alpharetta", resolution: "tract", reason: "14.6 km to the nearest safety-net clinic; adults with no health insurance 22.7%." },
        { saturday: 2, tract_geoid: "13121011431", name: "Roswell (east)", resolution: "tract", reason: "13.9 km to the nearest safety-net clinic; adults with no health insurance 34.6%." },
        { saturday: 3, tract_geoid: "13121011430", name: "Roswell (southeast)", resolution: "tract", reason: "13.5 km to the nearest safety-net clinic; adults with no health insurance 24.9%." },
        { saturday: 4, tract_geoid: "13121010540", name: "Fairburn", resolution: "tract", reason: "6.8 km to the nearest safety-net clinic; adults with no health insurance 16.0%." },
      ],
    },
  },
  {
    id: "fulton-diabetes",
    title: "Diabetes screening",
    county: "fulton",
    firstSaturday: "2026-12-05",
    status: "draft",
    plan: {
      status: "planned",
      county_fips: "13121",
      stops: [
        { saturday: 1, tract_geoid: "13121007807", name: "Atlanta (west)", resolution: "tract", reason: "Adults with diabetes 27.9%; adults with high blood pressure 56.1%." },
        { saturday: 2, tract_geoid: "13121008302", name: "Atlanta (central)", resolution: "tract", reason: "Adults with diabetes 26.5%; adults with high blood pressure 56.5%." },
        { saturday: 3, tract_geoid: "13121007603", name: "Atlanta (south)", resolution: "tract", reason: "Adults with diabetes 25.1%; adults with high blood pressure 54.6%." },
        { saturday: 4, tract_geoid: "13121008202", name: "Unincorporated Fulton County", resolution: "tract", reason: "Adults with diabetes 23.7%; adults with high blood pressure 52.4%." },
      ],
    },
  },
  {
    id: "bronx-blood-pressure",
    title: "Blood pressure checks",
    county: "bronx",
    firstSaturday: "2026-12-05",
    status: "approved",
    plan: {
      status: "planned",
      county_fips: "36005",
      stops: [
        { saturday: 1, tract_geoid: "36005046203", name: "Co-op City", resolution: "tract", reason: "Adults with high blood pressure 46.4%; adults with diabetes 19.6%." },
        { saturday: 2, tract_geoid: "36005039800", name: "Williamsbridge-Olinville", resolution: "tract", reason: "Adults with high blood pressure 44.3%; adults with diabetes 18.6%." },
        { saturday: 3, tract_geoid: "36005046000", name: "Eastchester-Edenwald-Baychester", resolution: "tract", reason: "Adults with high blood pressure 43.9%; adults with diabetes 19.5%." },
        { saturday: 4, tract_geoid: "36005005300", name: "University Heights (South)-Morris Heights", resolution: "tract", reason: "Adults with high blood pressure 43.6%; adults with diabetes 21.9%." },
      ],
    },
  },
];

export const calendarMonth = { year: 2026, month: 11 };

export const planFirstSaturday = "2026-12-05";

function inCalendarMonth(isoDate: string): boolean {
  const date = new Date(`${isoDate}T12:00:00`);
  return date.getFullYear() === calendarMonth.year && date.getMonth() === calendarMonth.month;
}

export const pastPlans = samplePlans.filter((past) => !inCalendarMonth(past.firstSaturday));

export const decemberPlans = samplePlans.filter((past) => inCalendarMonth(past.firstSaturday));

/**
 * The date of a stop: one Saturday a week from the plan's first Saturday.
 */
export function stopDateFrom(firstSaturday: string, saturday: number): Date {
  const date = new Date(`${firstSaturday}T12:00:00`);
  date.setDate(date.getDate() + 7 * (saturday - 1));
  return date;
}
