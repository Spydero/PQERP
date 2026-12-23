import { Router } from "express";
import * as c from "../controllers/replenishment";

export const replenishment = Router();
// Mount under inventory so scoped checks inventory.view and the existing
// /reports/ GET snapshot isolation covers every source query.
replenishment.get("/reports/replenishment", c.workspaceView);
replenishment.put("/reports/replenishment/policy", c.policy);
replenishment.get("/reports/replenishment/history", c.listHistory);
replenishment.put("/reports/replenishment/supplier", c.supplier);
replenishment.post("/reports/replenishment/drafts", c.drafts);
