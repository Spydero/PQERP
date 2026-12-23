import express, { Router } from "express";
import * as c from "../controllers/commerce";
import { receive } from "../controllers/webhooks";

export const hooks = Router();
hooks.post(
  "/:id",
  express.raw({
    type: ["application/json", "application/x-www-form-urlencoded"],
    limit: "2mb",
  }),
  receive,
);

export const commerce = Router();
const path = "/intake";
commerce.get(path + "/:id/comparison", c.compare);
commerce.post(path + "/:id/comparison", c.scan);
commerce.get(path + "/:id/read-access", c.read);
commerce.post(path + "/:id/read-access", c.configure);
commerce.get(path, c.list);
commerce.post(path, c.create);
commerce.post(path + "/:id/settings", c.settings);
commerce.post(path + "/:id/mapping", c.mapTarget);
commerce.post(path + "/:id/recover", c.recover);
commerce.post(path + "/:id/orders/:order/action", c.orderAction);
