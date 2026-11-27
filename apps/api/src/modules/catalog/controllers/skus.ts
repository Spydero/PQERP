import { scoped } from "../../../http";
import * as model from "../models/skus";
export const list = scoped("view", model.list);
export const create = scoped("catalog", (ctx, req) =>
  model.create(ctx, model.skuInput.parse(req.body)),
);
