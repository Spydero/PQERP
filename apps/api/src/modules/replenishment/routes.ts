import { Router } from "express";
import { grants, Problem, scoped, type Context } from "../../http";
import { workspace, settings, convert } from "./models/procurement";
import { savePolicy } from "./models/planning";

export const replenishment = Router();

export function requirePlanning(ctx: Context, action?: "policy" | "convert") {
  const rights = ["inventory.view", "sales.view", "purchasing.view"];
  if (action === "policy") rights.push("inventory.stockControl");
  if (action === "convert") rights.push("purchasing.draft");
  const allowed = ctx.customRights
    ? rights.every((right) => ctx.customRights!.includes(right))
    : action !== "policy" || grants[ctx.role].includes("stockControl");
  if (!allowed) throw new Problem(403, "Replenishment access denied.");
}

// Mount under inventory so scoped checks inventory.view and the existing
// /reports/ GET snapshot isolation covers every source query.
replenishment.get(
  "/reports/replenishment",
  scoped(
    "view",
    async (ctx) => {
      requirePlanning(ctx);
      return workspace(ctx);
    },
    30000,
  ),
);
replenishment.put(
  "/reports/replenishment/policy",
  scoped("view", async (ctx, req) => {
    requirePlanning(ctx, "policy");
    return savePolicy(ctx, req.body);
  }),
);
replenishment.get(
  "/reports/replenishment/history",
  scoped("view", async (ctx) => {
    requirePlanning(ctx);
    return ctx.tx.audit.findMany({
      where: {
        orgId: ctx.orgId,
        action: {
          in: [
            "replenishment.policy",
            "replenishment.purchase",
            "replenishment.preference",
            "replenishment.constraint",
          ],
        },
      },
      select: {
        id: true,
        at: true,
        actor: { select: { name: true } },
        action: true,
        target: true,
        changes: true,
      },
      orderBy: [{ at: "desc" }, { id: "desc" }],
    });
  }),
);

replenishment.put(
  "/reports/replenishment/supplier",
  scoped("view", async (ctx, req) => {
    requirePlanning(ctx, "policy");
    return settings(ctx, req.body);
  }),
);
replenishment.post(
  "/reports/replenishment/drafts",
  scoped(
    "view",
    async (ctx, req) => {
      requirePlanning(ctx, "convert");
      return convert(ctx, req.body);
    },
    30000,
  ),
);
