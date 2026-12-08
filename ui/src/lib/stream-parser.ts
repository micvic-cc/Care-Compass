import type { ChatComponent } from "./chat-types";
import { matchComponent } from "./component-guards";
import type {
  AgentAudit,
  AgentPlan,
  AuditAttemptSummary,
  AuditCommunication,
  AuditFinding,
  AuditGroupRow,
  BilingualFlyer,
  FlyerStopBlock,
  PlanStop,
  RankedLocation,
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
    const res =
      typeof s.resolution === "string" && VALID_SCALES.has(s.resolution as ResolutionScale)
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

/**
 * Parses the live ADK Workflow state (`draft_plan` / `final_plan` + `candidates`)
 * produced by `clinic_plan/siting/nodes.py`.
 */
export function parseWorkflowPlan(state: Record<string, unknown>): AgentPlan | null {
  const rawPlan = (state.final_plan ?? state.draft_plan) as Record<string, unknown> | null | undefined;
  if (!rawPlan || typeof rawPlan !== "object") {
    return null;
  }
  const stopIds = Array.isArray(rawPlan.stops)
    ? rawPlan.stops.filter((x): x is string => typeof x === "string" && /^\d{11}$/.test(x))
    : [];
  if (stopIds.length === 0) {
    return null;
  }

  const rankingId = typeof rawPlan.ranking_id === "string" ? rawPlan.ranking_id : "";
  const rankingLabel = typeof rawPlan.ranking_label === "string" ? rawPlan.ranking_label : "Selected ranking";
  const choiceReason = typeof rawPlan.choice_reason === "string" ? rawPlan.choice_reason.trim() : "";
  const reasonsMap =
    rawPlan.reasons && typeof rawPlan.reasons === "object"
      ? ((rawPlan.reasons as Record<string, unknown>)[rankingId] as Record<string, unknown> | undefined)
      : undefined;

  // Optionally enrich reasons from candidates.candidates[*].stops[*].facts
  const factsByGeoid = new Map<string, string>();
  const candsRoot = state.candidates as { candidates?: Array<Record<string, unknown>> } | null | undefined;
  if (candsRoot && Array.isArray(candsRoot.candidates)) {
    const matchedCand =
      candsRoot.candidates.find((c) => c.id === rankingId) ?? candsRoot.candidates[0];
    if (matchedCand && Array.isArray(matchedCand.stops)) {
      for (const s of matchedCand.stops as Array<Record<string, unknown>>) {
        const gid = typeof s.geo_id === "string" ? s.geo_id : "";
        const facts = Array.isArray(s.facts) ? (s.facts as Array<Record<string, unknown>>) : [];
        const parts = facts
          .filter((f) => f.value !== null && f.value !== undefined)
          .slice(0, 4)
          .map((f) => {
            const unit = typeof f.unit === "string" && f.unit === "%" ? "%" : f.unit ? ` ${f.unit}` : "";
            return `${f.label}: ${f.value}${unit}`;
          });
        if (gid && parts.length > 0) {
          factsByGeoid.set(gid, parts.join(" · "));
        }
      }
    }
  }

  const stops: PlanStop[] = stopIds.slice(0, 4).map((geoid, idx) => {
    const specificReason =
      reasonsMap && typeof reasonsMap[geoid] === "string" ? String(reasonsMap[geoid]).trim() : "";
    const factLine = factsByGeoid.get(geoid) ?? "";
    const combined = [
      specificReason || `Selected under "${rankingLabel}".`,
      factLine,
      idx === 0 && choiceReason && !specificReason ? choiceReason : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      saturday: idx + 1,
      tract_geoid: geoid,
      reason: combined,
      resolution: "tract",
    };
  });

  const fips =
    typeof state.county_fips === "string" && state.county_fips
      ? state.county_fips
      : stopIds[0].slice(0, 5);

  return {
    status: "planned",
    county_fips: fips,
    stops,
    problem: null,
  };
}

/**
 * Parses `ranked_locations` written by `backend/agents/siting/report.py`
 * (`ui_ranked_locations`: 8 spaced locations — first 4 suggested Saturdays,
 * rest alternates the operator can swap in).
 */
export function parseRankedLocations(state: Record<string, unknown>): RankedLocation[] | null {
  const raw = state.ranked_locations;
  if (Array.isArray(raw) && raw.length > 0) {
    const out: RankedLocation[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item = raw[i];
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const geoid = typeof r.tract_geoid === "string" ? r.tract_geoid.trim() : "";
      if (!/^\d{11}$/.test(geoid)) continue;
      const figuresRaw = r.figures && typeof r.figures === "object" ? (r.figures as Record<string, unknown>) : {};
      const figures: Record<string, number | null> = {};
      for (const [k, v] of Object.entries(figuresRaw)) {
        figures[k] = typeof v === "number" && Number.isFinite(v) ? v : null;
      }
      out.push({
        position: typeof r.position === "number" && Number.isFinite(r.position) ? r.position : i + 1,
        tract_geoid: geoid,
        name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : null,
        ranking: typeof r.ranking === "string" ? r.ranking : "Ranked list",
        score: typeof r.score === "number" && Number.isFinite(r.score) ? r.score : null,
        rank_in_county:
          typeof r.rank_in_county === "number" && Number.isFinite(r.rank_in_county) ? r.rank_in_county : null,
        suggested_saturday:
          typeof r.suggested_saturday === "number" && Number.isInteger(r.suggested_saturday)
            ? r.suggested_saturday
            : null,
        reason: typeof r.reason === "string" ? r.reason.trim() : "",
        figures,
      });
    }
    if (out.length > 0) {
      return out.sort((a, b) => a.position - b.position);
    }
  }
  return null;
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
    const sev =
      typeof f.severity === "string" && VALID_SEVERITIES.has(f.severity as AuditFinding["severity"])
        ? (f.severity as AuditFinding["severity"])
        : "warn";
    const detail = typeof f.detail === "string" ? f.detail.trim() : "";
    if (geoid && detail) {
      findings.push({ tract_geoid: geoid, severity: sev, detail });
    }
  }
  return { verdict: record.verdict, findings };
}

/**
 * Parses the live ADK Workflow `audit_report` list + `audit_status`
 * produced by `clinic_plan/siting/nodes.py` (`route_on_audit`).
 */
export function parseWorkflowAudit(state: Record<string, unknown>): AgentAudit | null {
  const reportList = state.audit_report;
  if (!Array.isArray(reportList) || reportList.length === 0) {
    return null;
  }
  const latest = reportList[reportList.length - 1] as Record<string, unknown>;
  if (!latest || typeof latest !== "object") {
    return null;
  }

  const auditStatus = typeof state.audit_status === "string" ? state.audit_status : "";
  const rejectedEarlier = reportList.some(
    (entry) => entry && typeof entry === "object" && (entry as Record<string, unknown>).verdict === "reject",
  );
  const latestRejected = latest.verdict === "reject";
  const verdict: "approve" | "revise" =
    latestRejected || auditStatus === "REVISE" ? "revise" : "approve";

  const numbers = (latest.numbers ?? {}) as Record<string, unknown>;
  const guide = (numbers.guide ?? {}) as Record<string, unknown>;
  const groups = Array.isArray(numbers.groups) ? (numbers.groups as Array<Record<string, unknown>>) : [];
  const comm = (numbers.communication ?? {}) as Record<string, unknown>;
  const stopIds = Array.isArray(numbers.stops)
    ? numbers.stops.filter((x): x is string => typeof x === "string")
    : [];

  const groupMetrics = groups
    .filter((g) => g.judged && typeof g.representation === "number")
    .map((g) => `${g.group}: ${Number(g.representation).toFixed(2)}×`)
    .join(", ");

  const coveragePct =
    typeof numbers.overall_coverage === "number"
      ? `${(numbers.overall_coverage * 100).toFixed(1)}% of high-need residents`
      : "";
  const langNote =
    typeof comm.pct_limited_english_near_stops === "number"
      ? `Limited English near stops: ${comm.pct_limited_english_near_stops}% (no internet: ${comm.pct_no_internet_near_stops ?? "—"}%).`
      : "";
  const rejectedNote =
    rejectedEarlier && !latestRejected
      ? `Auditor rejected an earlier draft (${reportList.length} attempts total) before accepting "${String(latest.label ?? "")}". `
      : "";

  const findingSummary = [
    rejectedNote + (typeof latest.finding === "string" ? latest.finding.trim() : ""),
    coveragePct ? `Catchment reach: ${coveragePct}.` : "",
    groupMetrics ? `Representation ratios: ${groupMetrics}.` : "",
    langNote,
  ]
    .filter(Boolean)
    .join(" ");

  const breached = Boolean(guide.breached);
  const severity: "pass" | "warn" | "fail" = latestRejected
    ? "fail"
    : breached || rejectedEarlier
      ? "warn"
      : "pass";

  const findings: AuditFinding[] = stopIds.map((geoid) => ({
    tract_geoid: geoid,
    severity,
    detail: findingSummary || `Audit of "${String(latest.label ?? "plan")}": ${verdict.toUpperCase()}.`,
  }));

  const parsedGroups: AuditGroupRow[] = groups.map((g) => ({
    group: String(g.group ?? "Group"),
    share_of_county: typeof g.share_of_county === "number" ? g.share_of_county : null,
    share_of_catchment: typeof g.share_of_catchment === "number" ? g.share_of_catchment : null,
    share_of_high_need: typeof g.share_of_high_need === "number" ? g.share_of_high_need : null,
    share_of_reached: typeof g.share_of_reached === "number" ? g.share_of_reached : null,
    high_need_residents: typeof g.high_need_residents === "number" ? g.high_need_residents : null,
    high_need_residents_reached:
      typeof g.high_need_residents_reached === "number" ? g.high_need_residents_reached : null,
    coverage: typeof g.coverage === "number" ? g.coverage : null,
    representation: typeof g.representation === "number" ? g.representation : null,
    judged: Boolean(g.judged),
  }));

  const attempts: AuditAttemptSummary[] = reportList
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => {
      const n = (entry.numbers ?? {}) as Record<string, unknown>;
      const g = (n.guide ?? {}) as Record<string, unknown>;
      return {
        ranking_id: String(entry.ranking_id ?? ""),
        label: String(entry.label ?? "Candidate ranking"),
        verdict: entry.verdict === "reject" ? "reject" : "accept",
        finding: typeof entry.finding === "string" ? entry.finding.trim() : "",
        worst_group: typeof g.worst_group === "string" ? g.worst_group : null,
        worst_representation: typeof g.worst_representation === "number" ? g.worst_representation : null,
      };
    });

  const communication: AuditCommunication | null =
    Object.keys(comm).length > 0
      ? {
          pct_limited_english_near_stops:
            typeof comm.pct_limited_english_near_stops === "number"
              ? comm.pct_limited_english_near_stops
              : null,
          pct_limited_english_county:
            typeof comm.pct_limited_english_county === "number" ? comm.pct_limited_english_county : null,
          pct_no_internet_near_stops:
            typeof comm.pct_no_internet_near_stops === "number" ? comm.pct_no_internet_near_stops : null,
          pct_no_internet_county:
            typeof comm.pct_no_internet_county === "number" ? comm.pct_no_internet_county : null,
        }
      : null;

  const caveats = Array.isArray(latest.caveats)
    ? latest.caveats.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : [];

  return {
    verdict,
    findings,
    rankingLabel: typeof latest.label === "string" ? latest.label : null,
    summary: typeof latest.finding === "string" ? latest.finding.trim() : null,
    catchmentKm: typeof numbers.catchment_km === "number" ? numbers.catchment_km : null,
    catchmentResidents: typeof numbers.catchment_residents === "number" ? numbers.catchment_residents : null,
    highNeedResidents: typeof numbers.high_need_residents === "number" ? numbers.high_need_residents : null,
    highNeedReached:
      typeof numbers.high_need_residents_reached === "number" ? numbers.high_need_residents_reached : null,
    overallCoverage: typeof numbers.overall_coverage === "number" ? numbers.overall_coverage : null,
    guideRule: typeof guide.rule === "string" ? guide.rule : null,
    worstGroup: typeof guide.worst_group === "string" ? guide.worst_group : null,
    worstRepresentation:
      typeof guide.worst_representation === "number" ? guide.worst_representation : null,
    breached,
    groups: parsedGroups,
    communication,
    attempts,
    caveats,
  };
}

/**
 * Parses `outreach_materials` from `clinic_plan/siting/nodes.py` (`assemble_clinic_plan`),
 * formatting all 4 stops cleanly into English and Spanish sections.
 */
export function parseWorkflowFlyer(raw: unknown): BilingualFlyer | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const stops = (raw as { stops?: unknown }).stops;
  if (!Array.isArray(stops) || stops.length === 0) {
    return null;
  }

  const enBlocks: string[] = [];
  const esBlocks: string[] = [];
  const stopBlocks: FlyerStopBlock[] = [];

  for (let i = 0; i < stops.length; i += 1) {
    const s = stops[i] as Record<string, unknown>;
    if (!s || typeof s !== "object") continue;
    const sat = Number(s.saturday) || i + 1;
    const geoId = typeof s.geo_id === "string" && s.geo_id.trim() ? s.geo_id.trim() : null;
    const headerEn = `SATURDAY ${sat}`;
    const headerEs = `SÁBADO ${sat}`;

    const enParts = [
      headerEn,
      typeof s.english === "string" ? s.english.trim() : "",
      typeof s.sms_english === "string" && s.sms_english.trim() ? `SMS: ${s.sms_english.trim()}` : "",
      typeof s.why_here_english === "string" && s.why_here_english.trim()
        ? `Why here: ${s.why_here_english.trim()}`
        : "",
    ].filter(Boolean);

    const esParts = [
      headerEs,
      typeof s.spanish === "string" ? s.spanish.trim() : "",
      typeof s.sms_spanish === "string" && s.sms_spanish.trim() ? `SMS: ${s.sms_spanish.trim()}` : "",
      typeof s.why_here_spanish === "string" && s.why_here_spanish.trim()
        ? `Por qué aquí: ${s.why_here_spanish.trim()}`
        : "",
    ].filter(Boolean);

    const enJoined = enParts.length > 1 ? enParts.join("\n\n") : "";
    const esJoined = esParts.length > 1 ? esParts.join("\n\n") : "";
    if (enJoined) enBlocks.push(enJoined);
    if (esJoined) esBlocks.push(esJoined);
    if (enJoined || esJoined) {
      stopBlocks.push({
        saturday: sat,
        geo_id: geoId,
        english: enJoined || esJoined,
        spanish: esJoined || enJoined,
      });
    }
  }

  if (enBlocks.length === 0 && esBlocks.length === 0) {
    return null;
  }
  const english = enBlocks.join("\n\n────────────────────────\n\n");
  const spanish = (esBlocks.length > 0 ? esBlocks : enBlocks).join("\n\n────────────────────────\n\n");
  return {
    english,
    spanish,
    raw: `${english}\n\n---\n\n${spanish}`,
    stops: stopBlocks,
  };
}

function parkingAddressFor(stop: PlanStop | undefined): string | null {
  const p = stop?.parking;
  if (!p) return null;
  if (p.streetAddress && p.streetAddress !== p.label) {
    return `${p.label} (${p.streetAddress})`;
  }
  return p.label;
}

function replacePlaceTokens(text: string, address: string | null): string {
  if (!address) return text;
  return text.replace(/\[(place|lugar)\]/gi, address);
}

/**
 * Replaces `[place]` / `[lugar]` per Saturday stop using each Saturday's own
 * confirmed street-level parking curb (leaving `[place]` intact on any stop
 * without a selected curb).
 */
export function formatFlyerWithParking(
  flyer: BilingualFlyer,
  stops: readonly PlanStop[],
  lang: "en" | "es",
): string {
  const bySat = new Map<number, PlanStop>();
  const byGeo = new Map<string, PlanStop>();
  for (const s of stops) {
    bySat.set(s.saturday, s);
    byGeo.set(s.tract_geoid, s);
  }

  if (flyer.stops && flyer.stops.length > 0) {
    const rendered = flyer.stops
      .map((block) => {
        const matched = (block.geo_id ? byGeo.get(block.geo_id) : undefined) ?? bySat.get(block.saturday);
        const rawText = lang === "es" ? block.spanish : block.english;
        return replacePlaceTokens(rawText, parkingAddressFor(matched));
      })
      .filter(Boolean);
    if (rendered.length > 0) {
      return rendered.join("\n\n────────────────────────\n\n");
    }
  }

  const base = lang === "es" ? flyer.spanish : flyer.english;
  const segments = base.split(/(?=^(?:SATURDAY|Saturday|SÁBADO|Sábado|Sabado)\s+[1-4]\b)/m);
  if (segments.length <= 1) {
    const m = base.match(/^(?:SATURDAY|Saturday|SÁBADO|Sábado|Sabado)\s+([1-4])\b/m);
    const sat = m ? Number(m[1]) : 1;
    return replacePlaceTokens(base, parkingAddressFor(bySat.get(sat)));
  }
  return segments
    .map((seg) => {
      const m = seg.match(/^(?:SATURDAY|Saturday|SÁBADO|Sábado|Sabado)\s+([1-4])\b/);
      if (!m) return seg;
      const sat = Number(m[1]);
      return replacePlaceTokens(seg, parkingAddressFor(bySat.get(sat)));
    })
    .join("");
}

/**
 * Extracts all structured UI artifacts (`plan`, `rankedLocations`, `audit`, `flyer`)
 * from a full ADK `session.state` object.
 */
export function extractWorkspaceState(state: Record<string, unknown>): {
  plan: AgentPlan | null;
  rankedLocations: RankedLocation[];
  audit: AgentAudit | null;
  flyer: BilingualFlyer | null;
} {
  const simplePlan = state.plan ? parseAgentPlan(state.plan) : null;
  const wfPlan = parseWorkflowPlan(state);
  const plan = simplePlan ?? wfPlan;

  const rankedLocations = parseRankedLocations(state) ?? [];

  const wfAudit = parseWorkflowAudit(state);
  const simpleAudit = state.audit ? parseAgentAudit(state.audit) : null;
  const audit = wfAudit ?? simpleAudit;

  const wfFlyer = parseWorkflowFlyer(state.outreach_materials);
  const plainFlyer =
    !wfFlyer && typeof state.explanation === "string" && state.explanation.trim()
      ? splitBilingualFlyer(state.explanation)
      : null;
  const flyer = wfFlyer ?? plainFlyer;

  return { plan, rankedLocations, audit, flyer };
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

function turnComponents(parts: RawAdkPart[]): { components: ChatComponent[]; invalidComponent: boolean } {
  const components: ChatComponent[] = [];
  let invalidComponent = false;
  for (const part of parts) {
    if (!part.functionResponse) continue;
    const match = matchComponent(part.functionResponse.name, part.functionResponse.response);
    if (match.kind === "valid") components.push(match.component);
    else if (match.kind === "invalid") invalidComponent = true;
  }
  return { components, invalidComponent };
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
  const { components, invalidComponent } = turnComponents(parts);
  if (!text && toolCalls.length === 0 && components.length === 0 && !invalidComponent) {
    return null;
  }
  const turn: StreamTurn = {
    id: event.id ?? fallbackId,
    author: event.author ?? "agent",
    text,
    toolCalls,
    components,
  };
  return invalidComponent ? { ...turn, invalidComponent } : turn;
}

export function detectAgentRole(author: string | undefined): "planner" | "auditor" | "explainer" | null {
  if (!author) return null;
  const lower = author.toLowerCase();
  if (
    lower.includes("plan") ||
    lower.includes("siting") ||
    lower.includes("placing") ||
    lower.includes("sitting")
  ) {
    return "planner";
  }
  if (lower.includes("audit") || lower.includes("equity")) return "auditor";
  if (lower.includes("explain") || lower.includes("outreach") || lower.includes("flyer") || lower.includes("writer")) {
    return "explainer";
  }
  return null;
}
