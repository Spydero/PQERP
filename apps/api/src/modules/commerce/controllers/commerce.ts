import { scoped, label } from "../../../http";
import { comparison } from "../models/comparison";
import * as stores from "../models/connections";

export const compare = scoped("view", (ctx, r) =>
  comparison(ctx, label.parse(r.params.id)),
);
export const scan = scoped("members", (ctx, r) =>
  stores.scan(ctx, label.parse(r.params.id)),
);
export const read = scoped("members", (ctx, r) =>
  stores.read(ctx, label.parse(r.params.id)),
);
export const configure = scoped(
  "members",
  (ctx, r) => stores.configure(ctx, label.parse(r.params.id), r.body),
  30000,
);
export const list = scoped("view", stores.list);
export const create = scoped(
  "members",
  (ctx, r) => stores.create(ctx, r.body),
  15000,
);
export const settings = scoped(
  "members",
  (ctx, r) => stores.settings(ctx, label.parse(r.params.id), r.body),
  15000,
);
export const mapTarget = scoped("draft", (ctx, r) =>
  stores.mapTarget(ctx, label.parse(r.params.id), r.body),
);
export const recover = scoped(
  "draft",
  (ctx, r) => stores.recover(ctx, label.parse(r.params.id), r.body),
  20000,
);
export const orderAction = scoped("draft", (ctx, r) =>
  stores.orderAction(ctx, label.parse(r.params.id), r.params.order, r.body),
);
