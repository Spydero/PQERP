import { Router } from "express";
import * as returns from "../controllers/returns";
const router = Router();
router.get("/sources/:source", returns.history);
router.post("/sources/:source", returns.authorize);
router.post("/:id/post", returns.post);
router.post("/:id/cancel", returns.cancel);
export default router;
