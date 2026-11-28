import { scoped, label } from "../../../http";
import * as orders from "../models/orders";

export const suppliers = scoped("view", orders.suppliers);
export const createSupplier = scoped("catalog", (ctx, req) =>
  orders.createSupplier(ctx, orders.supplier.parse(req.body).name),
);
export const list = scoped("view", orders.list);
export const one = scoped("view", (ctx, req) =>
  orders.one(ctx, label.parse(req.params.id)),
);
export const receiptDates = scoped("view", (ctx,req) => orders.receiptDates(ctx,label.parse(req.params.id)));
export const create = scoped("draft", (ctx, req) =>
  orders.create(ctx, orders.draft.parse(req.body)),
);
export const confirm = scoped("purchaseApproval", (ctx, req) =>
  orders.confirm(ctx, label.parse(req.params.id)),
);
export const cancel = scoped("purchaseApproval", (ctx, req) =>
  orders.cancel(
    ctx,
    label.parse(req.params.id),
    orders.cancellation.parse(req.body),
  ),
);
export const receive = scoped(
  "post",
  (ctx, req) =>
    orders.receive(
      ctx,
      label.parse(req.params.id),
      orders.delivery.parse(req.body),
    ),
  30000,
);

export const submitArrival = scoped("post", (ctx,req)=>
  orders.submitArrival(ctx,label.parse(req.params.id),orders.arrival.parse(req.body)),30000);
export const decideArrival = scoped("purchaseApproval", (ctx,req)=>
  orders.decideArrival(ctx,label.parse(req.params.id),label.parse(req.params.reviewId),orders.decision.parse(req.body)),30000);
