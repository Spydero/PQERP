import { scoped } from "../../../http";
import { workspace, settings, convert } from "../models/procurement";
import { savePolicy } from "../models/planning";
import { requirePlanning } from "../models/access";
import { history } from "../models/history";

export const workspaceView = scoped(
  "view",
  async (ctx) => {
    requirePlanning(ctx);
    return workspace(ctx);
  },
  30000,
);
export const policy = scoped("view", async (ctx, req) => {
  requirePlanning(ctx, "policy");
  return savePolicy(ctx, req.body);
});
export const listHistory = scoped("view", async (ctx) => {
  requirePlanning(ctx);
  return history(ctx);
});
export const supplier = scoped("view", async (ctx, req) => {
  requirePlanning(ctx, "policy");
  return settings(ctx, req.body);
});
export const drafts = scoped(
  "view",
  async (ctx, req) => {
    requirePlanning(ctx, "convert");
    return convert(ctx, req.body);
  },
  30000,
);
