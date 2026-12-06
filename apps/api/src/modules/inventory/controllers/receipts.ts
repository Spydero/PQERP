import { scoped, label } from "../../../http";
import * as m from "../models/receipts";
import { stockSkus, scope, stock as readStock } from "../models/stock";
export const skus = scoped("view", stockSkus);
export const list = scoped("view", m.list);
export const detail = scoped("view", (ctx, req) =>
  m.one(ctx, label.parse(req.params.id)),
);
export const create = scoped("draft", (ctx, req) =>
  m.save(ctx, m.draft.parse(req.body)),
);
export const edit = scoped("draft", (ctx, req) =>
  m.save(ctx, m.draft.parse(req.body), {
    id: label.parse(req.params.id),
    revision: m.revision.parse(req.body.revision),
  }),
);
export const post = scoped("post", (ctx, req) =>
  m.post(ctx, label.parse(req.params.id), m.revision.parse(req.body.revision)),
);
export const stock = scoped("view", (ctx, req) =>
  readStock(ctx, scope.parse(req.query)),
);
