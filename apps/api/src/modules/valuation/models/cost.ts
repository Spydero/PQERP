import { dec, sum } from "../../finance/models/tax";

export type Method = "FIFO" | "Moving average";
export type Event = {
  id: string;
  sourceId: string;
  link: "Receipt" | "Issue" | "Transfer" | "Entry" | "Finance";
  reference: string;
  sku: string;
  skuId?: string;
  unit: string;
  warehouse: string;
  order?: string;
  date: string;
  at: string;
  kind: string;
  quantity: number;
  holdDelta?: number;
  returnId?: string;
  creditedUnits?: number;
  creditedCost?: string;
  invoiceId?: string;
  unitCost?: string;
  difference?: string;
  origin?: string;
  sales?: string;
};
type Amount = ReturnType<typeof dec>;
type Lot = {
  origin: string;
  order: number;
  quantity: number;
  cost: Amount;
  hold?: string;
};
type Issue = { lots: Lot[]; account: string };
export const methods: Method[] = ["FIFO", "Moving average"];
export type Notice = { sourceId: string; message: string; blocking: boolean };

function take(lot: Lot, quantity: number): Lot {
  const cost =
    lot.quantity === quantity
      ? lot.cost
      : lot.cost.times(quantity).div(lot.quantity);
  lot.cost = lot.cost.minus(cost);
  lot.quantity -= quantity;
  return { ...lot, quantity, cost };
}
function consume(lots: Lot[], quantity: number) {
  const parts: Lot[] = [];
  for (const lot of lots) {
    if (!quantity) break;
    if (!lot.quantity) continue;
    const part = take(lot, Math.min(quantity, lot.quantity));
    parts.push(part);
    quantity -= part.quantity;
  }
  return { parts, missing: quantity };
}

// Raw layers retain precision. A posting receives the difference of rounded running
// balances, so the last consumption releases the entire paise residual.
export function calculate(method: Method, events: Event[], notices: Notice[]) {
  const pools = new Map<string, Lot[]>();
  const received = new Map<string, Amount>();
  const issued = new Map<string, Issue>();
  let inventory = dec(0),
    cogs = dec(0),
    loss = dec(0),
    sales = dec(0);
  const rows = [];
  for (const e of events) {
    const key = JSON.stringify([e.sku, e.unit]);
    const lots = pools.get(key) ?? [];
    const before = sum(lots.map((l) => l.cost));
    const warn = (message: string) =>
      notices.push({ sourceId: e.sourceId, message, blocking: true });
    let account = "";
    let supplierVariance = dec(0);
    if (e.kind === "Supplier return credit") {
      const returned = e.origin && issued.get(e.origin);
      const covered = consume(
        returned ? returned.lots : [],
        e.creditedUnits ?? 0,
      );
      if (covered.missing)
        warn("Confirm supplier credit quantity against the physical return.");
      supplierVariance = sum(covered.parts.map((p) => p.cost))
        .minus(e.creditedCost ?? 0)
        .toDecimalPlaces(2);
    }
    if (e.kind === "Transfer" || e.kind === "Transfer reversal") {
      // Both warehouse legs remain in the trace. Neither consumes a layer.
    } else if (e.kind === "HOLD_RELEASE") {
      if (method === "FIFO") {
        const released = consume(
          lots.filter((l) => l.hold === e.returnId),
          -(e.holdDelta ?? 0),
        );
        if (released.missing) warn("Resolve missing Returns Hold layer.");
        lots.push(...released.parts.map((p) => ({ ...p, hold: undefined })));
        lots.sort((a, b) => a.order - b.order);
      }
    } else if (e.quantity > 0) {
      const original = e.origin && issued.get(e.origin);
      if (original) {
        const restored = consume(original.lots, e.quantity);
        if (restored.missing)
          warn("Returned quantity exceeds the traceable original issue.");
        account = original.account;
        lots.push(
          ...restored.parts.map((p) => ({
            ...p,
            hold: (e.holdDelta ?? 0) > 0 ? e.returnId : undefined,
            order: e.kind === "REVERSAL" ? p.order : rows.length,
          })),
        );
      } else {
        if (e.unitCost === undefined)
          warn("Supply documented cost for " + e.reference + " on " + e.date);
        const cost = dec(e.unitCost ?? 0)
          .times(e.quantity)
          .plus(e.difference ?? 0);
        if (cost.lt(0))
          warn("Resolve supplier evidence producing negative receipt cost.");
        received.set(e.id, cost);
        lots.push({
          origin: e.id,
          order: rows.length,
          cost,
          quantity: e.quantity,
        });
      }
      lots.sort((a, b) => a.order - b.order);
    } else if (e.quantity < 0) {
      const targeted =
        e.kind === "Receipt reversal" ||
        e.kind === "Supplier return" ||
        e.kind === "REVERSAL";
      let eligible = lots;
      if (method === "FIFO") {
        if (e.kind === "Hold disposal")
          eligible = lots.filter((l) => l.hold === e.returnId);
        else if (targeted)
          eligible = [
            ...lots.filter((l) => l.origin === e.origin && !l.hold),
            ...lots.filter((l) => l.origin !== e.origin && !l.hold),
          ];
        else eligible = lots.filter((l) => !l.hold);
      }
      const used = consume(eligible, -e.quantity);
      if (used.missing)
        warn(
          "Issue exceeds eligible cost layers on " +
            e.date +
            ". Review effective date and posting order.",
        );
      if (e.kind === "Receipt reversal" && e.origin) {
        const original = received.get(e.origin);
        const residual = original && before.minus(original);
        const remaining = lots.filter((l) => l.quantity);
        if (
          method === "Moving average" &&
          residual &&
          residual.gte(0) &&
          remaining.length
        ) {
          remaining[0].cost = residual;
        } else if (
          !original ||
          !sum(used.parts.map((p) => p.cost)).eq(original)
        ) {
          warn(
            "Reconcile consumed cost from the reversed receipt " +
              e.origin +
              " before closing.",
          );
        }
      }
      account = e.kind === "Shipment" ? "COGS" : targeted ? "Purchase" : "Loss";
      issued.set(e.id, { lots: used.parts, account });
    }
    const live = lots.filter((l) => l.quantity > 0);
    const after = sum(live.map((l) => l.cost));
    if (method === "Moving average" && live.length > 1) {
      pools.set(key, [
        {
          origin: e.id,
          order: rows.length,
          cost: after,
          quantity: live.reduce((n, l) => n + l.quantity, 0),
        },
      ]);
    } else pools.set(key, live);
    const delta = after.toDecimalPlaces(2).minus(before.toDecimalPlaces(2));
    const saleCost = account === "COGS" ? delta.neg() : dec(0);
    const lossCost = account === "Loss" ? delta.neg() : supplierVariance;
    inventory = inventory.plus(delta);
    cogs = cogs.plus(saleCost);
    loss = loss.plus(lossCost);
    sales = sales.plus(e.sales ?? 0);
    rows.push({
      ...e,
      inventory: delta.toFixed(2),
      cogs: saleCost.toFixed(2),
      loss: lossCost.toFixed(2),
      netSales: e.sales ?? "0.00",
    });
  }
  return {
    method,
    inventory: inventory.toFixed(2),
    cogs: cogs.toFixed(2),
    loss: loss.toFixed(2),
    netSales: sales.toFixed(2),
    grossProfit: sales.minus(cogs).toFixed(2),
    rows,
  };
}
