import { scoped, label } from "../../../http";
import * as access from "../models/access";

export const options = scoped("assignRoles", access.options);
export const read = scoped("assignRoles", access.read);
export const save = scoped("assignRoles", (ctx, r) => access.save(ctx, r.body));
export const assign = scoped("assignRoles", (ctx, r) =>
  access.assign(ctx, label.parse(r.params.id), r.body),
);
export const policy = scoped("assignRoles", (ctx, r) =>
  access.policy(ctx, r.body),
);
