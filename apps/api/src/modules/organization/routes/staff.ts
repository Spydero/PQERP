import { Router, type RequestHandler } from "express";
import { activateStaff } from "../controllers/organizations";

// Only the exact setup POST is public. Other methods, including OPTIONS,
// must continue to the existing session check.
export const staffSetup = Router({ caseSensitive: true, strict: true });
const onlyPost: RequestHandler = (req, _res, next) => {
  if (req.method !== "POST") return next("router");
  next();
};
staffSetup.use(onlyPost);
staffSetup.post("/staff/activate", activateStaff);
