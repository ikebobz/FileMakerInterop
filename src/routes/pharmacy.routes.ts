import { Router } from "express";
import * as c from "../controllers/pharmacy.controller";
import { requireApiKey } from "../middleware/requireApiKey";

const router = Router();
router.post("/check", requireApiKey("PHARMACY_API_KEY"), c.check);

export default router;
