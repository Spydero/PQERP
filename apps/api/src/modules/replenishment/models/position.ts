// Current evidence for one organisation, warehouse and SKU in its base unit.
// The caller supplies the scoped lines. No buying policy or posting occurs here.
type Line = {
  id: string;
  orderId: string;
  ordered: number;
  cancelled: number;
  order: { confirmedAt: Date | null };
};
type Sale = Line & { shipped: number; reserved: number };
type Purchase = Line & { received: number };

function units(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError("Inconsistent replenishment quantities");
  return value;
}

function remaining(line: Line, posted: number) {
  return units(units(line.ordered) - units(posted) - units(line.cancelled));
}

export function currentPosition(
  stock: { onHand: number; held: number; minimum: number | null },
  sales: readonly Sale[],
  purchases: readonly Purchase[],
) {
  const { onHand, held, minimum } = stock;
  let reserved = 0,
    unreservedDemand = 0,
    incoming = 0,
    draftPurchases = 0;
  const demand = [];
  const supply = [];
  for (const line of sales) {
    if (!line.order.confirmedAt) continue;
    const outstanding = remaining(line, line.shipped);
    const unreserved = units(outstanding - units(line.reserved));
    if (!outstanding) continue;
    reserved = units(reserved + line.reserved);
    unreservedDemand = units(unreservedDemand + unreserved);
    demand.push({
      orderId: line.orderId,
      lineId: line.id,
      outstanding,
      reserved: line.reserved,
      unreserved,
    });
  }
  for (const line of purchases) {
    const outstanding = remaining(line, line.received);
    if (!outstanding) continue;
    const confirmed = line.order.confirmedAt !== null;
    if (confirmed) incoming = units(incoming + outstanding);
    else draftPurchases = units(draftPurchases + outstanding);
    supply.push({
      orderId: line.orderId,
      lineId: line.id,
      confirmed,
      outstanding,
    });
  }
  // A physical count can leave fewer usable units than existing reservations.
  const available = units(units(onHand) - units(held)) - reserved;
  const balance = available - unreservedDemand + incoming;
  if (!Number.isSafeInteger(balance))
    throw new RangeError("Inconsistent replenishment quantities");
  return {
    onHand,
    held,
    reserved,
    available,
    minimum,
    balance,
    immediateShortage: Math.max(0, unreservedDemand - available),
    belowMinimum: minimum !== null && available < units(minimum),
    unreservedDemand,
    incoming,
    draftPurchases,
    demand,
    supply,
  };
}

export type Policy =
  | { kind: "target"; reorderLevel: number; target: number }
  | { kind: "fixed"; reorderLevel: number; quantity: number }
  | { kind: "demand" }
  | { kind: "disabled" };

type Position = ReturnType<typeof currentPosition>;

// Base requirement only. A fixed policy identifies one configured batch.
// Show any shortage beyond it without multiplying the batch.
export function purchaseRequirement(position: Position, policy: Policy | null) {
  const { balance } = position;
  if (!policy || policy.kind === "disabled") return null;
  if (policy.kind === "demand") return Math.max(0, -balance);
  const level = units(policy.reorderLevel);
  if (policy.kind === "fixed") {
    if (!units(policy.quantity))
      throw new RangeError("Expected a positive batch");
    return balance < level ? policy.quantity : 0;
  }
  if (units(policy.target) < level)
    throw new RangeError("Target below reorder level needs review");
  return balance < level ? units(policy.target - balance) : 0;
}

// The remaining gap seeds the worksheet before supplier constraints.
// Crossing the trigger with drafts does not erase the gap to target.
export function draftCoverage(position: Position, policy: Policy | null) {
  const required = purchaseRequirement(position, policy);
  if (required === null) return null;
  const drafts = position.supply.filter((line) => !line.confirmed);
  const difference = required - position.draftPurchases;
  const gapToZero = Math.max(0, -position.balance);
  return {
    required,
    drafts,
    remaining: Math.max(0, difference),
    excess: Math.max(0, -difference),
    uncoveredAfterBaseQuantity: Math.max(0, gapToZero - required),
    draftsClearTrigger:
      required > 0 &&
      policy !== null &&
      policy.kind !== "disabled" &&
      position.draftPurchases >=
        (policy.kind === "demand"
          ? gapToZero
          : units(policy.reorderLevel - position.balance)),
  };
}

export function worksheetQuantity(
  gap: number,
  minimum: number,
  multiple: number,
) {
  if (!units(multiple))
    throw new RangeError("Expected a positive order multiple");
  const base = Math.max(units(gap), units(minimum));
  return gap === 0 ? 0 : units(Math.ceil(base / multiple) * multiple);
}
