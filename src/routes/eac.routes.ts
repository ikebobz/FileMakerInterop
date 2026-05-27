import { Router } from "express";
import * as c from "../controllers/eac.controller";

const router = Router();
router.post("/enroll/:patientUuid", c.enroll);
router.get("/:eacId", c.getById);
router.get("/patient/:patientUuid", c.listByPatient);
router.patch("/:eacId", c.update);
router.delete("/:eacId", c.remove);
router.post("/bulk-enroll", c.bulkEnroll);

export default router;