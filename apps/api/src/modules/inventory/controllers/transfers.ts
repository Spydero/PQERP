import { label, scoped } from "../../../http";
import { revision } from "../models/receipts";
import * as model from "../models/transfers";

export const list = scoped("view", model.list);
export const detail = scoped("view", (ctx, req) =>
  model.one(ctx, label.parse(req.params.id)),
);
export const create = scoped("draft", (ctx, req) =>
  model.save(ctx, model.draft.parse(req.body)),
);
export const edit = scoped("draft", (ctx, req) =>
  model.save(ctx, model.draft.parse(req.body), {
    id: label.parse(req.params.id),
    revision: revision.parse(req.body.revision),
  }),
);
export const post = scoped("post", (ctx, req) =>
  model.post(ctx, label.parse(req.params.id), revision.parse(req.body.revision)),
);
