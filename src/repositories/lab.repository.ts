import { pool } from "../config/db";

export async function findLatestViralLoad(patientUuid: string) {
  const sql = `
    SELECT lr.*
    FROM laboratory_result lr
    WHERE lr.patient_uuid = $1
      AND COALESCE(lr.archived, 0) = 0
    ORDER BY lr.date_created DESC NULLS LAST, lr.id DESC
    LIMIT 1
  `;
  const { rows } = await pool.query(sql, [patientUuid]);
  return rows[0] ?? null;
}