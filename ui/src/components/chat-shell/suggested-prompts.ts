import type { CountyKey } from "@/lib/map-types";

export const suggestedPromptsTitle = "What should the van plan for?";

export type PlanFilter = { label: string; prompt: string };

const countyNames: Record<CountyKey, string> = {
  bronx: "The Bronx",
  fulton: "Fulton County",
};

/**
 * The demo's starting filters. Each one matches a ranking the planner
 * scores (cannot get there, most people, screenable conditions, team
 * priority), so the agents can answer it from the data.
 */
export function planFilters(county: CountyKey): PlanFilter[] {
  const name = countyNames[county];
  return [
    {
      label: "People who cannot get to care",
      prompt: `Plan 4 Saturday stops in ${name} for people who cannot get to a clinic.`,
    },
    {
      label: "Reach the most people",
      prompt: `Plan 4 Saturday stops in ${name} that reach the most people.`,
    },
    {
      label: "Conditions the van can screen",
      prompt: `Plan 4 Saturday stops in ${name} for conditions the van can screen, like high blood pressure and diabetes.`,
    },
    {
      label: "Our team's priority score",
      prompt: `Plan 4 Saturday stops in ${name} using the team priority score.`,
    },
  ];
}
