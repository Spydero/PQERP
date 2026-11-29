import { Router } from "express";
import { scoped, type Context } from "../../http";
import { inventory, setMinimum } from "./inventory";
import { fulfilment, dispatches } from "./orders";
import { finance, margin } from "./finance";
import { filters, type Filters } from "./table";
import { commerceDemand, commerceAmounts, commerceStock } from "./commerce";

export const reports = Router();
function add(
  module: string,
  names: string[],
  load: (ctx: Context, f: Filters, name: string) => Promise<unknown>,
  valuation = false,
) {
  const router = Router();
  for (const name of names) {
    const path = "/reports/" + name;
    router.get(
      [path, path + "/export", path + "/summary"],
      scoped(
        valuation ? "valuationView" : "view",
        (ctx, r) => load(ctx, filters.parse(r.query), name),
        30000,
      ),
    );
  }
  reports.use("/" + module, router);
}
add("sales", ["commerce-demand"], commerceDemand);
add("finance", ["commerce-amounts"], commerceAmounts);
add("inventory", ["commerce-stock"], commerceStock);
add("inventory", ["position", "below-minimum", "movements"], inventory);
add("sales", ["fulfilment", "needs-stock"], fulfilment);
add("purchasing", ["incoming"], fulfilment);
add("sales", ["first-dispatch"], dispatches);
add("finance", ["cash", "outstanding", "reconciliation"], finance);
add("finance", ["margin"], margin, true);
const settings = Router();
settings.put(
  "/reports/minimum",
  scoped("stockControl", (ctx, r) => setMinimum(ctx, r.body)),
);
settings.get(
  "/reports/minimum/history",
  scoped("view", async ({ orgId, tx }, r) => {
    const f = filters.parse(r.query);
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
  }),
);
reports.use("/inventory", settings);
