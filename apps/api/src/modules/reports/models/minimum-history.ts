import type { Context } from "../../../domain";
import type { Filters } from "./table";

export function minimumHistory({ orgId, tx }: Context, f: Filters) {
  return tx.audit.findMany({
    where: {
      orgId,
      action: "inventory.minimum",
      target: f.skuId,
      changes: f.warehouseId
        ? { path: ["warehouseId"], equals: f.warehouseId }
        : undefined,
    },
    select: { at: true, actor: { select: { name: true } }, changes: true },
    orderBy: { at: "desc" },
  });
}
