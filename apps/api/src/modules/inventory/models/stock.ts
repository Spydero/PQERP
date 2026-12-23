import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";

// Include zero-stock SKUs without exposing the full catalogue record.
export function stockSkus({ tx, orgId }: Context) {
  return tx.sku.findMany({
    where: { orgId },
    select: { id: true, code: true, unit: true, product: { select: { name: true } } },
    orderBy: { code: "asc" },
  });
}

export const scope = z.object({
  skuId: label,
  warehouseId: label,
  cutoff: localDate.optional(),
});

export function businessDate(at: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export async function lockStock(
  { tx, orgId }: Context,
  warehouseId: string,
  skuId: string,
) {
  const key = JSON.stringify([orgId, warehouseId, skuId]);
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export function movements(
  { tx, orgId }: Context,
  { skuId, warehouseId, cutoff }: z.infer<typeof scope>,
) {
  const stockKey = { orgId, skuId, warehouseId };
  return tx.movement.findMany({
    where: {
      OR: [
        { warehouseId, entry: { orgId, skuId, effective: { lte: cutoff } } },
        { receipt: { ...stockKey, received: { lte: cutoff } } },
        { quantity: { lt: 0 }, transfer: { orgId, skuId, sourceId: warehouseId, transferred: { lte: cutoff } } },
        { quantity: { gt: 0 }, transfer: { orgId, skuId, destinationId: warehouseId, transferred: { lte: cutoff } } },
        { issue: { ...stockKey, issued: { lte: cutoff } } },
      ],
    },
    include: {
      entry: { select: { kind: true, effective: true, reason: true, returnId:true } },
      reversal: { select: { entryId: true } },
      transfer: { select: { transferred: true } },
      receipt: {
        select: { purchase: true, received: true, reference: true, unit: true, postedAt: true },
      },
      issue: { select: { issued: true, reason: true, unit: true, postedAt: true } },
    },
  });
}

export function movementDate(movement: Awaited<ReturnType<typeof movements>>[number]) {
  return (movement.receipt?.received ?? movement.issue?.issued ?? movement.transfer?.transferred ?? movement.entry!.effective)
    .toISOString().slice(0, 10);
}

export async function reservedUnits({tx,orgId}: Context, warehouseId: string, skuId: string) {
  const totals = await tx.salesLine.aggregate({
    where: {orgId, skuId, order: {warehouseId}, reserved: {gt:0}},
    _sum: {reserved:true},
  });
  return totals._sum.reserved ?? 0;
}

export async function stock(ctx: Context, filter: z.infer<typeof scope>) {
  const { tx, orgId } = ctx;
  const { skuId, warehouseId } = filter;
  await tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId, id: skuId } } });
  await tx.warehouse.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: warehouseId } },
  });
  const rows = (await movements(ctx, filter))
    .map((row) => ({ ...row, effectiveDate: movementDate(row) }))
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.id.localeCompare(a.id));
  const onHand = rows.reduce((sum, row) => sum + row.quantity, 0);
  const hold = await tx.stockEntry.aggregate({where:{orgId, warehouseId, skuId, holdDelta:{not:0},effective:{lte:filter.cutoff}},_sum:{holdDelta:true}});
  const held = hold._sum.holdDelta ?? 0;
  const reserved = filter.cutoff ? undefined : await reservedUnits(ctx, warehouseId, skuId);
  return {
    onHand, held, reserved, available: reserved === undefined ? undefined : onHand - held - reserved,
    movements: rows,
  };
}

export async function checkAvailable(
  ctx: Context, warehouseId: string, skuId: string, quantity: number,
  unit: string, effectiveDate: string, today: string, protectReservations = true,
) {
  const rows = await movements(ctx, {
    skuId,
    warehouseId,
    cutoff: new Date(today + "T00:00:00Z"),
  });
  // Include the deduction day even when no other movements occurred on that day.
  const daily = new Map<string, number>([[effectiveDate, 0]]);
  for (const row of rows) {
    const date = movementDate(row);
    daily.set(date, (daily.get(date) ?? 0) + row.quantity);
  }
  // A hold release changes availability on the inspection date without moving goods out of the warehouse.
  const holdChanges = await ctx.tx.stockEntry.groupBy({by:["effective"],where:{orgId:ctx.orgId,warehouseId,skuId,
    holdDelta:{not:0},effective:{lte:new Date(today+"T00:00:00Z")}},_sum:{holdDelta:true}});
  for(const change of holdChanges) {
    const date = change.effective.toISOString().slice(0,10);
    daily.set(date,(daily.get(date) ?? 0) - (change._sum.holdDelta ?? 0));
  }
  let balance = 0;
  for (const date of [...daily.keys()].sort()) {
    balance += daily.get(date)!;
    if (date >= effectiveDate && balance < quantity) {
      throw new Problem(
        409,
        `Insufficient stock on ${date}. Available: ${balance} ${unit}. Requested: ${quantity} ${unit}.`,
      );
    }
  }
  if (protectReservations) {
    const reserved = await reservedUnits(ctx,warehouseId,skuId);
    if (balance - reserved < quantity)
      throw new Problem(409, `Only ${Math.max(0,balance-reserved)} ${unit} available; ${reserved} reserved.`);
  }
}

export async function requireActive({ tx, orgId }: Context, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) {
    const [warehouse] = await tx.$queryRaw<{ active: boolean; name: string }[]>
      `SELECT active, name FROM "Warehouse" WHERE "orgId" = ${orgId} AND id = ${id} FOR SHARE`;
    if (!warehouse) throw new Problem(404, "Warehouse not found.");
    if (!warehouse.active) throw new Problem(409, `Reactivate ${warehouse.name} before recording stock.`);
  }
}

// Caller holds the stock lock for this warehouse and SKU.
export async function checkCutoff({ tx, orgId }: Context, warehouseId: string, skuId: string, date: Date, reviewedCountId?: string) {
  const base = { orgId, warehouseId, skuId };
  const barrier = await tx.stockEntry.findFirst({
    where: { ...base, NOT: reviewedCountId ? { id: reviewedCountId, kind: "COUNT", effective: date } : undefined, OR: [
      { kind: "COUNT", effective: { gte: date } },
      { kind: "OPENING", effective: { gt: date } },
    ] }, orderBy: { effective: "asc" },
  });
  if (barrier) throw new Problem(409, `Date conflicts with the ${barrier.kind.toLowerCase()} on ${barrier.effective.toISOString().slice(0, 10)}. Record a correction in an open day.`);
}
