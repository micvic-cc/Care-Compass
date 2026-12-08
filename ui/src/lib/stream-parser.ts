import type {
  AgentAudit,
  AgentPlan,
  AuditFinding,
  BilingualFlyer,
  PlanStop,
  ResolutionScale,
  StreamToolCall,
  StreamTurn,
} from "./map-types";

export type RawAdkPart = {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response?: unknown };
};

export type RawAdkEvent = {
  id?: string;
  author?: string;
  content?: { parts?: RawAdkPart[] };
  actions?: {
    stateDelta?: Record<string, unknown>;
  };
};

const VALID_SCALES = new Set<ResolutionScale>(["tract", "grid_12km", "facility", "health_service_area"]);
const VALID_SEVERITIES = new Set<AuditFinding["severity"]>(["pass", "warn", "fail"]);

function tryParseJson(raw: unknown): unknown {
  if (raw && typeof raw === "object") {
    return raw;
  }
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseAgentPlan(raw: unknown): AgentPlan | null {
  const obj = tryParseJson(raw);
  if (!obj || typeof obj !== "object") {
    return null;
  }
  const record = obj as Record<string, unknown>;
  if (record.status !== "planned" && record.status !== "no_data") {
    return null;
  }
  if (typeof record.county_fips !== "string" || !Array.isArray(record.stops)) {
    return null;
  }
  const stops: PlanStop[] = [];
  for (const item of record.stops) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const sat = Number(s.saturday);
    const geoid = typeof s.tract_geoid === "string" ? s.tract_geoid.trim() : "";
    const reason = typeof s.reason === "string" ? s.reason.trim() : "";
    const res = typeof s.resolution === "string" && VALID_SCALES.has(s.resolution as ResolutionScale)
      ? (s.resolution as ResolutionScale)
      : "tract";
    if (Number.isInteger(sat) && sat >= 1 && sat <= 4 && /^\d{11}$/.test(geoid) && reason) {
      stops.push({ saturday: sat, tract_geoid: geoid, reason, resolution: res });
    }
  }
  return {
    status: record.status,
    county_fips: record.county_fips,
    stops: stops.sort((a, b) => a.saturday - b.saturday),
    problem: typeof record.problem === "string" ? record.problem : null,
  };
}

export function parseAgentAudit(raw: unknown): AgentAudit | null {
  const obj = tryParseJson(raw);
  if (!obj || typeof obj !== "object") {
    return null;
  }
  const record = obj as Record<string, unknown>;
  if (record.verdict !== "approve" && record.verdict !== "revise") {
    return null;
  }
  if (!Array.isArray(record.findings)) {
    return null;
  }
  const findings: AuditFinding[] = [];
  for (const item of record.findings) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const geoid = typeof f.tract_geoid === "string" ? f.tract_geoid.trim() : "";
    const sev = typeof f.severity === "string" && VALID_SEVERITIES.has(f.severity as AuditFinding["severity"])
      ? (f.severity as AuditFinding["severity"])
      : "warn";
    const detail = typeof f.detail === "string" ? f.detail.trim() : "";
    if (geoid && detail) {
      findings.push({ tract_geoid: geoid, severity: sev, detail });
    }
  }
  return { verdict: record.verdict, findings };
}

export function splitBilingualFlyer(rawText: string): BilingualFlyer {
  const cleaned = rawText.trim();
  const spanishHeader = cleaned.match(/\n(?:#{1,4}\s*|\*\*)?(?:espa[ñn]ol|spanish|en espa[ñn]ol)(?:\*\*)?[:\s-]*\n/i);
  if (spanishHeader && spanishHeader.index !== undefined) {
    const englishPart = cleaned
      .slice(0, spanishHeader.index)
      .replace(/^(?:#{1,4}\s*|\*\*)?english(?:\*\*)?[:\s-]*\n/i, "")
      .trim();
    const spanishPart = cleaned.slice(spanishHeader.index + spanishHeader[0].length).trim();
    if (englishPart && spanishPart) {
      return { english: englishPart, spanish: spanishPart, raw: cleaned };
    }
  }
  const hrParts = cleaned.split(/\n---+\n/);
  if (hrParts.length >= 2) {
    return {
      english: hrParts[0].trim(),
      spanish: hrParts.slice(1).join("\n\n").trim(),
      raw: cleaned,
    };
  }
  return {
    english: cleaned,
    spanish: cleaned,
    raw: cleaned,
  };
}

export function extractTurnFromAdkEvent(event: RawAdkEvent, fallbackId: string): StreamTurn | null {
  const parts = event.content?.parts ?? [];
  const text = parts
    .filter((part) => typeof part.text === "string" && part.text && !part.thought)
    .map((part) => part.text as string)
    .join("")
    .trim();
  const toolCalls: StreamToolCall[] = parts.flatMap((part) =>
    part.functionCall ? [{ name: part.functionCall.name, args: part.functionCall.args ?? {} }] : [],
  );
  if (!text && toolCalls.length === 0) {
    return null;
  }
  return {
    id: event.id ?? fallbackId,
    author: event.author ?? "agent",
    text,
    toolCalls,
  };
}

export function detectAgentRole(author: string | undefined): "planner" | "auditor" | "explainer" | null {
  if (!author) return null;
  const lower = author.toLowerCase();
  if (lower.includes("plan") || lower.includes("siting")) return "planner";
  if (lower.includes("audit") || lower.includes("equity")) return "auditor";
  if (lower.includes("explain") || lower.includes("outreach") || lower.includes("flyer")) return "explainer";
  return null;
}
