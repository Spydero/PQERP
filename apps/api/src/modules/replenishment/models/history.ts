import type { Context } from "../../../domain";

export function history(ctx: Context) {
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
}
