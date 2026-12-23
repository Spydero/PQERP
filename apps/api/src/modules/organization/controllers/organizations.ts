import { accessHistory } from "../models/access-history";
import { z } from "zod";
import type { RequestHandler } from "express";
import { label, scoped } from "../../../http";
import * as staff from "../models/staff";
import * as org from "../models/organizations";
export const list: RequestHandler = async (_, res) => {
  res.json(await org.listOrganizations(res.locals.userId));
};
export const create: RequestHandler = async (req, res) => {
  res
    .status(201)
    .json(
      await org.createOrganization(
        res.locals.userId,
        org.setup.parse(req.body),
      ),
    );
};
export const members = scoped("members", org.members);
export const changeRole = scoped("assignRoles", (ctx, req) =>
  org.changeRole(ctx, label.parse(req.params.id), org.assignableRole.parse(req.body.role)),
);
export const remove = scoped("members", (ctx, req) =>
  org.removeMember(ctx, label.parse(req.params.id)),
);

export const addWarehouse = scoped("warehouses", (ctx, req) =>
  org.addWarehouse(ctx, label.parse(req.body.name)),
);

export const renameWarehouse = scoped("warehouses", (ctx, req) =>
  org.renameWarehouse(ctx, label.parse(req.params.id), org.renameInput.parse(req.body)),
);
export const warehouseRenames = scoped("warehouses", (ctx, req) =>
  org.warehouseRenames(ctx, label.parse(req.params.id)),
);

export const status = scoped("warehouseStatus", (ctx, req) =>
  org.warehouseStatus(ctx, label.parse(req.params.id), z.boolean().parse(req.body.active)),
);

// Public setup runs after origin validation and before session lookup.
export const activateStaff: RequestHandler = async (req, res) => {
  res.set("Cache-Control", "no-store").json(await staff.activate(staff.activation.parse(req.body)));
};
export const createStaff = scoped("members", (ctx, req) => staff.create(ctx, staff.input.parse(req.body)));
export const resetStaff = scoped("members", (ctx, req) => staff.reset(ctx, label.parse(req.params.id)));

export const history = scoped("staffHistory", accessHistory);
