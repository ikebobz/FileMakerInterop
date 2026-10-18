import { pool } from "../config/db";
import type { JsonRow } from "../types/enrollment.types";

/*
 * Rows come back via to_jsonb() so the API doesn't depend on the exact column
 * list of patient_person / hiv_enrollment, and dates arrive as plain ISO strings
 * (no timezone shifting by the Node driver).
 */

/** Active patient_person rows with this hospital number (case/space-insensitive). */
export async function findPersonsByHospitalNumber(
  hospitalNumber: string,
  facilityId: number | null
): Promise<JsonRow[]> {
  const sql = `
    SELECT to_jsonb(p) AS person
    FROM patient_person p
    WHERE UPPER(TRIM(p.hospital_number)) = UPPER(TRIM($1))
      AND COALESCE(p.archived, 0) = 0
      AND ($2::bigint IS NULL OR p.facility_id = $2::bigint)
    ORDER BY p.uuid
  `;
  const { rows } = await pool.query(sql, [hospitalNumber, facilityId]);
  return rows.map((r) => r.person as JsonRow);
}

/** Active hiv_enrollment rows for any of the given person uuids. */
export async function findEnrollmentsByPersonUuids(personUuids: string[]): Promise<JsonRow[]> {
  if (personUuids.length === 0) return [];
  const sql = `
    SELECT to_jsonb(e) AS enrollment
    FROM hiv_enrollment e
    WHERE e.person_uuid::text = ANY($1::text[])
      AND COALESCE(e.archived, 0) = 0
  `;
  const { rows } = await pool.query(sql, [personUuids]);
  return rows.map((r) => r.enrollment as JsonRow);
}
