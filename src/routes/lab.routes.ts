import { Router } from "express";
import * as c from "../controllers/lab.controller";
import { requireApiKey } from "../middleware/requireApiKey";

const router = Router();
router.use(requireApiKey("LAB_API_KEY"));
router.post("/results", c.upsertResults);
router.post("/results/batch", c.upsertResultsBatch);
router.get("/results/:fmpRecordId", c.getResults);
router.get("/pending", c.pending);
router.get("/mappings", c.mappings);

export default router;
