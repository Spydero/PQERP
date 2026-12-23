import { Router } from "express";
import * as c from "../controllers/reports";

export const reports = Router();

function add(
  module: string,
  names: string[],
  action: (name: string) => import("express").RequestHandler,
) {
  const router = Router();
  for (const name of names) {
    const path = "/reports/" + name;
    router.get([path, path + "/export", path + "/summary"], action(name));
  }
  reports.use("/" + module, router);
}
add("sales", ["commerce-demand"], c.commerceDemandView);
add("finance", ["commerce-amounts"], c.commerceAmountsView);
add("inventory", ["commerce-stock"], c.commerceStockView);
add("inventory", ["position", "below-minimum", "movements"], c.inventoryView);
add("sales", ["fulfilment", "needs-stock"], c.fulfilmentView);
add("purchasing", ["incoming"], c.fulfilmentView);
add("sales", ["first-dispatch"], c.dispatchesView);
add("finance", ["cash", "outstanding", "reconciliation"], c.financeView);
add("finance", ["margin"], c.marginView);
const settings = Router();
settings.put("/reports/minimum", c.minimum);
settings.get("/reports/minimum/history", c.history);
reports.use("/inventory", settings);
