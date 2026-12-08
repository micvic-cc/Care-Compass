import type { CountyKey } from "@/lib/map-types";

export const suggestedPromptsTitle = "How can the cubs help?";

export const suggestedPromptsByCounty: Record<CountyKey, readonly string[]> = {
  bronx: [
    "Plan 4 Saturday stops in The Bronx",
    "Plan 4 Saturday stops in The Bronx prioritizing ADA subway gaps",
    "Plan 4 Saturday stops in The Bronx for households without a car",
  ],
  fulton: [
    "Plan 4 Saturday stops in Fulton County, GA",
    "Plan 4 Saturday stops in Fulton County prioritizing safety-net clinic gaps",
    "Plan 4 Saturday stops in Fulton County for households without a car",
  ],
};

export const suggestedPrompts = suggestedPromptsByCounty.bronx;
