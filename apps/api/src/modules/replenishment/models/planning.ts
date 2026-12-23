import { z } from "zod";
import { label, Problem, type Context } from "../../../domain";
import { lockStock, requireActive } from "../../inventory/models/stock";
import { inventory } from "../../reports/models/inventory";
import { currentPosition, draftCoverage, type Policy } from "./position";

const units = z.number().int().min(0).max(2147483647);
const policyInput = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("target"),
      reorderLevel: units,
      target: units,
    }),
    z.strictObject({
      kind: z.literal("fixed"),
      reorderLevel: units,
      quantity: units.positive(),
    }),
    z.strictObject({ kind: z.literal("demand") }),
    z.strictObject({ kind: z.literal("disabled") }),
  ])
  .refine(
    (p) => p.kind !== "target" || p.target >= p.reorderLevel,
    "Target must be at least the reorder level.",
  );
const change = z.strictObject({
  warehouseId: label,
  skuId: label,
  revision: units,
  policy: policyInput,
});

type Stored = {
  kind: string;
  reorderLevel: number | null;
  target: number | null;
  quantity: number | null;
};
function decode(row?: Stored | null): Policy {
  if (!row) return { kind: "disabled" };
  const { kind, reorderLevel, target, quantity } = row;
  if (kind === "target")
    return policyInput.parse({ kind, reorderLevel, target });
  if (kind === "fixed")
    return policyInput.parse({ kind, reorderLevel, quantity });
  return policyInput.parse({ kind });
}

// Called inside the authenticated request transaction.
export async function savePolicy(ctx: Context, input: unknown) {
  const { tx, orgId, userId } = ctx;
  const { warehouseId, skuId, revision, policy } = change.parse(input);
  const key = { orgId, warehouseId, skuId };
  const where = { orgId_warehouseId_skuId: key };
  await lockStock(ctx, warehouseId, skuId);
  await requireActive(ctx, [warehouseId]);
  await tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId, id: skuId } } });
  const existing = await tx.replenishmentPolicy.findUnique({ where });
  const before = decode(existing);
  if (JSON.stringify(before) === JSON.stringify(policy))
    return { revision: existing?.revision ?? 0, policy };
  if ((existing?.revision ?? 0) !== revision)
    throw new Problem(
      409,
      "Policy changed. Reload and review it before saving.",
    );
  const data = {
    kind: policy.kind,
    revision: revision + 1,
    reorderLevel: "reorderLevel" in policy ? policy.reorderLevel : null,
    target: policy.kind === "target" ? policy.target : null,
    quantity: policy.kind === "fixed" ? policy.quantity : null,
  };
  if (existing) await tx.replenishmentPolicy.update({ where, data });
  else await tx.replenishmentPolicy.create({ data: { ...key, ...data } });
  await tx.audit.create({
    data: {
      orgId,
      actorId: userId,
      target: skuId,
      revision: data.revision,
      action: "replenishment.policy",
      changes: { warehouseId, before, after: policy },
    },
  });
  return { revision: data.revision, policy };
}

const pair = (warehouseId: string, skuId: string) =>
  JSON.stringify([warehouseId, skuId]);
function byPair<T extends { skuId: string; order: { warehouseId: string } }>(
  lines: T[],
) {
  const groups = new Map<string, T[]>();
  for (const line of lines) {
    const key = pair(line.order.warehouseId, line.skuId);
    const group = groups.get(key);
    if (group) group.push(line);
    else groups.set(key, [line]);
  }
  return groups;
}

// Requires a consistent transaction snapshot. Reuse the M6 stock position
// including zero-balance pairs, transfer direction, holds and reversals.
export async function planningRows(
  ctx: Context,
  filter: { warehouseId?: string; skuId?: string },
) {
  const { tx, orgId } = ctx;
  const { warehouseId, skuId } = filter;
  const where = { orgId, skuId, order: { warehouseId, orgId } };
  const select = {
    id: true,
    orderId: true,
    skuId: true,
    ordered: true,
    cancelled: true,
    order: {
      select: { warehouseId: true, confirmedAt: true, reference: true },
    },
  };
  const [stock, policies, sales, purchases] = await Promise.all([
    inventory(ctx, { warehouseId, skuId }, "position"),
    tx.replenishmentPolicy.findMany({ where: { orgId, warehouseId, skuId } }),
    tx.salesLine.findMany({
      where: {
        ...where,
        order: { ...where.order, confirmedAt: { not: null } },
      },
      select: { ...select, shipped: true, reserved: true },
      orderBy: { id: "asc" },
    }),
    tx.purchaseLine.findMany({
      where,
      select: { ...select, received: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const settings = new Map(
    policies.map((p) => [pair(p.warehouseId, p.skuId), p]),
  );
  const demand = byPair(sales),
    supply = byPair(purchases);
  const references = new Map(
    [...sales, ...purchases].map((l) => [l.orderId, l.order.reference]),
  );
  return stock.rows.map(({ cells, sources }) => {
    const warehouseId = sources[0].warehouseId!,
      skuId = sources[0].skuId!;
    const key = pair(warehouseId, skuId);
    const setting = settings.get(key),
      policy = decode(setting);
    const position = currentPosition(
      {
        onHand: Number(cells.onHand),
        held: Number(cells.held),
        minimum: cells.minimum === null ? null : Number(cells.minimum),
      },
      demand.get(key) ?? [],
      supply.get(key) ?? [],
    );
    if (
      position.available !== cells.available ||
      position.reserved !== cells.reserved
    )
      throw new Problem(
        409,
        "Stock and order evidence disagree. Refresh before planning.",
      );
    return {
      warehouseId,
      skuId,
      warehouse: cells.warehouse,
      sku: cells.sku,
      unit: cells.unit,
      policy,
      revision: setting?.revision ?? 0,
      ...position,
      demand: position.demand.map((l) => ({
        ...l,
        reference: references.get(l.orderId),
      })),
      supply: position.supply.map((l) => ({
        ...l,
        reference: references.get(l.orderId),
      })),
      coverage: draftCoverage(position, policy),
    };
  });
}
