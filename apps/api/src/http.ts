import { PrismaClient, Prisma, type Role } from "@prisma/client";
import type { Request, RequestHandler } from "express";
import { z } from "zod";

export const db = new PrismaClient();
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const label = z.string().trim().min(1).max(160);
export const localDate = z.iso
  .date()
  .transform((value) => new Date(value + "T00:00:00Z"));
export type Context = {
  tx: Prisma.TransactionClient;
  orgId: string;
  userId: string;
  role: Role;
  customRights?: string[];
};
type Permission = "valuationView" | "valuationClose" | "receiptPost" | "reconcile" | "financePost" | "returnApproval" | "salesApproval" | "purchaseApproval" | "staffHistory" | "view" | "catalog" | "draft" | "post" | "members" | "stockControl" | "warehouseStatus" | "assignRoles" | "warehouses";
export const grants: Record<Role, readonly Permission[]> = {
  Owner: ["valuationView","valuationClose","receiptPost","reconcile","financePost","returnApproval","salesApproval","purchaseApproval", "staffHistory", "view", "catalog", "draft", "post", "members", "assignRoles", "stockControl", "warehouseStatus", "warehouses"],
  Admin: ["valuationView","valuationClose","receiptPost","reconcile","financePost","returnApproval","salesApproval","purchaseApproval", "view", "catalog", "draft", "post", "members", "stockControl", "warehouseStatus", "warehouses"],
  Operator: ["view", "catalog", "draft", "post"],
};

export class AfterCommit<T> { constructor(readonly run:()=>Promise<T>) {} }

export function scoped<T>(
  permission: Permission,
  action: (ctx: Context, req: Request) => Promise<T>,
  timeout?: number,
): RequestHandler {
  return async (req, res) => {
    const userId: string = res.locals.userId;
    const orgId = label.parse(req.get("X-Organization"));
    const valuation = permission === "valuationView" || permission === "valuationClose";
    const run = () => db.$transaction(async (tx) => {
      const [member] = await tx.$queryRaw<
        { role: Role; accessRoleId: string | null }[]
      >`SELECT role, "accessRoleId" FROM "Member" WHERE "orgId" = ${orgId} AND "userId" = ${userId} FOR SHARE`;
      const custom = member?.accessRoleId
        ? (await tx.$queryRaw<{rights: string[]}[]>`SELECT rights FROM "AccessRole" WHERE id=${member.accessRoleId} AND "orgId"=${orgId} FOR SHARE`)[0]
        : undefined;
      const module = req.baseUrl.split("/").at(-1);
      const permitted = member?.accessRoleId
        ? (custom?.rights.includes(module + "." + permission) || (permission==="valuationView" && custom?.rights.includes("finance.valuationClose")))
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
      return action({ tx, orgId, userId, role: member.role, customRights: custom?.rights }, req);
    }, { isolationLevel: valuation ? Prisma.TransactionIsolationLevel.Serializable : req.method==="GET" && req.path.startsWith("/reports/") ? Prisma.TransactionIsolationLevel.RepeatableRead : Prisma.TransactionIsolationLevel.ReadCommitted, timeout });
    let result;
    for (let attempt = 0; ; attempt++) {
      try { result = await run(); break; } catch (error) {
        if (!valuation || attempt >= 3 || !(error instanceof Prisma.PrismaClientKnownRequestError) || !["P2034","P2002"].includes(error.code)) throw error;
      }
    }
    res.set("Cache-Control", "no-store").json(result instanceof AfterCommit ? await result.run() : result);
  };
}
