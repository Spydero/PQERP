import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import * as issues from "../../inventory/models/issues";
import { draft as receipt, revision } from "../../inventory/models/receipts";
import { lockStock, requireActive, stock } from "../../inventory/models/stock";

const { quantity, cost, reference } = receipt.shape;
export const draft = z.object({
  priceBasis:z.enum(["Inclusive","Exclusive"]).optional(),
  customerId: label,
  warehouseId: label,
  reference: label,
  lines: z
    .array(z.object({ skuId: label, ordered: quantity, price: cost }))
    .min(1)
    .max(50),
});
const quantities = z
  .array(z.object({ lineId: label, quantity }))
  .min(1)
  .max(50)
  .refine(
    (lines) => new Set(lines.map((l) => l.lineId)).size === lines.length,
    "Choose each line once.",
  );
export const shipment = z.object({
  requestId: z.uuid(),
  effective: localDate,
  reference,
  lines: quantities,
});
export const cancellation = z.object({
  revision,
  reason: label,
  lines: quantities,
});
const items = {
  include: { issue: { select: { quantity: true, unit: true } } },
  orderBy: { lineId: "asc" as const },
};
const include = {
  source: { select: { external:true, status:true, reason:true, connection:{select:{name:true}} } },
  customer: true,
  warehouse: true,
  lines: { include: { sku: true }, orderBy: { position: "asc" } },
  shipments: { include: { items }, orderBy: { id: "asc" } },
} satisfies Prisma.SalesOrderInclude;
type Order = Prisma.SalesOrderGetPayload<{ include: typeof include }>;

function present(order: Order) {
  const lines = order.lines.map((l) => ({
    ...l,
    outstanding: l.ordered - l.shipped - l.cancelled,
    awaiting: l.ordered - l.shipped - l.cancelled - l.reserved,
  }));
  const status = lines.every((l) => !l.outstanding)
    ? "Closed"
    : !order.confirmedAt
      ? "Draft"
      : lines.some((l) => l.shipped)
        ? "Partially shipped"
        : "Confirmed";
  return { ...order, lines, status };
}
function audit(
  { tx, orgId, userId }: Context,
  target: string,
  action: string,
  changes?: Prisma.InputJsonValue,
) {
  return tx.audit.create({
    data: { orgId, actorId: userId, target, action, changes },
  });
}
export function customers({ tx, orgId }: Context) {
  return tx.customer.findMany({ where: { orgId }, orderBy: { name: "asc" } });
}
export async function addCustomer(ctx: Context, name: string) {
  const customer = await ctx.tx.customer.create({
    data: { orgId: ctx.orgId, name },
  });
  await audit(ctx, customer.id, "customer.created");
  return customer;
}
export async function list({ tx, orgId }: Context) {
  return (
    await tx.salesOrder.findMany({
      where: { orgId },
      include,
      orderBy: { id: "desc" },
    })
  ).map(present);
}
export async function one({ tx, orgId }: Context, id: string) {
  const order = await tx.salesOrder.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
    include,
  });
  const events = await tx.audit.findMany({
    where: { orgId, target: id },
    orderBy: [{ at: "asc" }, { id: "asc" }],
    include: { actor: { select: { name: true } } },
  });
  const invoices=await tx.financeDocument.findMany({where:{orgId,orderId:id,kind:"Invoice"},include:{lines:true}});
  const result=present(order);
  return {...result, invoices:invoices.map(d=>({id:d.id,number:d.number,reference:d.reference})), lines:result.lines.map(l=>{
    const active=invoices.filter(d=>d.postedAt && !d.resolvedAt);
    const units=(docs:typeof active)=>docs.reduce((n,d)=>n+d.lines.filter(p=>p.sourceId===l.id).reduce((a,p)=>a+p.quantity,0),0);
    return {...l,billed:units(active),eligible:l.reserved-units(active.filter(d=>!d.shipmentId))};
  }), events };
}
export async function create(ctx: Context, input: z.infer<typeof draft>, sourceId?:string) {
  const { tx, orgId } = ctx;
  await requireActive(ctx, [input.warehouseId]);
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  await tx.customer.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: input.customerId } },
  });
  const { lines, ...header } = input;
  const profile=await tx.financeProfile.findUnique({where:{orgId}});
  const order = await tx.salesOrder.create({
    data: { ...header, priceBasis:header.priceBasis??profile?.basis??"Exclusive",billingRequired:!!profile && new Date()>=profile.cutover, orgId, currency: org.currency },
  });
  const skus = await tx.sku.findMany({
    where: { orgId, id: { in: lines.map((l) => l.skuId) } },
  });
  await tx.salesLine.createMany({
    data: lines.map((l, i) => {
      const sku = skus.find((s) => s.id === l.skuId);
      if (!sku) throw new Problem(404, "SKU not found.");
      return {
        ...l,
        orgId,
        orderId: order.id,
        position: i + 1,
        unit: sku.unit,
      };
    }),
  });
  await audit(ctx, order.id, sourceId ? "sales.imported" : "sales.created", sourceId ? { sourceId } : undefined);
  return one(ctx, order.id);
}
export async function lockOrder({ tx, orgId }: Context, id: string) {
  await tx.$queryRaw`SELECT id FROM "SalesOrder" WHERE id=${id} AND "orgId"=${orgId} FOR UPDATE`;
}
export async function checkIntake({tx, orgId}: Context, id: string) {
  const [source] = await tx.$queryRaw<{status:string}[]>`SELECT status FROM "CommerceOrder" WHERE "orgId"=${orgId} AND "draftId"=${id} FOR SHARE`;
  if (source && source.status !== "Imported") throw new Problem(409, "Review the source order in Commerce intake.");
}
async function lockLines(ctx: Context, order: Order) {
  await requireActive(ctx, [order.warehouseId]);
  for (const skuId of [...new Set(order.lines.map((l) => l.skuId))].sort())
    await lockStock(ctx, order.warehouseId, skuId);
}
export async function allocate(
  ctx: Context,
  id: string,
  confirm: boolean,
  reviewed: number,
) {
  await lockOrder(ctx, id);
  const order = await one(ctx, id);
  await checkIntake(ctx,id);
  if (confirm && order.confirmedAt) return order;
  if (order.revision !== reviewed || order.status === "Closed")
    throw new Problem(409, "Reload the order before allocating.");
  if (!confirm && !order.confirmedAt)
    throw new Problem(409, "Confirm the order first.");
  await lockLines(ctx, order);
  const changes = [];
  for (const line of order.lines.filter((l) => l.awaiting > 0)) {
    const balance = await stock(ctx, {
      warehouseId: order.warehouseId,
      skuId: line.skuId,
    });
    const units = Math.min(line.awaiting, Math.max(0, balance.available!));
    if (!units) continue;
    await ctx.tx.salesLine.update({
      where: { id: line.id },
      data: { reserved: { increment: units } },
    });
    changes.push({ lineId: line.id, quantity: units });
  }
  if (confirm || changes.length) {
    await ctx.tx.salesOrder.update({
      where: { id },
      data: {
        confirmedAt: order.confirmedAt ?? new Date(),
        revision: { increment: 1 },
      },
    });
    await audit(
      ctx,
      id,
      confirm ? "sales.confirmed" : "sales.allocated",
      changes,
    );
  }
  return one(ctx, id);
}
export async function cancel(
  ctx: Context,
  id: string,
  input: z.infer<typeof cancellation>,
) {
  await lockOrder(ctx, id);
  const order = await one(ctx, id);
  if (order.revision !== input.revision)
    throw new Problem(409, "Reload the order before cancelling.");
  await lockLines(ctx, order);
  for (const item of input.lines) {
    const line = order.lines.find((l) => l.id === item.lineId);
    const pending=await ctx.tx.financePortion.aggregate({where:{orgId:ctx.orgId,sourceId:item.lineId,document:{kind:"Invoice",postedAt:{not:null},shipmentId:null,resolvedAt:null}},_sum:{quantity:true}});
    if (!line || item.quantity > line.outstanding-(pending._sum.quantity??0))
      throw new Problem(409, "Cancellation exceeds outstanding demand.");
    await ctx.tx.salesLine.update({
      where: { id: line.id },
      data: {
        cancelled: { increment: item.quantity },
        reserved: { decrement: Math.max(0, item.quantity - line.awaiting) },
      },
    });
  }
  await ctx.tx.salesOrder.update({
    where: { id },
    data: { revision: { increment: 1 } },
  });
  await audit(ctx, id, "sales.cancelled", {
    reason: input.reason,
    lines: input.lines,
  });
  return one(ctx, id);
}
export async function ship(
  ctx: Context,
  id: string,
  input: z.infer<typeof shipment>,
  invoiceId?:string,
) {
  const { tx, orgId } = ctx;
  await lockOrder(ctx, id);
  const lines = [...input.lines].sort((a, b) =>
    a.lineId.localeCompare(b.lineId),
  );
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ ...input, lines, id }))
    .digest("hex");
  const prior = await tx.shipment.findUnique({
    where: { orgId_requestId: { orgId, requestId: input.requestId } },
    include: { items },
  });
  if (prior) {
    if (prior.payloadHash !== payloadHash)
      throw new Problem(
        409,
        "Shipment request already used with different details.",
      );
    return prior;
  }
  const order = await one(ctx, id);
  await checkIntake(ctx,id);
  const pending=await tx.financeDocument.findFirst({where:{orgId,orderId:id,kind:"Invoice",postedAt:{not:null},shipmentId:null,resolvedAt:null}});
  if (!invoiceId && (order.billingRequired || pending)) throw new Problem(409,"Dispatch from the issued Finance invoice.");
  if (!order.confirmedAt) throw new Problem(409, "Confirm the order first.");
  await lockLines(ctx, order);
  const record = await tx.shipment.create({
    data: {
      orgId,
      orderId: id,
      effective: input.effective,
      reference: input.reference,
      requestId: input.requestId,
      payloadHash,
    },
  });
  for (const item of lines) {
    const line = order.lines.find((l) => l.id === item.lineId);
    if (!line || item.quantity > line.reserved)
      throw new Problem(
        409,
        "Shipment exceeds the quantity reserved on this line.",
      );
    await tx.salesLine.update({
      where: { id: line.id },
      data: {
        reserved: { decrement: item.quantity },
        shipped: { increment: item.quantity },
      },
    });
    const issue = await issues.save(ctx, {
      skuId: line.skuId,
      warehouseId: order.warehouseId,
      quantity: item.quantity,
      issued: input.effective,
      reason: "CUSTOMER_SHIPMENT",
      note: order.reference,
    });
    await tx.shipmentLine.create({
      data: {
        orgId,
        orderId: id,
        lineId: line.id,
        shipmentId: record.id,
        issueId: issue.id,
      },
    });
    await issues.post(ctx, issue.id, issue.revision);
  }
  await tx.salesOrder.update({
    where: { id },
    data: { revision: { increment: 1 } },
  });
  const firstDispatch = order.shipments.length === 0
    ? order.lines.map(line => ({ lineId: line.id, outstanding: line.outstanding,
        dispatched: lines.find(item => item.lineId === line.id)?.quantity ?? 0 }))
    : undefined;
  await audit(ctx, id, "sales.shipped", { shipmentId: record.id, lines, ...(firstDispatch && { firstDispatch }) });
  return tx.shipment.findUniqueOrThrow({
    where: { id: record.id },
    include: { items },
  });
}
