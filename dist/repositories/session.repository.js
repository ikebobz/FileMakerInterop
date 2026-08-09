"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listSessionsByCampaign = listSessionsByCampaign;
exports.createSession = createSession;
exports.updateSession = updateSession;
exports.archiveSession = archiveSession;
const db_1 = require("../config/db");
const crypto_1 = require("crypto");
async function listSessionsByCampaign(eacId) {
    const sql = `
    SELECT *
    FROM hiv_eac_session
    WHERE eac_id = $1
      AND COALESCE(archived, 0) = 0
    ORDER BY eac_session_date ASC, id ASC
  `;
    const { rows } = await db_1.pool.query(sql, [eacId]);
    return rows;
}
async function createSession(client, input) {
    const uuid = (0, crypto_1.randomUUID)();
    const sql = `
    INSERT INTO hiv_eac_session (
      uuid, eac_id, patient_uuid, visit_id, eac_session_date,
      follow_up_date, adherence, referral, comment, status, archived
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10, 0
    )
    RETURNING *
  `;
    const values = [
        uuid,
        input.eacId,
        input.patientUuid,
        input.visitId ?? null,
        input.eacSessionDate,
        input.followUpDate ?? null,
        input.adherence ?? null,
        input.referral ?? null,
        input.comment ?? null,
        input.status ?? "ACTIVE",
    ];
    const { rows } = await client.query(sql, values);
    return rows[0];
}
async function updateSession(sessionId, patch) {
    const sql = `
    UPDATE hiv_eac_session
    SET follow_up_date = COALESCE($2, follow_up_date),
        adherence = COALESCE($3, adherence),
        referral = COALESCE($4, referral),
        comment = COALESCE($5, comment),
        status = COALESCE($6, status),
        archived = COALESCE($7, archived),
        last_modified_date = NOW()
    WHERE uuid = $1
      AND COALESCE(archived, 0) = 0
    RETURNING *
  `;
    const { rows } = await db_1.pool.query(sql, [
        sessionId,
        patch.followUpDate ?? null,
        patch.adherence ?? null,
        patch.referral ?? null,
        patch.comment ?? null,
        patch.status ?? null,
        patch.archived ?? null,
    ]);
    return rows[0] ?? null;
}
async function archiveSession(sessionId) {
    const sql = `
    UPDATE hiv_eac_session
    SET archived = 1,
        status = 'ARCHIVED',
        last_modified_date = NOW()
    WHERE uuid = $1
    RETURNING *
  `;
    const { rows } = await db_1.pool.query(sql, [sessionId]);
    return rows[0] ?? null;
}
