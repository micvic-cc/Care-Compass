import type { CountyKey } from "./map-types";

/**
 * Reads the county a message names. A message that names no county keeps
 * the county the user has open.
 */
export function detectCountyFromMessage(message: string, fallback: CountyKey = "bronx"): CountyKey {
  const lower = message.toLowerCase();
  if (lower.includes("fulton") || lower.includes("atlanta") || lower.includes("13121")) {
    return "fulton";
  }
  if (lower.includes("bronx") || lower.includes("36005")) {
    return "bronx";
  }
  return fallback;
}
