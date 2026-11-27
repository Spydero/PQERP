import { label, scoped } from "../../../http";
import * as model from "../models/controls";

export const cancel = (kind: "receipt" | "issue" | "transfer") => scoped("stockControl", (ctx, req) =>
  model.cancel(ctx, kind, label.parse(req.params.id), model.cancellation.parse(req.body)));
export const preview = scoped("stockControl", (ctx, req) => model.preview(ctx, model.selection.parse(req.query)));
export const list = scoped("view", (ctx, req) => model.entries(ctx, model.historyScope.parse(req.query)));
export const post = scoped("stockControl", (ctx, req) => model.postEntry(ctx, model.posting.parse(req.body)));
