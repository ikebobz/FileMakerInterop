"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findLatestViralLoad = findLatestViralLoad;
const db_1 = require("../config/db");
async function findLatestViralLoad(patientUuid) {
    const sql = `
    SELECT lr.*
    FROM laboratory_result lr
    WHERE lr.patient_uuid = $1
      AND COALESCE(lr.archived, 0) = 0
    ORDER BY lr.date_created DESC NULLS LAST, lr.id DESC
    LIMIT 1
  `;
    const { rows } = await db_1.pool.query(sql, [patientUuid]);
    return rows[0] ?? null;
}
