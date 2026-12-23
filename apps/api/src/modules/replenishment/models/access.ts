import { type Context, Problem } from "../../../domain";
import { grants } from "../../organization/models/authorization";

export function requirePlanning(ctx: Context, action?: "policy" | "convert") {
  const rights = ["inventory.view", "sales.view", "purchasing.view"];
  if (action === "policy") rights.push("inventory.stockControl");
  if (action === "convert") rights.push("purchasing.draft");
  const { customRights } = ctx;
  const allowed = customRights
    ? rights.every((right) => customRights.includes(right))
    : action !== "policy" || grants[ctx.role].includes("stockControl");
  if (!allowed) throw new Problem(403, "Replenishment access denied.");
}
