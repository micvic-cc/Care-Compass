import type { MapStop, RankingItem, ScheduleDay } from "./chat-types";

type MockStop = MapStop & { detail: string; reach: number };

/**
 * The four invented stops of the mock plan. Stop 4 is flagged, because
 * the auditor helper finds that it reaches an older, better insured group.
 */
export const mockStops: MockStop[] = [
  { rank: 1, tractId: "13121006700", label: "Pittsburgh, McDaniel St", x: 0.47, y: 0.49, detail: "31% uninsured, 44% no car", reach: 1240 },
  { rank: 2, tractId: "13121011200", label: "College Park, Main St", x: 0.52, y: 0.82, detail: "61% had a checkup", reach: 980 },
  { rank: 3, tractId: "13121008400", label: "Bankhead, MARTA station", x: 0.24, y: 0.55, detail: "48% high blood pressure", reach: 860 },
  {
    rank: 4,
    tractId: "13121010500",
    label: "South Fulton, Old National Hwy",
    x: 0.24,
    y: 0.85,
    detail: "Helper flagged: skews older and insured",
    reach: 410,
    flagged: true,
  },
];

const saturdays = ["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30"];

export function mockMapPayload() {
  return {
    title: "Fulton County, four Saturday stops",
    stops: mockStops.map(({ rank, tractId, label, x, y, flagged }) => ({ rank, tractId, label, x, y, flagged })),
  };
}

export function mockRankingPayload() {
  const items: RankingItem[] = mockStops.map((stop) => ({
    id: String(stop.rank),
    label: stop.label,
    detail: stop.detail,
    flagged: stop.flagged,
  }));
  return { prompt: "Suggested ranking. You have the final say.", items };
}

export function mockSchedulePayload(order: number[], saved: boolean) {
  const days: ScheduleDay[] = order.map((stopNumber, index) => {
    const stop = mockStops[stopNumber - 1];
    return { date: saturdays[index], label: stop.label, reach: stop.reach, reachUnit: "people" };
  });
  return { days, saved };
}
