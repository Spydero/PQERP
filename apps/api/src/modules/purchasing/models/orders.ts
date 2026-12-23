import { createHash } from "node:crypto";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import * as receipts from "../../inventory/models/receipts";
import { checkCutoff, lockStock, requireActive } from "../../inventory/models/stock";

const { quantity, cost, reference } = receipts.draft.shape;
export const supplier = z.object({ name: label });
export const draft = z.object({
  reference: label,
  supplierId: label,
  warehouseId: label,
  lines: z
    .array(z.object({ skuId: label, ordered: quantity, price: cost }))
    .min(1)
    .max(50),
});
export const cancellation = z.object({
  revision: receipts.revision,
  reason: label,
});
export const delivery = z
  .object({
    requestId: z.uuid(),
    received: localDate,
    reference,
    lines: z
      .array(z.object({ lineId: label, quantity, cost }))
      .min(1)
      .max(50),
  })
  .refine(
    (x) => new Set(x.lines.map((l) => l.lineId)).size === x.lines.length,
    "Choose each order line once.",
  );

function event(
  { tx, orgId, userId }: Context,
  target: string,
  action: string,
  changes?: Record<string, string | number>[],
) {
  return tx.audit.create({
    data: { orgId, actorId: userId, target, action, changes },
  });
}
export function suppliers({ tx, orgId }: Context) {
  return tx.supplier.findMany({ where: { orgId }, orderBy: { name: "asc" } });
}
export async function createSupplier(ctx: Context, name: string) {
  const row = await ctx.tx.supplier.create({
    data: { orgId: ctx.orgId, name },
  });
  await event(ctx, row.id, "supplier.created");
  return row;
}
const include = {
  supplier: true,
  warehouse: true,
  lines: { include: { sku: true }, orderBy: { position: "asc" as const } },
};
type Order = Awaited<ReturnType<typeof orders>>[number];
function present(order: Order) {
  const lines = order.lines.map((l) => ({
    ...l,
    outstanding: l.ordered - l.received - l.cancelled,
  }));
  const status = lines.every((l) => !l.outstanding)
    ? "Closed"
    : !order.confirmedAt
      ? "Draft"
      : lines.some((l) => l.received)
        ? "Partially received"
        : "Confirmed";
  return { ...order, lines, status };
}
function orders({ tx, orgId }: Context) {
  return tx.purchaseOrder.findMany({
    where: { orgId },
    include,
    orderBy: { id: "desc" },
  });
}
export async function list(ctx: Context) {
  return (await orders(ctx)).map(present);
}
const deliveryIncludes = {
  receipts: {
    include: {
      receipt: {
        select: {
          quantity: true,
          cost: true,
          movement: {
            select: { id: true, reversal: { select: { id: true } } },
          },
        },
      },
    },
    orderBy: { lineId: "asc" as const },
  },
};
export async function receiptDates({tx,orgId}: Context, id:string) {
  const order = await tx.purchaseOrder.findUniqueOrThrow({
    where:{orgId_id:{orgId,id}}, select:{warehouseId:true, lines:{select:{skuId:true}}}
  });
  const limits = await tx.stockEntry.groupBy({
    by:["skuId","kind"], where:{orgId, warehouseId:order.warehouseId,
      skuId:{in:order.lines.map(line=>line.skuId)},kind:{in:["COUNT","OPENING"]}},
    _max:{effective:true}
  });
  return limits.map(({skuId,kind,_max})=>{
    const date = _max.effective!;
    const firstOpen = new Date(date);
    if (kind==="COUNT") firstOpen.setUTCDate(firstOpen.getUTCDate()+1);
    return {skuId,kind,date:date.toISOString().slice(0,10),firstOpen:firstOpen.toISOString().slice(0,10)};
  }).sort((a,b)=>b.firstOpen.localeCompare(a.firstOpen));
}
export async function one({ tx, orgId }: Context, id: string) {
  const order = await tx.purchaseOrder.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
    include: {
      ...include,
      arrivalReviews: true,
      deliveries: { include: deliveryIncludes, orderBy: { id: "asc" } },
    },
  });
  const events = await tx.audit.findMany({
    where: { orgId, target: id },
    orderBy: [{ at: "asc" }, { id: "asc" }],
    include: { actor: { select: { name: true } } },
  });
  return { ...present(order), deliveries: order.deliveries, events };
}
// Manual drafts and planning submissions must see each other's committed drafts.
export async function lockDraftCreation({tx, orgId}: Context) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"purchase-drafts:" + orgId}, 0))`;
}

export async function create(ctx: Context, input: z.infer<typeof draft>) {
  await lockDraftCreation(ctx);
  const { tx, orgId } = ctx;
  await requireActive(ctx, [input.warehouseId]);
  await tx.supplier.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: input.supplierId } },
  });
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const { lines, ...header } = input;
  const skus = await tx.sku.findMany({
    where: { orgId, id: { in: lines.map((l) => l.skuId) } },
  });
  const order = await tx.purchaseOrder.create({
    data: { ...header, orgId, currency: org.currency },
  });
  await tx.purchaseLine.createMany({
    data: lines.map((line, index) => {
      const sku = skus.find((s) => s.id === line.skuId);
      if (!sku) throw new Problem(404, "SKU not found.");
      return {
        ...line,
        orgId,
        orderId: order.id,
        position: index + 1,
        unit: sku.unit,
      };
    }),
  });
  await event(ctx, order.id, "purchase.created");
  return one(ctx, order.id);
}
export async function lockOrder({ tx, orgId }: Context, id: string) {
  await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id=${id} AND "orgId"=${orgId} FOR UPDATE`;
}
export async function confirm(ctx: Context, id: string) {
  await lockDraftCreation(ctx);
  await lockOrder(ctx, id);
  const order = await one(ctx, id);
  if (order.confirmedAt) return order;
  if (order.status !== "Draft") throw new Problem(409, "This order is closed.");
  await requireActive(ctx, [order.warehouseId]);
  await ctx.tx.purchaseOrder.update({
    where: { id },
    data: { confirmedAt: new Date(), revision: { increment: 1 } },
  });
  await event(ctx, id, "purchase.confirmed");
  return one(ctx, id);
}
export async function cancel(
  ctx: Context,
  id: string,
  input: z.infer<typeof cancellation>,
) {
  await lockDraftCreation(ctx);
  await lockOrder(ctx, id);
  const order = await one(ctx, id);
  if (order.revision !== input.revision || order.status === "Closed")
    throw new Problem(
      409,
      "Reload the order to review outstanding quantities.",
    );
  const changes = [];
  for (const line of order.lines.filter((l) => l.outstanding)) {
    await ctx.tx.purchaseLine.update({
      where: { id: line.id },
      data: { cancelled: { increment: line.outstanding } },
    });
    changes.push({
      lineId: line.id,
      quantity: line.outstanding,
      reason: input.reason,
    });
  }
  await ctx.tx.purchaseOrder.update({
    where: { id },
    data: { revision: { increment: 1 } },
  });
  await event(ctx, id, "purchase.cancelled", changes);
  return one(ctx, id);
}
async function prepare(ctx: Context, id: string, lines: z.infer<typeof delivery>["lines"]) {
  const { tx, orgId } = ctx;
  const order = present(
    await tx.purchaseOrder.findUniqueOrThrow({
      where: { orgId_id: { orgId, id } },
      include,
    }),
  );
  if (!order.confirmedAt)
    throw new Problem(409, "Confirm the purchase order before receiving.");
  const selected = lines.map((item) => {
    const line = order.lines.find((l) => l.id === item.lineId);
    if (!line) throw new Problem(404, "Order line not found.");
    if (item.quantity > line.outstanding)
      throw new Problem(
        409,
        `Line ${line.position} has ${line.outstanding} outstanding.`,
      );
    return { line, item };
  });
  await requireActive(ctx, [order.warehouseId]);
  for (const skuId of [...new Set(selected.map((s) => s.line.skuId))].sort())
    await lockStock(ctx, order.warehouseId, skuId);
  return {order, selected};
}
export async function receive(
  ctx: Context,
  id: string,
  input: z.infer<typeof delivery>,
  counts?: Map<string, string>,
) {
  const { tx, orgId } = ctx;
  await lockOrder(ctx, id);
  const lines = [...input.lines].sort((a, b) =>
    a.lineId.localeCompare(b.lineId),
  );
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ ...input, lines, orderId: id }))
    .digest("hex");
  const prior = await tx.delivery.findUnique({
    where: { orgId_requestId: { orgId, requestId: input.requestId } },
    include: deliveryIncludes,
  });
  if (prior) {
    if (prior.payloadHash !== payloadHash)
      throw new Problem(
        409,
        "Delivery request already used with different details.",
      );
    return prior;
  }
  if (!counts && input.reference && await tx.arrivalReview.findFirst({where:{orgId,orderId:id,
    reference:input.reference,OR:[{decision:null},{decision:"approved"}]}}))
    throw new Problem(409,"This packing slip already has an arrival review.");
  const {order, selected} = await prepare(ctx, id, lines);
  const record = await tx.delivery.create({
    data: {
      orgId,
      orderId: id,
      requestId: input.requestId,
      payloadHash,
      effective: input.received,
      reference: input.reference,
    },
  });
  for (const { line, item } of selected) {
    const receipt = await receipts.save(ctx, {
      warehouseId: order.warehouseId,
      skuId: line.skuId,
      received: input.received,
      reference: input.reference,
      cost: item.cost,
      quantity: item.quantity,
    });
    await tx.purchaseReceipt.create({
      data: {
        orgId,
        orderId: id,
        lineId: line.id,
        deliveryId: record.id,
        receiptId: receipt.id,
      },
    });
    await receipts.post(ctx, receipt.id, receipt.revision, counts?.get(line.id));
    await tx.purchaseLine.update({
      where: { id: line.id },
      data: { received: { increment: item.quantity } },
    });
  }
  await tx.purchaseOrder.update({
    where: { id },
    data: { revision: { increment: 1 } },
  });
  await event(
    ctx,
    id,
    "purchase.received",
    selected.map(({ line, item }) => ({
      lineId: line.id,
      quantity: item.quantity,
      deliveryId: record.id,
    })),
  );
  return tx.delivery.findUniqueOrThrow({
    where: { id: record.id },
    include: deliveryIncludes,
  });
}

const arrivalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const arrival = delivery.safeExtend({
  reference: z.string().trim().min(1).max(200),
  arrivalTime,
  evidence: label,
});
const savedLines = z.array(delivery.shape.lines.element.extend({countId: z.string().nullable()}));
export const decision = z.discriminatedUnion("decision", [
  z.object({decision: z.literal("approved"), excludedFromCount: z.literal(true), reason: label}),
  z.object({decision: z.literal("rejected"), reason: label}),
]);

export async function submitArrival(ctx: Context, id: string, input: z.infer<typeof arrival>) {
  const {tx, orgId} = ctx;
  await lockOrder(ctx, id);
  const lines = [...input.lines].sort((a,b)=>a.lineId.localeCompare(b.lineId));
  const payloadHash = createHash("sha256").update(JSON.stringify({...input, lines, orderId:id})).digest("hex");
  const prior = await tx.arrivalReview.findUnique({where:{orgId_requestId:{orgId,requestId:input.requestId}}});
  if (prior) {
    if (prior.payloadHash !== payloadHash) throw new Problem(409, "Review request already used with different details.");
    return prior;
  }
  const {order, selected} = await prepare(ctx,id,lines);
  const existing = await tx.arrivalReview.findFirst({where:{orgId,orderId:id,reference:input.reference,
    OR:[{decision:null},{decision:"approved"}]}});
  const posted = await tx.delivery.findFirst({where:{orgId,orderId:id,reference:input.reference}});
  if (existing || posted) throw new Problem(409, "This packing slip is already recorded on this order.");
  const {timezone} = await tx.organization.findUniqueOrThrow({where:{id:orgId}});
  const now = new Date();
  const today = receipts.businessDate(now,timezone);
  const localTime = new Intl.DateTimeFormat("en-GB",{timeZone:timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
  const day = input.received.toISOString().slice(0,10);
  if (day > today || (day === today && input.arrivalTime > localTime))
    throw new Problem(422,"Arrival is in the future.");
  const snapshot = [];
  for (const {line,item} of selected) {
    const count = await tx.stockEntry.findFirst({where:{orgId,warehouseId:order.warehouseId,
      skuId:line.skuId,kind:"COUNT",effective:input.received}});
    await checkCutoff(ctx,order.warehouseId,line.skuId,input.received,count?.id);
    snapshot.push({...item,countId:count?.id ?? null});
  }
  if (!snapshot.some(line=>line.countId)) throw new Problem(409,"This delivery can use ordinary posting.");
  const review = await tx.arrivalReview.create({data:{orgId,orderId:id,requestId:input.requestId,payloadHash,
    reference:input.reference,effective:input.received,arrivalTime:input.arrivalTime,evidence:input.evidence,lines:snapshot}});
  await event(ctx,id,"arrival.submitted",[{reviewId:review.id,reference:review.reference}]);
  return review;
}

export async function decideArrival(ctx:Context,id:string,reviewId:string,input:z.infer<typeof decision>) {
  await lockOrder(ctx,id);
  const review = await ctx.tx.arrivalReview.findFirstOrThrow({where:{id:reviewId,orgId:ctx.orgId,orderId:id}});
  if (review.decision) {
    if (review.decision === input.decision && review.reason === input.reason) return review;
    throw new Problem(409,"This arrival already has a decision.");
  }
  let deliveryId: string | undefined;
  if (input.decision === "approved") {
    const snapshot = savedLines.parse(review.lines);
    const counts = new Map(snapshot.flatMap(l=>l.countId ? [[l.lineId,l.countId] as const] : []));
    const result = await receive(ctx,id,{requestId:review.id,received:review.effective,reference:review.reference,
      lines:snapshot.map(({countId,...line})=>line)},counts);
    deliveryId = result.id;
  }
  const result = await ctx.tx.arrivalReview.update({where:{id:reviewId},data:{decision:input.decision,reason:input.reason,deliveryId}});
  await event(ctx,id,"arrival."+input.decision,[{reviewId,reference:review.reference,reason:input.reason,...(deliveryId ? {deliveryId} : {})}]);
  return result;
}
