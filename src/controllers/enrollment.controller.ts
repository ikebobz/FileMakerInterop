import { Request, Response } from "express";
import * as enrollmentService from "../services/enrollment.service";
import { ValidationError } from "../utils/validation";

/**
 * POST /api/enrollment/check
 * Body: { "hospital_number": "...", "facility_id": 1759 }   (facility_id optional)
 *
 * Always answers with JSON carrying an "ok" flag so FileMaker can parse
 * success and failure the same way.
 */
export async function check(req: Request, res: Response) {
  try {
    const body = req.body ?? {};
    const result = await enrollmentService.checkEnrollmentByHospitalNumber(
      body.hospital_number,
      body.facility_id
    );
    return res.json(result);
  } catch (error: any) {
    if (error instanceof ValidationError) {
      return res.status(400).json({ ok: false, status: "BAD_REQUEST", error: error.message });
    }
    console.error("[ENROLLMENT CHECK ERROR]", error);
    return res.status(500).json({ ok: false, status: "SERVER_ERROR", error: "Database error" });
  }
}
