import access from "./access";
import { Router } from "express";
import * as c from "../controllers/organizations";
export default Router().use(access)
  .get("/", c.list)
  .post("/", c.create)
  .post("/warehouses", c.addWarehouse)
  .put("/warehouses/:id/status", c.status)
  .patch("/warehouses/:id", c.renameWarehouse)
  .get("/warehouses/:id/renames", c.warehouseRenames)
  .get("/members", c.members)
  .get("/members/history", c.history)
  .post("/members", c.createStaff)
  .post("/members/:id/setup", c.resetStaff)
  .patch("/members/:id", c.changeRole)
  .delete("/members/:id", c.remove);
