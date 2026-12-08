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
    tractId: "13121010214",
    label: "South Fulton",
    x: 0.42,
    y: 0.72,
    detail: "14.0% uninsured · 43% no vehicle · 8.1 km to safety-net clinic",
    reach: 1938,
  },
  {
    rank: 2,
    tractId: "13121006700",
    label: "Pittsburgh / SW Atlanta",
    x: 0.48,
    y: 0.48,
    detail: "31% uninsured · high zero-vehicle household share",
    reach: 2410,
  },
  {
    rank: 3,
    tractId: "13121008400",
    label: "Bankhead Corridor",
    x: 0.34,
    y: 0.44,
    detail: "High blood pressure & diabetes burden · limited transit access",
    reach: 2150,
  },
  {
    rank: 4,
    tractId: "13121010514",
    label: "Outer South Fulton",
    x: 0.3,
    y: 0.84,
    detail: "Audit note: 15+ km extra distance to safety-net vs. nearest hospital",
    reach: 1620,
    flagged: true,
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
