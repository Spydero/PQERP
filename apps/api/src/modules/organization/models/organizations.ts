import { z } from "zod";
import { db, label, Problem, type Context } from "../../../domain";
export const setup = z.object({
  name: label,
  warehouse: label,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (value) => Intl.supportedValuesOf("currency").includes(value),
      "Choose an ISO currency code.",
    ),
  timezone: label.refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Unknown business time zone."),
});
export async function createOrganization(
  userId: string,
  input: z.infer<typeof setup>,
) {
  if ((await db.user.findUniqueOrThrow({ where: { id: userId } })).staffCode) throw new Problem(403, "Staff logins belong to their assigned organization.");
  return db.organization.create({
    data: {
      name: input.name,
      currency: input.currency,
      timezone: input.timezone,
      members: { create: { userId, role: "Owner" } },
      warehouses: { create: { name: input.warehouse } },
    },
  });
}
export function listOrganizations(userId: string) {
  return db.member.findMany({
    where: { userId },
    include: { accessRole: true, organization: { include: { warehouses: { orderBy: { id: "asc" } } } } },
    orderBy: { orgId: "asc" },
  });
}
export function members({ tx, orgId }: Context) {
  return tx.member.findMany({
    where: { orgId },
    include: { accessRole: true, user: { select: { name: true, email: true, staffCode: true } } },
  });
}
export const assignableRole = z.enum(["Operator", "Admin"]);
type AssignableRole = z.infer<typeof assignableRole>;

async function lockAssignedMember({ tx, orgId }: Context, target: string) {
  const [member] = await tx.$queryRaw<{ role: AssignableRole; accessRoleId: string | null }[]>
    `SELECT role, "accessRoleId" FROM "Member" WHERE "orgId" = ${orgId} AND "userId" = ${target} AND role IN ('Operator','Admin') FOR UPDATE`;
  if (!member) throw new Problem(404, "No editable membership found.");
  return member;
}

export async function assignedName({tx, orgId}: Context, member: {role:string; accessRoleId:string|null}) {
  if (!member.accessRoleId) return member.role;
  const role = await tx.accessRole.findUniqueOrThrow({
    where: {orgId_id: {orgId, id: member.accessRoleId}}, select: {name:true},
  });
  return role.name;
}

export async function changeRole(ctx: Context, target: string, role: AssignableRole) {
  const { tx, orgId, userId } = ctx;
  const previous = await lockAssignedMember(ctx, target);
  if (!previous.accessRoleId && previous.role === role) return previous;
  const updated = await tx.member.update({
    where: { orgId_userId: { orgId, userId: target } }, data: { role, accessRoleId:null },
  });
  await tx.audit.create({
    data: { orgId, actorId: userId, target, action: "member.role_changed",
      changes: [{ field: "Role", before: await assignedName(ctx, previous), after: role, ...(previous.accessRoleId ? { previousId: previous.accessRoleId } : {}) }] },
  });
  return updated;
}

export async function removeMember(ctx: Context, target: string) {
  const { tx, orgId, userId } = ctx;
  const member = await lockAssignedMember(ctx, target);
  if (ctx.role === "Admin" && (member.role !== "Operator" || member.accessRoleId)) throw new Problem(403, "Admins may only remove Operator access.");
  await tx.member.delete({ where: { orgId_userId: { orgId, userId: target } } });
  if ((await tx.user.findUniqueOrThrow({ where: { id: target } })).staffCode) {
    await tx.user.update({ where: { id: target }, data: { setupDigest: null, setupExpiresAt: null } });
    await tx.account.deleteMany({ where: { userId: target, providerId: "credential" } });
    await tx.session.deleteMany({ where: { userId: target } });
  }
  return tx.audit.create({
    data: { orgId, actorId: userId, action: member.role.toLowerCase() + ".removed", target,
      ...(member.accessRoleId ? {changes: [{field:"Role", before:await assignedName(ctx, member), previousId:member.accessRoleId, after:""}]} : {}) },
  });
}

export async function addWarehouse({ tx, orgId, userId }: Context, name: string) {
  const warehouse = await tx.warehouse.create({ data: { orgId, name } });
  await tx.audit.create({
    data: { orgId, actorId: userId, target: warehouse.id, action: "warehouse.created" },
  });
  return warehouse;
}

export const renameInput = z.object({ name: label, previousName: label });

export async function renameWarehouse(
  { tx, orgId, userId }: Context, id: string, input: z.infer<typeof renameInput>,
) {
  const [warehouse] = await tx.$queryRaw<{ id: string; name: string }[]>
    `SELECT id, name FROM "Warehouse" WHERE "orgId" = ${orgId} AND id = ${id} FOR UPDATE`;
  if (!warehouse) throw new Problem(404, "Warehouse not found.");
  if (warehouse.name === input.name) return warehouse;
  if (warehouse.name !== input.previousName)
    throw new Problem(409, "The name changed. Reopen Manage warehouse to review it.");
  const updated = await tx.warehouse.update({
    where: { orgId_id: { orgId, id } }, data: { name: input.name },
  });
  await tx.audit.create({
    data: { orgId, actorId: userId, target: id, action: "warehouse.renamed",
      changes: [{ field: "Name", before: warehouse.name, after: updated.name }] },
  });
  return updated;
}

export async function warehouseRenames({ tx, orgId }: Context, id: string) {
  await tx.warehouse.findUniqueOrThrow({ where: { orgId_id: { orgId, id } } });
  return tx.audit.findMany({
    where: { orgId, target: id, action: "warehouse.renamed" },
    select: { id: true, changes: true, at: true, actor: { select: { name: true } } },
    orderBy: [{ at: "desc" }, { id: "desc" }],
  });
}

export async function warehouseStatus(ctx: Context, id: string, active: boolean) {
  const { tx, orgId, userId } = ctx;
  await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${orgId} FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Warehouse" WHERE id = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
  const where = { orgId_id: { orgId, id } };
  const warehouse = await tx.warehouse.findUniqueOrThrow({ where });
  if (warehouse.active === active) return warehouse;
  if (!active) {
    if (await tx.warehouse.count({ where: { orgId, active: true } }) <= 1)
      throw new Problem(409, "Keep at least one active warehouse.");
    const open = await tx.$queryRaw<{id:string}[]>`SELECT o.id FROM "PurchaseOrder" o JOIN "PurchaseLine" l ON l."orderId"=o.id
      WHERE o."orgId"=${orgId} AND o."warehouseId"=${id} AND l.ordered-l.cancelled>l.received LIMIT 1`;
    if (open.length) throw new Problem(409,"Receive or cancel outstanding purchase order quantities first.");
    const openSales = await tx.$queryRaw<{id:string}[]>`SELECT o.id FROM "SalesOrder" o JOIN "SalesLine" l ON l."orderId"=o.id
      WHERE o."orgId"=${orgId} AND o."warehouseId"=${id} AND l.ordered-l.cancelled>l.shipped LIMIT 1`;
    if (openSales.length) throw new Problem(409,"Ship or cancel outstanding sales order quantities first.");
    if (await tx.arrivalReview.count({where:{orgId,order:{warehouseId:id},decision:null}}))
      throw new Problem(409,"Resolve pending post-count arrivals first.");
    if(await tx.goodsReturn.count({where:{orgId,warehouseId:id,status:"AUTHORIZED"}}))
      throw new Problem(409,"Resolve authorized returns before deactivating this warehouse.");
    const draft = { orgId, postedAt: null, cancelledAt: null };
    if (await tx.receipt.count({ where: { ...draft, warehouseId: id } }) ||
        await tx.issue.count({ where: { ...draft, warehouseId: id } }) ||
        await tx.transfer.count({ where: { ...draft, OR: [{ sourceId: id }, { destinationId: id }] } }))
      throw new Problem(409, "Post or cancel the open stock drafts for this warehouse first.");
    const rows = await tx.$queryRaw<{ code: string; balance: bigint }[]>`
      SELECT s.code, SUM(m.quantity) AS balance FROM "Movement" m
      LEFT JOIN "Receipt" r ON r.id=m."receiptId"
      LEFT JOIN "Issue" i ON i.id=m."issueId"
      LEFT JOIN "Transfer" t ON t.id=m."transferId"
      LEFT JOIN "StockEntry" e ON e.id=m."entryId"
      JOIN "Sku" s ON s.id=COALESCE(r."skuId",i."skuId",t."skuId",e."skuId")
      WHERE s."orgId"=${orgId} AND COALESCE(m."warehouseId",r."warehouseId",i."warehouseId",
        CASE WHEN m.quantity < 0 THEN t."sourceId" ELSE t."destinationId" END)=${id}
      GROUP BY s.id,s.code HAVING SUM(m.quantity) <> 0 ORDER BY s.code LIMIT 1`;
    if (rows.length) throw new Problem(409, `Move the remaining ${rows[0].balance} units of ${rows[0].code} before deactivating ${warehouse.name}.`);
  }
  const updated = await tx.warehouse.update({ where, data: { active } });
  await tx.audit.create({ data: { orgId, actorId: userId, target: id,
    action: active ? "warehouse.reactivated" : "warehouse.deactivated" } });
  return updated;
}
