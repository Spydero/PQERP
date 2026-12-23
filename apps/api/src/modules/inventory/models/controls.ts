import { lockOrder } from "../../purchasing/models/orders";
import { createHash } from "node:crypto";
import { type Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import { draft as receiptDraft, revision } from "./receipts";
import { businessDate, checkAvailable, checkCutoff, lockStock, movementDate, movements, stock, requireActive } from "./stock";

export const cancellation = z.object({ revision, reason: label });
export async function cancel(ctx: Context, kind: "receipt" | "issue" | "transfer", id: string, input: z.infer<typeof cancellation>) {
  const { tx, orgId, userId } = ctx;
  const at = new Date();
  const where = { id, orgId, revision: input.revision, cancelledAt: null, postedAt: null };
  const data = { cancelledAt: at };
  let changed;
  switch (kind) {
    case "receipt": changed = await tx.receipt.updateMany({ where, data }); break;
    case "issue": changed = await tx.issue.updateMany({ where, data }); break;
    case "transfer": changed = await tx.transfer.updateMany({ where, data }); break;
  }
  const action = kind + ".cancelled";
  if (!changed.count) {
    const prior = await tx.audit.findFirst({ where: { orgId, target: id, action, revision: input.revision } });
    if (prior && Array.isArray(prior.changes) && (prior.changes[0] as { after?: string })?.after === input.reason) return prior;
    throw new Problem(409, "Only the reviewed, unposted draft can be cancelled. Reload the document.");
  }
  return tx.audit.create({ data: {
    orgId, actorId: userId, target: id, [kind + "Id"]: id, action, at, revision: input.revision,
    changes: [{ field: "Cancellation reason", before: "", after: input.reason }],
  } });
}

export const selection = z.object({ warehouseId: label, skuId: label, effective: localDate });
const base = selection.extend({ requestId: z.uuid(), reason: label });
const units = z.number().int().min(0).max(2147483647);
export const posting = z.discriminatedUnion("kind", [
  base.extend({ kind: z.literal("OPENING"), quantity: units, unitCost: receiptDraft.shape.cost }),
  base.extend({ kind: z.literal("COUNT"), quantity: units, version: label }),
  base.extend({ kind: z.literal("ADJUSTMENT"), quantity: z.number().int().min(-2147483647).max(2147483647).refine(n => n !== 0) }),
  base.extend({ kind: z.literal("REVERSAL"), movementId: label }),
]);
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const day = (date: Date) => date.toISOString().slice(0, 10);

export async function preview(ctx: Context, input: z.infer<typeof selection>) {
  const { skuId, warehouseId, effective } = input;
  await ctx.tx.warehouse.findUniqueOrThrow({ where: { orgId_id: { orgId: ctx.orgId, id: warehouseId } } });
  await ctx.tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId: ctx.orgId, id: skuId } } });
  const rows = await movements(ctx, { skuId, warehouseId });
  const cutoff = day(effective);
  return {
    expected: rows.reduce((n, row) => n + (movementDate(row) <= cutoff ? row.quantity : 0), 0),
    version: hash([warehouseId, skuId, cutoff, rows.map(r => r.id).sort()]),
  };
}

const movementLink = { id: true, receiptId: true, issueId: true, transferId: true, entryId: true };
const detail = {
  goodsReturn:{select:{source:{select:{issueId:true,receiptId:true}}}},
  warehouse: true, sku: true, movements: { include: { warehouse: true, original: { select: movementLink }, reversal: { select: movementLink } } },
} satisfies Prisma.StockEntryInclude;
function serialize(entry: Prisma.StockEntryGetPayload<{ include: typeof detail }>) {
  return { ...entry, expected: entry.expected?.toString() ?? null };
}
export const historyScope = selection.pick({ warehouseId: true, skuId: true });
export async function entries({ tx, orgId }: Context, { warehouseId, skuId }: z.infer<typeof historyScope>) {
  return (await tx.stockEntry.findMany({ where: { orgId, skuId, OR: [{ warehouseId }, { movements: { some: { warehouseId } } }] }, include: detail, orderBy: [{ at: "desc" }, { id: "desc" }] })).map(serialize);
}
type Leg = { warehouseId: string; quantity: number; originalId?: string };

async function reverseLegs(ctx: Context, input: Extract<z.infer<typeof posting>, { kind: "REVERSAL" }>): Promise<Leg[]> {
  const original = (await movements(ctx, input)).find(row => row.id === input.movementId);
  if (!original) throw new Problem(404, "Original movement not found in this warehouse.");
  if (original.entry?.returnId) throw new Problem(409,"This movement belongs to a goods return.");
  if (original.originalId || original.entry?.kind === "REVERSAL") throw new Problem(409, "This movement is already a reversal.");
  if (movementDate(original) > day(input.effective)) throw new Problem(422, "Reversal date precedes the original movement.");
  if (original.transferId) {
    const transfer = await ctx.tx.transfer.findUniqueOrThrow({
      where: { orgId_id: { orgId: ctx.orgId, id: original.transferId } }, include: { movements: true },
    });
    return transfer.movements.map(m => ({ warehouseId: m.quantity < 0 ? transfer.sourceId : transfer.destinationId, quantity: -m.quantity, originalId: m.id }));
  }
  return [{ warehouseId: input.warehouseId, quantity: -original.quantity, originalId: original.id }];
}

export async function postEntry(ctx: Context, input: z.infer<typeof posting>) {
  const { tx, orgId, userId } = ctx;
  const { skuId, warehouseId, requestId, effective, reason, kind } = input;
  const payloadHash = hash(input);
  const requestKey = JSON.stringify(["stock-entry", orgId, requestId]);
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${requestKey}, 0))`;
  const prior = await tx.stockEntry.findUnique({ where: { orgId_requestId: { orgId, requestId } }, include: detail });
  if (prior) {
    if (prior.payloadHash !== payloadHash) throw new Problem(409, "Request already used for a different entry.");
    return serialize(prior);
  }
  const sku = await tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId, id: skuId } } });
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const today = businessDate(new Date(), org.timezone);
  if (day(effective) > today) throw new Problem(422, "Effective date is in the future.");
  const legs: Leg[] = input.kind === "REVERSAL" ? await reverseLegs(ctx, input) : [{ warehouseId, quantity: input.quantity }];
  const purchase = input.kind === "REVERSAL" ? await tx.purchaseReceipt.findFirst({
    where:{orgId, receipt:{movement:{id:input.movementId}}}
  }) : null;
  if (purchase) await lockOrder(ctx,purchase.orderId);
  const sale = input.kind === "REVERSAL" ? await tx.shipmentLine.findFirst({
    where:{orgId, issue:{movement:{id:input.movementId}}}
  }) : null;
  if (sale) await tx.$queryRaw`SELECT id FROM "SalesOrder" WHERE id=${sale.orderId} AND "orgId"=${orgId} FOR UPDATE`;
  if (sale) {
    const invoice=await tx.financeDocument.findFirst({where:{orgId,shipmentId:sale.shipmentId,resolvedAt:null}});
    if(invoice)throw new Problem(409,"Fully credit and resolve invoice "+invoice.number+" before reversing its shipment.");
  }
  if (purchase) {
    const match=await tx.financePortion.findFirst({where:{orgId,sourceId:purchase.receiptId,document:{kind:"Bill",postedAt:{not:null}}},include:{document:true}});
    if(match)throw new Problem(409,"Receipt is matched to supplier bill "+match.document.reference+". Use a linked return and credit.");
  }
  const locations = [...new Set(legs.map(l => l.warehouseId))].sort();
  await requireActive(ctx, locations);
  for (const id of locations) {
    await lockStock(ctx, id, skuId);
    await checkCutoff(ctx, id, skuId, effective);
  }
  if (input.kind === "REVERSAL") {
    const dependent = await tx.goodsReturn.findFirst({where:{orgId,sourceId:input.movementId,status:{not:"CANCELLED"}}});
    if(dependent) throw new Problem(409,"Original document has a dependent return: "+dependent.id);
  }
  let expected: number | undefined;
  if (input.kind === "COUNT") {
    const reviewed = await preview(ctx, input);
    if (reviewed.version !== input.version) throw new Problem(409, "Stock changed. Review the count again.");
    expected = reviewed.expected;
    legs[0].quantity = input.quantity - expected;
    if (Math.abs(legs[0].quantity) > 2147483647) throw new Problem(422, "Count variance exceeds the supported movement size.");
  }
  if (kind === "OPENING" && ((await movements(ctx, { skuId, warehouseId })).length ||
      await tx.stockEntry.count({ where: { orgId, skuId, warehouseId } })))
    throw new Problem(409, "An opening balance must be the first entry for this SKU and warehouse.");
  for (const leg of legs) {
    if (leg.originalId && await tx.movement.count({ where: { originalId: leg.originalId } }))
      throw new Problem(409, "The original document has already been reversed.");
    if (leg.quantity < 0) await checkAvailable(ctx, leg.warehouseId, skuId, -leg.quantity, sku.unit, day(effective), today, kind !== "COUNT");
  }
  const entry = await tx.stockEntry.create({ data: {
    orgId, actorId: userId, requestId, payloadHash, kind, effective, reason, skuId, warehouseId, unit: sku.unit,
    quantity: input.kind === "REVERSAL" ? legs.find(l => l.warehouseId === warehouseId)!.quantity : input.quantity,
    expected, unitCost: input.kind === "OPENING" ? input.unitCost : null, currency: kind === "OPENING" ? org.currency : null,
  } });
  for (const leg of legs) {
    if (leg.quantity) await tx.movement.create({ data: { entryId: entry.id, ...leg } });
  }
  await tx.audit.create({ data: { orgId, actorId: userId, target: entry.id, action: "stock." + kind.toLowerCase(), at: entry.at } });
  if (sale) {
    const quantity = legs[0].quantity;
    const balance = await stock(ctx,{skuId,warehouseId});
    const reserved = Math.min(quantity,Math.max(0,balance.available!));
    await tx.salesLine.update({where:{id:sale.lineId},data:{shipped:{decrement:quantity},reserved:{increment:reserved}}});
    await tx.salesOrder.update({where:{id:sale.orderId},data:{revision:{increment:1}}});
    await tx.audit.create({data:{orgId,actorId:userId,target:sale.orderId,action:"sales.reversed",
      changes:[{lineId:sale.lineId,shipmentId:sale.shipmentId,issueId:sale.issueId,entryId:entry.id,reason,quantity,reserved}]}});
  }
  if (purchase) {
    await tx.purchaseLine.update({where:{id:purchase.lineId},data:{received:{decrement:-legs[0].quantity}}});
    await tx.purchaseOrder.update({where:{id:purchase.orderId},data:{revision:{increment:1}}});
    await tx.audit.create({data:{orgId,actorId:userId,target:purchase.orderId,action:"purchase.reversed",
      changes:[{lineId:purchase.lineId,deliveryId:purchase.deliveryId,receiptId:purchase.receiptId,entryId:entry.id,reason,quantity:-legs[0].quantity}]}});
  }
  return serialize(await tx.stockEntry.findUniqueOrThrow({ where: { id: entry.id }, include: detail }));
}
