import { Prisma, type Role } from "@prisma/client";
import { db, Problem, type Context } from "../../../domain";

export type Permission =
  | "valuationView"
  | "valuationClose"
  | "receiptPost"
  | "reconcile"
  | "financePost"
  | "returnApproval"
  | "salesApproval"
  | "purchaseApproval"
  | "staffHistory"
  | "view"
  | "catalog"
  | "draft"
  | "post"
  | "members"
  | "stockControl"
  | "warehouseStatus"
  | "assignRoles"
  | "warehouses";
export const grants: Record<Role, readonly Permission[]> = {
  Owner: [
    "valuationView",
    "valuationClose",
    "receiptPost",
    "reconcile",
    "financePost",
    "returnApproval",
    "salesApproval",
    "purchaseApproval",
    "staffHistory",
    "view",
    "catalog",
    "draft",
    "post",
    "members",
    "assignRoles",
    "stockControl",
    "warehouseStatus",
    "warehouses",
  ],
  Admin: [
    "valuationView",
    "valuationClose",
    "receiptPost",
    "reconcile",
    "financePost",
    "returnApproval",
    "salesApproval",
    "purchaseApproval",
    "view",
    "catalog",
    "draft",
    "post",
    "members",
    "stockControl",
    "warehouseStatus",
    "warehouses",
  ],
  Operator: ["view", "catalog", "draft", "post"],
};

type Scope = {
  userId: string;
  orgId: string;
  module: string;
  permission: Permission;
  reportSnapshot: boolean;
  timeout?: number;
};

// Lock membership and any custom role in the same transaction as the operation.
async function authorize(
  tx: Prisma.TransactionClient,
  { userId, orgId, module, permission }: Scope,
): Promise<Context> {
  const [member] = await tx.$queryRaw<
    { role: Role; accessRoleId: string | null }[]
  >`SELECT role, "accessRoleId" FROM "Member" WHERE "orgId" = ${orgId} AND "userId" = ${userId} FOR SHARE`;
  const custom = member?.accessRoleId
    ? (
        await tx.$queryRaw<
          { rights: string[] }[]
        >`SELECT rights FROM "AccessRole" WHERE id=${member.accessRoleId} AND "orgId"=${orgId} FOR SHARE`
      )[0]
    : undefined;

  const permitted = member?.accessRoleId
    ? custom?.rights.includes(module + "." + permission) ||
      (permission === "valuationView" &&
        custom?.rights.includes("finance.valuationClose"))
    : member && grants[member.role].includes(permission);
  if (!permitted) {
    console.warn(
      JSON.stringify({
        action: permission,
        outcome: "denied",
        userId,
        orgId,
        at: new Date(),
      }),
    );
    throw new Problem(403, "Access denied for this organization.");
  }

  return { tx, orgId, userId, role: member.role, customRights: custom?.rights };
}

export async function runAuthorized<T>(
  scope: Scope,
  action: (ctx: Context) => Promise<T>,
): Promise<T> {
  const { permission, reportSnapshot, timeout } = scope;
  const valuation =
    permission === "valuationView" || permission === "valuationClose";

  const isolationLevel = valuation
    ? Prisma.TransactionIsolationLevel.Serializable
    : reportSnapshot
      ? Prisma.TransactionIsolationLevel.RepeatableRead
      : Prisma.TransactionIsolationLevel.ReadCommitted;
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => action(await authorize(tx, scope)),
        { isolationLevel, timeout },
      );
    } catch (error) {
      if (
        !valuation ||
        attempt >= 3 ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        !["P2034", "P2002"].includes(error.code)
      )
        throw error;
    }
  }
}
