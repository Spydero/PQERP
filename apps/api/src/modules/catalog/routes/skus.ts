import { Router } from "express";
import * as c from "../controllers/skus";
export default Router().get("/skus", c.list).post("/skus", c.create);
