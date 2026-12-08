import type { MapStop, RankingItem, ScheduleDay } from "./chat-types";
import type { CountyKey } from "./map-types";

export type MockStop = MapStop & { detail: string; reach: number };

const BRONX_STOPS: MockStop[] = [
  {
    rank: 1,
    tractId: "36005002701",
    label: "Mott Haven–Port Morris",
    x: 0.36,
    y: 0.78,
    detail: "27.8% uninsured · 33.3% mobility diff · +1,036 m ADA subway gap",
    reach: 3080,
  },
  {
    rank: 2,
    tractId: "36005005002",
    label: "Soundview–Bruckner",
    x: 0.62,
    y: 0.66,
    detail: "26.6% uninsured · 30.7% limited English · HPSA score 19",
    reach: 6518,
  },
  {
    rank: 3,
    tractId: "36005016100",
    label: "Crotona Park East",
    x: 0.48,
    y: 0.56,
    detail: "23.5% uninsured · 85.8% no vehicle · +887 m ADA gap",
    reach: 5243,
  },
  {
    rank: 4,
    tractId: "36005009302",
    label: "Hunts Point",
    x: 0.54,
    y: 0.76,
    detail: "Audit flagged: low residential count (512 pop) · consider Melrose",
    reach: 512,
    flagged: true,
  },
];

const FULTON_STOPS: MockStop[] = [
  {
    rank: 1,
    tractId: "13121006802",
    label: "South Atlanta / SW Atlanta",
    x: 0.48,
    y: 0.52,
    detail: "Dec 12, 2026 · Priority 49.0 · 14.9% asthma · 67.6% no vehicle · 1.2 km to clinic",
    reach: 1384,
  },
  {
    rank: 2,
    tractId: "13121007808",
    label: "Adamsville / Collier Heights",
    x: 0.38,
    y: 0.48,
    detail: "Dec 19, 2026 · Priority 46.1 · 14.1% asthma · 55.8% no vehicle · 1.6 km to clinic",
    reach: 3749,
  },
  {
    rank: 3,
    tractId: "13121007807",
    label: "Collier Heights",
    x: 0.36,
    y: 0.46,
    detail: "Dec 26, 2026 · Priority 44.3 · 13.3% asthma · 35.3% no vehicle · 1.2 km to clinic",
    reach: 2619,
  },
  {
    rank: 4,
    tractId: "13121003700",
    label: "Mechanicsville / Downtown",
    x: 0.50,
    y: 0.50,
    detail: "Jan 2, 2027 · Priority 44.1 · 12.1% asthma · 31.1% no vehicle · 1.2 km to clinic",
    reach: 191,
  },
];

/** Default stop list exported for backward compatibility. */
export const mockStops: MockStop[] = BRONX_STOPS;

export function mockStopsForCounty(county: CountyKey = "bronx"): MockStop[] {
  return county === "fulton" ? FULTON_STOPS : BRONX_STOPS;
}

export const scheduleSaturdays = ["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30"];

export function mockMapPayload(county: CountyKey = "bronx") {
  const stops = mockStopsForCounty(county);
  const title =
    county === "fulton"
      ? "Fulton County, GA — 4 Saturday mobile clinic locations"
      : "The Bronx, NY — 4 Saturday mobile clinic locations";
  return {
    title,
    stops: stops.map(({ rank, tractId, label, x, y, flagged }) => ({ rank, tractId, label, x, y, flagged })),
  };
}

export function mockRankingPayload(county: CountyKey = "bronx") {
  const stops = mockStopsForCounty(county);
  const items: RankingItem[] = stops.map((stop) => ({
    id: String(stop.rank),
    label: stop.label,
    detail: stop.detail,
    flagged: stop.flagged,
  }));
  return {
    prompt: "Assign one neighborhood location for each Saturday. Reorder rows to choose which day the van visits each location.",
    items,
  };
}

export function mockSchedulePayload(order: number[], saved: boolean, county: CountyKey = "bronx") {
  const stops = mockStopsForCounty(county);
  const days: ScheduleDay[] = order.map((stopNumber, index) => {
    const stop = stops[stopNumber - 1] ?? stops[0];
    return {
      date: scheduleSaturdays[index] ?? scheduleSaturdays[scheduleSaturdays.length - 1],
      label: stop.label,
      reach: stop.reach,
      reachUnit: "people",
    };
  });
  return { days, saved };
}
