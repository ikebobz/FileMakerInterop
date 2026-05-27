import { Router } from "express";
import * as c from "../controllers/session.controller";

const router = Router();
router.get("/campaign/:eacId", c.listByCampaign);
router.post("/campaign/:eacId", c.create);
router.patch("/:sessionId", c.update);
router.delete("/:sessionId", c.remove);

export default router;