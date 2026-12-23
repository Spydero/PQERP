import { requireActive, checkCutoff, businessDate, lockStock } from "./stock";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
export const revision = z.number().int().positive();
export const draft = z.object({
  skuId: label,
  warehouseId: label,
  received: localDate,
  quantity: z.number().int().min(1).max(2147483647),
  cost: z
    .string()
    .regex(
      /^\d{1,14}(\.\d{1,4})?$/,
      "Enter a nonnegative unit cost with up to four decimal places.",
    ),
  reference: z.string().trim().max(200).default(""),
});
const details = {
  purchase: { include: { line: { select: {position: true} }, delivery: {select:{reference:true}} } },
  sku: { include: { product: true } },
  warehouse: true,
  movement: true,
  events: {
    orderBy: [{ at: "asc" }, { id: "asc" }],
    include: { actor: { select: { name: true } } },
  },
} satisfies Prisma.ReceiptInclude;

export function list({ tx, orgId }: Context) {
  return tx.receipt.findMany({
    where: { orgId },
    include: details,
    orderBy: { id: "desc" },
  });
}
export function one({ tx, orgId }: Context, id: string) {
  return tx.receipt.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
    include: details,
  });
}
export async function save(
  ctx: Context,
  input: z.infer<typeof draft>,
  existing?: { id: string; revision: number },
) {
  const { tx, orgId, userId } = ctx;
  await requireActive(ctx, [input.warehouseId]);
  const sku = await tx.sku.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: input.skuId } },
  });
  const warehouse = await tx.warehouse.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: input.warehouseId } },
  });
  const { currency } = await tx.organization.findUniqueOrThrow({
    where: { id: orgId },
  });
  const data = { ...input, unit: sku.unit, currency };
  if (!existing) {
    const receipt = await tx.receipt.create({
      data: { ...data, orgId, creatorId: userId },
    });
    await tx.audit.create({
      data: {
        orgId,
        actorId: userId,
        receiptId: receipt.id,
        target: receipt.id,
        action: "receipt.created",
      },
    });
    return receipt;
  }
  await tx.$queryRaw`SELECT id FROM "Receipt" WHERE "orgId" = ${orgId} AND id = ${existing.id} FOR UPDATE`;
  const previous = await tx.receipt.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: existing.id } },
    include: { sku: true, warehouse: true },
  });
  if (previous.cancelledAt || previous.postedAt || previous.revision !== existing.revision)
    throw new Problem(
      409,
      "Receipt has changed. Reopen it to review the saved version.",
    );

  const differences = [
    [
      "Unit cost",
      previous.currency + " " + previous.cost.toString(),
      currency + " " + new Prisma.Decimal(input.cost).toString(),
    ],
    ["Quantity", String(previous.quantity), String(input.quantity)],
    [
      "Received date",
      previous.received.toISOString().slice(0, 10),
      input.received.toISOString().slice(0, 10),
    ],
    ["Packing slip", previous.reference, input.reference],
    ["SKU", previous.sku.code, sku.code],
    ["Warehouse", previous.warehouse.name, warehouse.name],
  ];
  const changes = differences
    .filter(([, before, after]) => before !== after)
    .map(([field, before, after]) => ({ field, before, after }));
  if (!changes.length && previous.warehouseId === warehouse.id)
    return one(ctx, existing.id);
  const updated = await tx.receipt.updateMany({
    where: { orgId, ...existing, postedAt: null },
    data: { ...data, revision: { increment: 1 } },
  });
  if (!updated.count)
    throw new Problem(
      409,
      "Receipt has changed. Reopen it to review the saved version.",
    );
  await tx.audit.create({
    data: {
      orgId,
      actorId: userId,
      receiptId: existing.id,
      target: existing.id,
      action: "receipt.edited",
      revision: existing.revision + 1,
      changes,
    },
  });
  return one(ctx, existing.id);
}
export { businessDate } from "./stock";
export async function post(ctx: Context, id: string, reviewed: number, reviewedCountId?: string) {
  const { tx, orgId, userId } = ctx;
  await tx.$queryRaw`SELECT id FROM "Receipt" WHERE "orgId" = ${orgId} AND id = ${id} FOR UPDATE`;
  const receipt = await one(ctx, id);
  if (receipt.revision !== reviewed)
    throw new Problem(409, "Receipt has changed. Reopen it before posting.");
  if (receipt.postedAt) return receipt;
  if (receipt.cancelledAt) throw new Problem(409, "Draft is cancelled. Start a new draft.");
  await requireActive(ctx, [receipt.warehouseId]);
  const { timezone } = await tx.organization.findUniqueOrThrow({
    where: { id: orgId },
  });
  await lockStock(ctx, receipt.warehouseId, receipt.skuId);
  if (reviewedCountId && ctx.role === "Operator") throw new Problem(403, "Owner or Admin approval required.");
  await checkCutoff(ctx, receipt.warehouseId, receipt.skuId, receipt.received, reviewedCountId);
  const at = new Date();
  const today = businessDate(at, timezone);
  if (receipt.received.toISOString().slice(0, 10) > today)
    throw new Problem(422, "Received date is in the future.");
  await tx.receipt.update({ where: { id }, data: { postedAt: at } });
  await tx.movement.create({
    data: { receiptId: id, quantity: receipt.quantity },
  });
  await tx.audit.create({
    data: {
      orgId,
      actorId: userId,
      receiptId: id,
      target: id,
      action: "receipt.posted",
      at,
    },
  });
  return one(ctx, id);
}
