import { Router } from "express";
import * as c from "../controllers/enrollment.controller";
import { requireApiKey } from "../middleware/requireApiKey";

const router = Router();
// Same key as the pharmacy route: one key for the FileMaker client
router.post("/check", requireApiKey("PHARMACY_API_KEY"), c.check);

export default router;
