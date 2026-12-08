export type TypedOrderResult =
  | { kind: "notAnOrder" }
  | { kind: "valid"; order: number[] }
  | { kind: "invalid" };

const orderPattern = /^\d+(?:[\s,]+\d+)*$/;

/**
 * Checks a typed message against a ranking of stopCount stops. A message
 * that holds only numbers, separated by commas or spaces, is an order. A
 * valid order holds each stop number from 1 to stopCount exactly once.
 */
export function parseTypedOrder(message: string, stopCount: number): TypedOrderResult {
  const trimmed = message.trim().replace(/,\s*$/, "");
  if (!orderPattern.test(trimmed)) {
    return { kind: "notAnOrder" };
  }
  const order = trimmed.split(/[\s,]+/).map(Number);
  const unique = new Set(order);
  const isComplete =
    order.length === stopCount &&
    unique.size === stopCount &&
    order.every((stop) => stop >= 1 && stop <= stopCount);
  return isComplete ? { kind: "valid", order } : { kind: "invalid" };
}

export function orderMessage(order: number[]): string {
  return `Use this order: ${order.join(", ")}`;
}
