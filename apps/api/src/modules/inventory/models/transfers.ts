import { type Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import { requireActive, checkCutoff, businessDate, lockStock, checkAvailable } from "./stock";

export const draft = z.object({
  skuId: label,
  sourceId: label,
  destinationId: label,
  transferred: localDate,
  quantity: z.number().int().min(1).max(2147483647),
}).refine((input) => input.sourceId !== input.destinationId, {
  path: ["destinationId"],
  message: "Choose a different destination warehouse.",
});

const details = {
  sku: { include: { product: true } },
  source: true,
  destination: true,
  movements: true,
  events: {
    orderBy: [{ revision: "asc" }, { at: "asc" }, { id: "asc" }],
    include: { actor: { select: { name: true } } },
  },
} satisfies Prisma.TransferInclude;

export function list({ tx, orgId }: Context) {
  return tx.transfer.findMany({ where: { orgId }, include: details, orderBy: { id: "desc" } });
}

export function one({ tx, orgId }: Context, id: string) {
  return tx.transfer.findUniqueOrThrow({ where: { orgId_id: { orgId, id } }, include: details });
}

async function lockTransfer({ tx, orgId }: Context, id: string) {
  await tx.$queryRaw`SELECT id FROM "Transfer" WHERE "orgId" = ${orgId} AND id = ${id} FOR UPDATE`;
}

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

export async function save(
  ctx: Context,
  input: z.infer<typeof draft>,
  existing?: { id: string; revision: number },
) {
  const { tx, orgId, userId } = ctx;
  await requireActive(ctx, [input.sourceId, input.destinationId]);
  const sku = await tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId, id: input.skuId } } });
  const warehouse = (id: string) => tx.warehouse.findUniqueOrThrow({ where: { orgId_id: { orgId, id } } });
  const source = await warehouse(input.sourceId);
  const destination = await warehouse(input.destinationId);
  const data = { ...input, unit: sku.unit };
  if (!existing) {
    const transfer = await tx.transfer.create({ data: { ...data, orgId, creatorId: userId } });
    await tx.audit.create({
      data: { orgId, actorId: userId, transferId: transfer.id, target: transfer.id, action: "transfer.created", revision: transfer.revision },
    });
    return one(ctx, transfer.id);
  }

  await lockTransfer(ctx, existing.id);
  const previous = await one(ctx, existing.id);
  if (previous.cancelledAt || previous.postedAt || previous.revision !== existing.revision) {
    throw new Problem(409, "Transfer has changed. Reopen it to review the saved version.");
  }
  const changes = [
    ["SKU", `${previous.sku.code} (${previous.skuId})`, `${sku.code} (${sku.id})`],
    ["Source", previous.source.name, source.name],
    ["Destination", previous.destination.name, destination.name],
    ["Quantity", String(previous.quantity), String(input.quantity)],
    ["Transfer date", dateKey(previous.transferred), dateKey(input.transferred)],
  ].filter(([, before, after]) => before !== after)
    .map(([field, before, after]) => ({ field, before, after }));
  if (!changes.length) return previous;

  const updated = await tx.transfer.update({
    where: { orgId_id: { orgId, id: previous.id } },
    data: { ...data, revision: { increment: 1 } },
  });
  await tx.audit.create({
    data: { orgId, actorId: userId, transferId: updated.id, target: updated.id, action: "transfer.edited", revision: updated.revision, changes },
  });
  return one(ctx, updated.id);
}

export async function post(ctx: Context, id: string, reviewed: number) {
  const { tx, orgId, userId } = ctx;
  await lockTransfer(ctx, id);
  const transfer = await one(ctx, id);
  if (transfer.revision !== reviewed) {
    throw new Problem(409, "Transfer has changed. Reopen it before posting.");
  }
  if (transfer.postedAt) return transfer;
  if (transfer.cancelledAt) throw new Problem(409, "Draft is cancelled. Start a new draft.");
  await requireActive(ctx, [transfer.sourceId, transfer.destinationId]);

  for (const warehouseId of [transfer.sourceId, transfer.destinationId].sort()) {
    await lockStock(ctx, warehouseId, transfer.skuId);
  }
  const { timezone } = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  await checkCutoff(ctx, transfer.sourceId, transfer.skuId, transfer.transferred);
  await checkCutoff(ctx, transfer.destinationId, transfer.skuId, transfer.transferred);
  const at = new Date();
  const today = businessDate(at, timezone);
  const effectiveDate = dateKey(transfer.transferred);
  if (effectiveDate > today) throw new Problem(422, "Transfer date is in the future.");

  await checkAvailable(ctx, transfer.sourceId, transfer.skuId, transfer.quantity, transfer.unit, effectiveDate, today);

  await tx.transfer.update({ where: { orgId_id: { orgId, id } }, data: { postedAt: at } });
  await tx.movement.createMany({ data: [
    { transferId: id, quantity: -transfer.quantity },
    { transferId: id, quantity: transfer.quantity },
  ] });
  await tx.audit.create({
    data: { orgId, actorId: userId, transferId: id, target: id, action: "transfer.posted", revision: reviewed, at },
  });
  return one(ctx, id);
}
