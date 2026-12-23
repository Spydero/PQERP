import { Router } from "express";
import * as c from "../controllers/access";

const router = Router();
router.get("/access/role-options", c.options);
router.get("/access", c.read);
router.post("/access/roles", c.save);
router.put("/access/members/:id", c.assign);
router.put("/access/policy", c.policy);
export default router;
