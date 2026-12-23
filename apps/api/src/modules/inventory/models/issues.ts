import { IssueReason, type Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, label, localDate, Problem } from "../../../domain";
import { requireActive, checkCutoff, businessDate, lockStock, checkAvailable } from "./stock";

export const draft = z.object({
  skuId: label,
  warehouseId: label,
  issued: localDate,
  quantity: z.number().int().min(1).max(2147483647),
  reason: z.enum(["DISPLAY_SAMPLE","INTERNAL_USE","OTHER"]),
  note: z.string().trim().max(200).default(""),
}).refine((input) => input.reason !== "OTHER" || input.note !== "", {
  path: ["note"],
  message: "Explain the issue when the reason is Other.",
});

const details = {
  shipment: {include:{shipment:{select:{reference:true}},line:{select:{position:true,order:{select:{reference:true}}}}}},
  sku: { include: { product: true } },
  warehouse: true,
  movement: true,
  events: {
    orderBy: [{ revision: "asc" }, { at: "asc" }, { id: "asc" }],
    include: { actor: { select: { name: true } } },
  },
} satisfies Prisma.IssueInclude;

export function list({ tx, orgId }: Context) {
  return tx.issue.findMany({ where: { orgId }, include: details, orderBy: { id: "desc" } });
}

export function one({ tx, orgId }: Context, id: string) {
  return tx.issue.findUniqueOrThrow({ where: { orgId_id: { orgId, id } }, include: details });
}

async function lockIssue({ tx, orgId }: Context, id: string) {
  await tx.$queryRaw`SELECT id FROM "Issue" WHERE "orgId" = ${orgId} AND id = ${id} FOR UPDATE`;
}

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

export async function save(
  ctx: Context,
  input: Omit<z.infer<typeof draft>, "reason"> & {reason: IssueReason},
  existing?: { id: string; revision: number },
) {
  const { tx, orgId, userId } = ctx;
  await requireActive(ctx, [input.warehouseId]);
  const sku = await tx.sku.findUniqueOrThrow({ where: { orgId_id: { orgId, id: input.skuId } } });
  const warehouse = await tx.warehouse.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: input.warehouseId } },
  });
  const data = { ...input, unit: sku.unit };
  if (!existing) {
    const issue = await tx.issue.create({ data: { ...data, orgId, creatorId: userId } });
    await tx.audit.create({
      data: { orgId, actorId: userId, issueId: issue.id, target: issue.id, action: "issue.created", revision: issue.revision },
    });
    return one(ctx, issue.id);
  }

  await lockIssue(ctx, existing.id);
  const previous = await one(ctx, existing.id);
  if (previous.cancelledAt || previous.postedAt || previous.revision !== existing.revision) {
    throw new Problem(409, "Issue has changed. Reopen it to review the saved version.");
  }
  const changes = [
    ["SKU", `${previous.sku.code} (${previous.skuId})`, `${sku.code} (${sku.id})`],
    ["Warehouse", `${previous.warehouse.name} (${previous.warehouseId})`, `${warehouse.name} (${warehouse.id})`],
    ["Quantity", String(previous.quantity), String(input.quantity)],
    ["Issue date", dateKey(previous.issued), dateKey(input.issued)],
    ["Reason", previous.reason, input.reason],
    ["Note", previous.note, input.note],
  ].filter(([, before, after]) => before !== after)
    .map(([field, before, after]) => ({ field, before, after }));
  if (!changes.length) return previous;

  const updated = await tx.issue.update({
    where: { orgId_id: { orgId, id: previous.id } },
    data: { ...data, revision: { increment: 1 } },
  });
  await tx.audit.create({
    data: { orgId, actorId: userId, issueId: updated.id, target: updated.id, action: "issue.edited", revision: updated.revision, changes },
  });
  return one(ctx, updated.id);
}

export async function post(ctx: Context, id: string, reviewed: number) {
  const { tx, orgId, userId } = ctx;
  await lockIssue(ctx, id);
  const issue = await one(ctx, id);
  if (issue.revision !== reviewed) {
    throw new Problem(409, "Issue has changed. Reopen it before posting.");
  }
  if (issue.postedAt) return issue;
  if (issue.cancelledAt) throw new Problem(409, "Draft is cancelled. Start a new draft.");
  await requireActive(ctx, [issue.warehouseId]);

  await lockStock(ctx, issue.warehouseId, issue.skuId);
  const { timezone } = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  await checkCutoff(ctx, issue.warehouseId, issue.skuId, issue.issued);
  const at = new Date();
  const today = businessDate(at, timezone);
  const effectiveDate = dateKey(issue.issued);
  if (effectiveDate > today) throw new Problem(422, "Issue date is in the future.");

  await checkAvailable(ctx, issue.warehouseId, issue.skuId, issue.quantity, issue.unit, effectiveDate, today);

  await tx.issue.update({ where: { orgId_id: { orgId, id } }, data: { postedAt: at } });
  await tx.movement.create({ data: { issueId: id, quantity: -issue.quantity } });
  await tx.audit.create({
    data: { orgId, actorId: userId, issueId: id, target: id, action: "issue.posted", revision: reviewed, at },
  });
  return one(ctx, id);
}
