import { createHash } from "node:crypto";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import { draft } from "../../inventory/models/receipts";
import {
  businessDate,
  checkAvailable,
  checkCutoff,
  lockStock,
  requireActive,
} from "../../inventory/models/stock";

const quantity = draft.shape.quantity;
export const authorization = z.object({
  requestId: z.uuid(),
  quantity,
  reason: label,
});
export const posting = z.object({
  requestId: z.uuid(),
  effective: localDate,
  reason: label,
  action: z.enum(["HOLD", "SALEABLE", "DISPATCH", "RELEASE", "DISPOSE"]),
  quantity,
});
const entryFields = {
  id: true,
  kind: true,
  effective: true,
  quantity: true,
  holdDelta: true,
  reason: true,
  at: true,
};
const include = {
  entries: {
    select: entryFields,
    orderBy: [{ at: "asc" as const }, { id: "asc" as const }],
  },
};

async function source(ctx: Context, id: string) {
  const row = await ctx.tx.movement.findFirstOrThrow({
    where: {
      id,
      OR: [
        { issue: { orgId: ctx.orgId, shipment: { isNot: null } } },
        { receipt: { orgId: ctx.orgId, purchase: { isNot: null } } },
      ],
    },
    include: {
      reversal: true,
      issue: { include: { shipment: true } },
      receipt: { include: { purchase: true } },
    },
  });
  const document = row.issue ?? row.receipt!;
  return {
    id,
    skuId: document.skuId,
    warehouseId: document.warehouseId,
    unit: document.unit,
    quantity: document.quantity,
    effective: row.issue?.issued ?? row.receipt!.received,
    customer: !!row.issue,
    reversed: !!row.reversal,
    orderId: row.issue?.shipment?.orderId ?? row.receipt!.purchase!.orderId,
  };
}
export async function history(ctx: Context, id: string) {
  const origin = await source(ctx, id);
  const records = await ctx.tx.goodsReturn.findMany({
    where: { orgId: ctx.orgId, sourceId: id },
    include,
    orderBy: { id: "asc" },
  });
  const used = records.reduce(
    (n, r) => n + (r.status === "CANCELLED" ? 0 : r.quantity),
    0,
  );
  return { eligible: origin.reversed ? 0 : origin.quantity - used, records };
}
async function audit(
  ctx: Context,
  orderId: string,
  returnId: string,
  action: string,
  reason: string,
  units: number,
) {
  await ctx.tx.audit.create({
    data: {
      orgId: ctx.orgId,
      actorId: ctx.userId,
      target: orderId,
      action: "return." + action,
      changes: [{ returnId, reason, quantity: units }],
    },
  });
}
export async function authorize(
  ctx: Context,
  id: string,
  input: z.infer<typeof authorization>,
) {
  const { tx, orgId } = ctx;
  const origin = await source(ctx, id);
  const requestKey = JSON.stringify([
    "return-authorization",
    orgId,
    input.requestId,
  ]);
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${requestKey}, 0))`;
  const prior = await tx.goodsReturn.findUnique({
    where: { orgId_requestId: { orgId, requestId: input.requestId } },
  });
  if (prior) {
    if (
      prior.sourceId !== id ||
      prior.reason !== input.reason ||
      prior.quantity !== input.quantity
    )
      throw new Problem(
        409,
        "Return request already used for different details.",
      );
    return prior;
  }
  await requireActive(ctx, [origin.warehouseId]);
  await lockStock(ctx, origin.warehouseId, origin.skuId);
  if (input.quantity > (await history(ctx, id)).eligible)
    throw new Problem(
      409,
      "Return exceeds the quantity still eligible on this source line.",
    );
  const record = await tx.goodsReturn.create({
    data: {
      ...input,
      orgId,
      sourceId: id,
      skuId: origin.skuId,
      warehouseId: origin.warehouseId,
    },
  });
  await audit(
    ctx,
    origin.orderId,
    record.id,
    "authorized",
    input.reason,
    input.quantity,
  );
  return record;
}
export async function cancel(ctx: Context, id: string, reason: string) {
  const { tx, orgId } = ctx;
  await tx.$queryRaw`SELECT id FROM "GoodsReturn" WHERE "orgId"=${orgId} AND id=${id} FOR UPDATE`;
  const r = await tx.goodsReturn.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
  });
  if (r.status === "CANCELLED") return r;
  if (r.status !== "AUTHORIZED")
    throw new Problem(409, "Only an unused authorization can be cancelled.");
  await lockStock(ctx, r.warehouseId, r.skuId);
  const origin = await source(ctx, r.sourceId);
  const result = await tx.goodsReturn.update({
    where: { id },
    data: { status: "CANCELLED" },
  });
  await audit(ctx, origin.orderId, id, "cancelled", reason, r.quantity);
  return result;
}
export async function post(
  ctx: Context,
  id: string,
  input: z.infer<typeof posting>,
) {
  const { tx, orgId, userId } = ctx;
  const { effective, requestId, action, reason, quantity: units } = input;
  if (action === "DISPOSE" && ctx.role === "Operator")
    throw new Problem(
      403,
      "Owner or Admin approval required to write off held goods.",
    );
  await tx.$queryRaw`SELECT id FROM "GoodsReturn" WHERE "orgId"=${orgId} AND id=${id} FOR UPDATE`;
  const r = await tx.goodsReturn.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
    include,
  });
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ id, ...input }))
    .digest("hex");
  const requestKey = JSON.stringify(["stock-entry", orgId, requestId]);
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${requestKey}, 0))`;
  const prior = await tx.stockEntry.findUnique({
    where: { orgId_requestId: { orgId, requestId } },
    select: { ...entryFields, payloadHash: true },
  });
  if (prior) {
    if (prior.payloadHash !== payloadHash)
      throw new Problem(409, "Request already used with different details.");
    const { payloadHash: _, ...entry } = prior;
    return entry;
  }
  await requireActive(ctx, [r.warehouseId]);
  await lockStock(ctx, r.warehouseId, r.skuId);
  const origin = await source(ctx, r.sourceId);
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const day = effective.toISOString().slice(0, 10);
  const today = businessDate(new Date(), org.timezone);
  if (
    day > today ||
    effective < origin.effective ||
    r.entries.some((e) => effective < e.effective)
  )
    throw new Problem(
      422,
      "Use a date on or after the source and its return activity, through today.",
    );
  await checkCutoff(ctx, r.warehouseId, r.skuId, effective);
  const inspection = action === "RELEASE" || action === "DISPOSE";
  if (inspection) {
    const held = r.entries.reduce((n, e) => n + e.holdDelta, 0);
    if (r.status !== "POSTED" || units > held)
      throw new Problem(
        409,
        "Quantity exceeds units in Returns Hold for this return.",
      );
  } else {
    if (r.status !== "AUTHORIZED" || units !== r.quantity || origin.reversed)
      throw new Problem(409, "Post the authorized quantity once.");
    if (origin.customer === (action === "DISPATCH"))
      throw new Problem(422, "Select a valid action for this return.");
  }
  const kinds = {
    HOLD: "CUSTOMER_RETURN",
    SALEABLE: "CUSTOMER_RETURN",
    DISPATCH: "SUPPLIER_RETURN",
    RELEASE: "HOLD_RELEASE",
    DISPOSE: "HOLD_DISPOSAL",
  } as const;
  const holdDelta = inspection ? -units : action === "HOLD" ? units : 0;
  const movement =
    action === "RELEASE"
      ? 0
      : action === "DISPOSE" || action === "DISPATCH"
        ? -units
        : units;
  if (action === "DISPATCH")
    await checkAvailable(
      ctx,
      r.warehouseId,
      r.skuId,
      units,
      origin.unit,
      day,
      today,
    );
  const entry = await tx.stockEntry.create({
    data: {
      orgId,
      requestId,
      payloadHash,
      returnId: id,
      warehouseId: r.warehouseId,
      skuId: r.skuId,
      actorId: userId,
      unit: origin.unit,
      kind: kinds[action],
      effective,
      quantity: units,
      holdDelta,
      reason,
      movements: movement
        ? { create: { warehouseId: r.warehouseId, quantity: movement } }
        : undefined,
    },
    select: entryFields,
  });
  if (!inspection)
    await tx.goodsReturn.update({ where: { id }, data: { status: "POSTED" } });
  await audit(ctx, origin.orderId, id, action.toLowerCase(), reason, units);
  return entry;
}
