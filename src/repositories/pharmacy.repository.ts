import { pool } from "../config/db";
import type { PharmacyUuidSummary } from "../types/pharmacy.types";

/**
 * Every active patient_person uuid with this hospital number, plus how many
 * active hiv_art_pharmacy rows each one has. Ordered so the uuid with the most
 * pharmacy records comes first.
 *
 * Matching ignores case and surrounding spaces. If facilityId is null, all
 * facilities are searched.
 */
export async function findPharmacySummaryByHospitalNumber(
  hospitalNumber: string,
  facilityId: number | null
): Promise<PharmacyUuidSummary[]> {
  const sql = `
    SELECT p.uuid                                  AS person_uuid,
           COUNT(ph.person_uuid)::int              AS pharmacy_count,
           to_char(MAX(ph.visit_date), 'YYYY-MM-DD') AS last_pharmacy_visit
    FROM patient_person p
    LEFT JOIN hiv_art_pharmacy ph
           ON ph.person_uuid = p.uuid
          AND COALESCE(ph.archived, 0) = 0
    WHERE UPPER(TRIM(p.hospital_number)) = UPPER(TRIM($1))
      AND COALESCE(p.archived, 0) = 0
      AND ($2::bigint IS NULL OR p.facility_id = $2::bigint)
    GROUP BY p.uuid
    ORDER BY COUNT(ph.person_uuid) DESC, p.uuid
  `;
  const { rows } = await pool.query(sql, [hospitalNumber, facilityId]);
  return rows;
}
