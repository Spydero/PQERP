import { scoped, label } from "../../../http";
import { revision } from "../../inventory/models/receipts";
import * as orders from "../models/orders";

export const customers = scoped("view", orders.customers);
export const addCustomer = scoped("catalog", (ctx, r) =>
  orders.addCustomer(ctx, label.parse(r.body?.name)),
);
export const list = scoped("view", orders.list);
export const one = scoped("view", (ctx, r) =>
  orders.one(ctx, label.parse(r.params.id)),
);
export const create = scoped("draft", (ctx, r) =>
  orders.create(ctx, orders.draft.parse(r.body)),
);
const allocation = (confirm: boolean) =>
  scoped(
    "salesApproval",
    (ctx, r) =>
      orders.allocate(
        ctx,
        label.parse(r.params.id),
        confirm,
        revision.parse(r.body?.revision),
      ),
    30000,
  );
export const confirm = allocation(true);
export const allocate = allocation(false);
export const cancel = scoped(
  "salesApproval",
  (ctx, r) =>
    orders.cancel(
      ctx,
      label.parse(r.params.id),
      orders.cancellation.parse(r.body),
    ),
  30000,
);
export const ship = scoped(
  "post",
  (ctx, r) =>
    orders.ship(ctx, label.parse(r.params.id), orders.shipment.parse(r.body)),
  30000,
);
