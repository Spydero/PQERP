import { Router } from "express";
import * as c from "../controllers/receipts";
import * as issues from "../controllers/issues";
import * as transfers from "../controllers/transfers";
import * as control from "../controllers/controls";
export default Router()
  .get("/skus", c.skus)
  .get("/entries", control.list)
  .get("/entries/preview", control.preview)
  .post("/entries", control.post)
  .post("/receipts/:id/cancel", control.cancel("receipt"))
  .post("/issues/:id/cancel", control.cancel("issue"))
  .post("/transfers/:id/cancel", control.cancel("transfer"))
  .get("/issues", issues.list)
  .post("/issues", issues.create)
  .get("/issues/:id", issues.detail)
  .put("/issues/:id", issues.edit)
  .post("/issues/:id/post", issues.post)
  .get("/transfers", transfers.list)
  .post("/transfers", transfers.create)
  .get("/transfers/:id", transfers.detail)
  .put("/transfers/:id", transfers.edit)
  .post("/transfers/:id/post", transfers.post)
  .get("/receipts", c.list)
  .post("/receipts", c.create)
  .get("/receipts/:id", c.detail)
  .put("/receipts/:id", c.edit)
  .post("/receipts/:id/post", c.post)
  .get("/stock", c.stock);
