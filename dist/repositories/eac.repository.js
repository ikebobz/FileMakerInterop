"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findCampaignById = findCampaignById;
exports.listCampaignsByPatient = listCampaignsByPatient;
exports.createCampaign = createCampaign;
exports.updateCampaign = updateCampaign;
exports.archiveCampaign = archiveCampaign;
const db_1 = require("../config/db");
const crypto_1 = require("crypto");
async function findCampaignById(eacId) {
    const sql = `SELECT * FROM hiv_eac WHERE eac_id = $1 AND COALESCE(archived, 0) = 0 LIMIT 1`;
    const { rows } = await db_1.pool.query(sql, [eacId]);
    return rows[0] ?? null;
}
async function listCampaignsByPatient(patientUuid) {
    const sql = `
    SELECT *
    FROM hiv_eac
    WHERE patient_uuid = $1
      AND COALESCE(archived, 0) = 0
    ORDER BY created_date DESC NULLS LAST, id DESC
  `;
    const { rows } = await db_1.pool.query(sql, [patientUuid]);
    return rows;
}
async function createCampaign(client, patientUuid, createdBy) {
    const eacId = (0, crypto_1.randomUUID)();
    const sql = `
    INSERT INTO hiv_eac (eac_id, patient_uuid, created_by, created_date, archived, status)
    VALUES ($1, $2, $3, NOW(), 0, 'ACTIVE')
    RETURNING *
  `;
    const { rows } = await client.query(sql, [eacId, patientUuid, createdBy]);
    return rows[0];
}
async function updateCampaign(eacId, patch) {
    const sql = `
    UPDATE hiv_eac
    SET status = COALESCE($2, status),
        modified_by = COALESCE($3, modified_by),
        date_modified = NOW()
    WHERE eac_id = $1
      AND COALESCE(archived, 0) = 0
    RETURNING *
  `;
    const { rows } = await db_1.pool.query(sql, [eacId, patch.status ?? null, patch.modifiedBy ?? null]);
    return rows[0] ?? null;
}
async function archiveCampaign(eacId, modifiedBy) {
    const sql = `
    UPDATE hiv_eac
    SET archived = 1,
        modified_by = $2,
        date_modified = NOW(),
        status = 'ARCHIVED'
    WHERE eac_id = $1
    RETURNING *
  `;
    const { rows } = await db_1.pool.query(sql, [eacId, modifiedBy]);
    return rows[0] ?? null;
}
