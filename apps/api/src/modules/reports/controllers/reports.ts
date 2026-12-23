import { scoped, type Context } from "../../../http";
import { inventory as inventoryReport, setMinimum } from "../models/inventory";
import { fulfilment, dispatches } from "../models/orders";
import { finance, margin } from "../models/finance";
import { filters, type Filters } from "../models/table";
import {
  commerceDemand,
  commerceAmounts,
  commerceStock,
} from "../models/commerce";
import { minimumHistory } from "../models/minimum-history";

function report(
  load: (ctx: Context, f: Filters, name: string) => Promise<unknown>,
  valuation = false,
) {
  return (name: string) =>
    scoped(
      valuation ? "valuationView" : "view",
      (ctx, r) => load(ctx, filters.parse(r.query), name),
      30000,
    );
}
export const commerceDemandView = report(commerceDemand);
export const commerceAmountsView = report(commerceAmounts);
export const commerceStockView = report(commerceStock);
export const inventoryView = report(inventoryReport);
export const fulfilmentView = report(fulfilment);
export const dispatchesView = report(dispatches);
export const financeView = report(finance);
export const marginView = report(margin, true);
export const minimum = scoped("stockControl", (ctx, r) =>
  setMinimum(ctx, r.body),
);
export const history = scoped("view", (ctx, r) =>
  minimumHistory(ctx, filters.parse(r.query)),
);
