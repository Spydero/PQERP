import { grants } from "./authorization";
import { type Context, label, Problem } from "../../../domain";
import { z } from "zod";
import { audit, lock } from "../../finance/models/ledger";
import {
  assignedName,
  members,
  changeRole,
  assignableRole,
} from "./organizations";
import { roleRights } from "./rights";

const definition = z.object({
  name: label.refine(
    (n) => !["owner", "admin", "operator"].includes(n.toLowerCase()),
    "Choose a distinct role name.",
  ),
  rights: z.array(
    z
      .string()
      .refine((k) => Object.hasOwn(roleRights, k), "Unknown permission."),
  ),
  revision: z.number().int().nonnegative(),
});

export function options(ctx: Context) {
  return ctx.tx.accessRole.findMany({
    where: { orgId: ctx.orgId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function read(ctx: Context) {
  return {
    rights: roleRights,
    roles: await ctx.tx.accessRole.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { name: "asc" },
    }),
    history: await ctx.tx.audit.findMany({
      where: {
        orgId: ctx.orgId,
        OR: [
          { action: { startsWith: "finance.access." } },
          { action: "member.role_changed" },
        ],
      },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      select: {
        id: true,
        action: true,
        at: true,
        changes: true,
        actor: { select: { name: true } },
      },
    }),
    members: await members(ctx),
    presets: Object.fromEntries(
      Object.entries(grants).map(([name, permissions]) => [
        name,
        Object.keys(roleRights).filter((key) =>
          permissions.some((p) => p === key.split(".")[1]),
        ),
      ]),
    ),
    policy: await ctx.tx.organization.findUniqueOrThrow({
      where: { id: ctx.orgId },
      select: { allowSoleOwner: true, transferReviewAmount: true },
    }),
  };
}

export async function save(ctx: Context, body: { id?: unknown }) {
  const { name, rights, revision } = definition.parse(body);
  await lock(ctx);
  const id = label.optional().parse(body.id);
  const where = { orgId: ctx.orgId, id };
  const before = id
    ? await ctx.tx.accessRole.findFirstOrThrow({ where })
    : null;
  if (revision !== (before?.revision ?? 0))
    throw new Problem(409, "Role changed. Reopen the editor.");
  for (const key of rights) {
    const area = key.split(".")[0];
    if (!rights.includes(area + ".view"))
      throw new Problem(
        422,
        "Select view access for " + area + " to enable its actions.",
      );
  }
  const data = { name, rights: [...new Set(rights)].sort() };
  const after = before
    ? await ctx.tx.accessRole.update({
        where: { id: before.id },
        data: { ...data, revision: { increment: 1 } },
      })
    : await ctx.tx.accessRole.create({ data: { ...data, orgId: ctx.orgId } });
  await audit(ctx, after.id, "access.role.saved", { before, after });
  return after;
}

export async function assign(
  ctx: Context,
  userId: string,
  body: { role?: unknown; accessRoleId?: unknown },
) {
  const orgId = ctx.orgId;
  const [member] = await ctx.tx.$queryRaw<
    { role: string; accessRoleId: string | null }[]
  >`SELECT role,"accessRoleId" FROM "Member" WHERE "orgId"=${orgId} AND "userId"=${userId} FOR UPDATE`;
  if (!member || member.role === "Owner")
    throw new Problem(403, "Select an editable staff membership.");
  if (body.role)
    return changeRole(ctx, userId, assignableRole.parse(body.role));
  const role = await ctx.tx.accessRole.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: label.parse(body.accessRoleId) } },
  });
  const after = await ctx.tx.member.update({
    where: { orgId_userId: { orgId, userId } },
    data: { role: "Operator", accessRoleId: role.id },
  });
  await audit(ctx, userId, "access.member.assigned", {
    before: { ...member, name: await assignedName(ctx, member) },
    after: { role: role.name, accessRoleId: role.id },
  });
  return after;
}

export async function policy(ctx: Context, body: unknown) {
  const data = z
    .object({
      allowSoleOwner: z.boolean(),
      transferReviewAmount: z
        .string()
        .regex(/^\d{1,16}(\.\d{1,2})?$/)
        .refine((v) => Number(v) > 0)
        .nullable(),
    })
    .parse(body);
  await lock(ctx);
  const where = { id: ctx.orgId },
    select = { allowSoleOwner: true, transferReviewAmount: true };
  const before = await ctx.tx.organization.findUniqueOrThrow({
    where,
    select,
  });
  const after = await ctx.tx.organization.update({ where, data, select });
  await audit(ctx, ctx.orgId, "access.policy.saved", { before, after });
  return after;
}
