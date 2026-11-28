import { label, scoped } from "../../../http";
import * as returns from "../models/returns";
export const history = scoped("view", (ctx, r) =>
  returns.history(ctx, label.parse(r.params.source)),
);
export const authorize = scoped("returnApproval", (ctx, r) =>
  returns.authorize(
    ctx,
    label.parse(r.params.source),
    returns.authorization.parse(r.body),
  ),
);
export const post = scoped("post", (ctx, r) =>
  returns.post(ctx, label.parse(r.params.id), returns.posting.parse(r.body)),
);
export const cancel = scoped("returnApproval", (ctx, r) =>
  returns.cancel(ctx, label.parse(r.params.id), label.parse(r.body?.reason)),
);
