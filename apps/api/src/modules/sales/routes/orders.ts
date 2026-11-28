import { Router } from "express";
import * as orders from "../controllers/orders";

const router = Router();
router.get("/customers", orders.customers);
router.post("/customers", orders.addCustomer);
router.get("/orders", orders.list);
router.get("/orders/:id", orders.one);
router.post("/orders", orders.create);
router.post("/orders/:id/confirm", orders.confirm);
router.post("/orders/:id/allocate", orders.allocate);
router.post("/orders/:id/cancel", orders.cancel);
router.post("/orders/:id/shipments", orders.ship);
export default router;
