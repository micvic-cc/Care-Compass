import type { ChatTurn } from "./chat-types";

/**
 * Returns a fixed planner, auditor and explainer exchange.
 *
 * The chat uses it when AGENT_URL is not set. All numbers are invented.
 */
export function mockTurns(message: string): ChatTurn[] {
  const stamp = Date.now();
  return [
    {
      id: `${stamp}-planner`,
      author: "planner",
      text: `Mock reply to "${message}". Top stop: tract 13121006700 (Pittsburgh). 31% uninsured, 44% of homes have no car.`,
      toolCalls: [{ name: "rank_tracts", args: { county: "Fulton", limit: 4 } }],
    },
    {
      id: `${stamp}-auditor`,
      author: "auditor",
      text: "Stops 1 to 3 pass the equity audit. Stop 4 skews older and better insured. I suggest tract 13121010300.",
      toolCalls: [],
    },
    {
      id: `${stamp}-explainer`,
      author: "explainer",
      text: "Free checkups this Saturday at McDaniel St, 9 to 2. No insurance needed.",
      toolCalls: [],
    },
  ];
}
