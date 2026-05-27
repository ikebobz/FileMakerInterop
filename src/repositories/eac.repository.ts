import { pool } from "../config/db";
import { randomUUID } from "crypto";

export async function findCampaignById(eacId: string) {
  const sql = `SELECT * FROM hiv_eac WHERE eac_id = $1 AND COALESCE(archived, 0) = 0 LIMIT 1`;
  const { rows } = await pool.query(sql, [eacId]);
  return rows[0] ?? null;
}

export async function listCampaignsByPatient(patientUuid: string) {
  const sql = `
    SELECT *
    FROM hiv_eac
    WHERE patient_uuid = $1
      AND COALESCE(archived, 0) = 0
    ORDER BY created_date DESC NULLS LAST, id DESC
  `;
  const { rows } = await pool.query(sql, [patientUuid]);
  return rows;
}

export async function createCampaign(client: any, patientUuid: string, createdBy: string) {
  const eacId = randomUUID();
  const sql = `
    INSERT INTO hiv_eac (eac_id, patient_uuid, created_by, created_date, archived, status)
    VALUES ($1, $2, $3, NOW(), 0, 'ACTIVE')
    RETURNING *
  `;
  const { rows } = await client.query(sql, [eacId, patientUuid, createdBy]);
  return rows[0];
}

export async function updateCampaign(eacId: string, patch: { status?: string; modifiedBy?: string }) {
  const sql = `
    UPDATE hiv_eac
    SET status = COALESCE($2, status),
        modified_by = COALESCE($3, modified_by),
        date_modified = NOW()
    WHERE eac_id = $1
      AND COALESCE(archived, 0) = 0
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [eacId, patch.status ?? null, patch.modifiedBy ?? null]);
  return rows[0] ?? null;
}

export async function archiveCampaign(eacId: string, modifiedBy: string) {
  const sql = `
    UPDATE hiv_eac
    SET archived = 1,
        modified_by = $2,
        date_modified = NOW(),
        status = 'ARCHIVED'
    WHERE eac_id = $1
    RETURNING *
  `;
  const { rows } = await pool.query(sql, [eacId, modifiedBy]);
  return rows[0] ?? null;
}