import type { PoolClient } from "pg";
import { randomUUID } from "crypto";
import { pool } from "../config/db";
import { TEST_STATUS } from "../config/labMapping";

/**
 * Data access for the FileMaker -> LAMIS lab import.
 * Every write function takes the transaction's client; the service owns BEGIN/COMMIT.
 */

export interface PatientRow {
  id: number;
  uuid: string;
  facility_id: number;
  surname: string | null;
  first_name: string | null;
  date_of_birth: string | null;
  sex: string | null;
}

export interface ImportHeaderRow {
  fmp_record_id: string;
  patient_uuid: string;
  hospital_number: string;
  lab_order_id: number | null;
  specimen_date: string;
  specimen_time: string | null;
  status: string;
  revision: number;
}

export interface ImportItemRow {
  field_key: string;
  lab_test_id: number;
  laboratory_test_id: number;
  laboratory_sample_id: number;
  adopted: boolean;
  result_id: number | null;
  result_reported: string | null;
  result_report: string | null;
  date_result_reported: string | null;
}

export async function lockRecord(client: PoolClient, fmpRecordId: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`fmp-lab:${fmpRecordId}`]);
}

export async function findImportHeader(client: PoolClient, fmpRecordId: string): Promise<ImportHeaderRow | null> {
  const { rows } = await client.query(
    `SELECT fmp_record_id, patient_uuid, hospital_number, lab_order_id::int AS lab_order_id,
            to_char(specimen_date, 'YYYY-MM-DD') AS specimen_date, specimen_time, status, revision
       FROM fmp_lab_import WHERE fmp_record_id = $1`,
    [fmpRecordId]
  );
  return rows[0] ?? null;
}

/** Items already linked to this FileMaker record, with the current (non-archived) result if any. */
export async function findImportItems(client: PoolClient, fmpRecordId: string): Promise<ImportItemRow[]> {
  const { rows } = await client.query(
    `SELECT i.field_key, i.lab_test_id, i.laboratory_test_id::int AS laboratory_test_id,
            i.laboratory_sample_id::int AS laboratory_sample_id, i.adopted,
            r.id::int AS result_id, r.result_reported, r.result_report,
            to_char(r.date_result_reported, 'YYYY-MM-DD') AS date_result_reported
       FROM fmp_lab_import_item i
       LEFT JOIN LATERAL (
            SELECT id, result_reported, result_report, date_result_reported
              FROM laboratory_result
             WHERE test_id = i.laboratory_test_id AND COALESCE(archived, 0) = 0
             ORDER BY id DESC LIMIT 1) r ON TRUE
      WHERE i.fmp_record_id = $1
      ORDER BY i.laboratory_test_id`,
    [fmpRecordId]
  );
  return rows;
}

/** Active patients with this hospital number (case/space-insensitive, as elsewhere in this API). */
export async function findPatientsByHospitalNumber(
  client: PoolClient,
  hospitalNumber: string,
  facilityId: number | null
): Promise<PatientRow[]> {
  const { rows } = await client.query(
    `SELECT id::int AS id, uuid, facility_id::int AS facility_id, surname, first_name,
            to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth, sex
       FROM patient_person
      WHERE UPPER(TRIM(hospital_number)) = UPPER(TRIM($1))
        AND COALESCE(archived, 0) = 0
        AND ($2::bigint IS NULL OR facility_id = $2::bigint)
      ORDER BY id`,
    [hospitalNumber, facilityId]
  );
  return rows;
}

export async function findPatientByUuid(client: PoolClient, uuid: string): Promise<PatientRow | null> {
  const { rows } = await client.query(
    `SELECT id::int AS id, uuid, facility_id::int AS facility_id, surname, first_name,
            to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth, sex
       FROM patient_person WHERE uuid = $1`,
    [uuid]
  );
  return rows[0] ?? null;
}

/** lab_test_id -> labtestgroup_id */
export async function findLabTestGroups(client: PoolClient, labTestIds: number[]): Promise<Map<number, number>> {
  const { rows } = await client.query(
    "SELECT id::int AS id, labtestgroup_id FROM laboratory_labtest WHERE id = ANY($1::bigint[])",
    [labTestIds]
  );
  return new Map(rows.map((r: any) => [r.id, r.labtestgroup_id]));
}

/**
 * A test for this patient + lab test whose sample was collected on that day, has no result yet,
 * and isn't linked to any FileMaker record - i.e. the sample was logged directly in LAMIS.
 */
export async function findAdoptableTest(
  client: PoolClient,
  patientUuid: string,
  labTestId: number,
  specimenDate: string
): Promise<{ laboratory_test_id: number; laboratory_sample_id: number; lab_order_id: number } | null> {
  const { rows } = await client.query(
    `SELECT t.id::int AS laboratory_test_id, s.id::int AS laboratory_sample_id, t.lab_order_id::int AS lab_order_id
       FROM laboratory_test t
       JOIN laboratory_sample s ON s.test_id = t.id AND COALESCE(s.archived, 0) = 0
      WHERE t.patient_uuid = $1
        AND t.lab_test_id = $2
        AND COALESCE(t.archived, 0) = 0
        AND s.date_sample_collected::date = $3::date
        AND NOT EXISTS (SELECT 1 FROM laboratory_result r WHERE r.test_id = t.id AND COALESCE(r.archived, 0) = 0)
        AND NOT EXISTS (SELECT 1 FROM fmp_lab_import_item i WHERE i.laboratory_test_id = t.id)
      ORDER BY t.id DESC
      LIMIT 1
      FOR UPDATE OF t`,
    [patientUuid, labTestId, specimenDate]
  );
  return rows[0] ?? null;
}

export interface WriteContext {
  createdBy: string;
  patient: PatientRow;
}

export async function insertOrder(
  client: PoolClient,
  ctx: WriteContext,
  p: { specimenTs: string; specimenDate: string; userid: string }
): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO laboratory_order
       (uuid, patient_id, visit_id, order_date, ordered_date, patient_uuid, facility_id, userid,
        created_by, date_created, modified_by, date_modified, archived)
     VALUES ($1, $2, 0, $3, $4, $5, $6, $7, $8, LOCALTIMESTAMP, $8, LOCALTIMESTAMP, 0)
     RETURNING id::int AS id`,
    [randomUUID(), ctx.patient.id, p.specimenTs, p.specimenDate, ctx.patient.uuid, ctx.patient.facility_id, p.userid, ctx.createdBy]
  );
  return rows[0].id;
}

export async function insertTest(
  client: PoolClient,
  ctx: WriteContext,
  p: { labOrderId: number; labTestId: number; groupId: number; unit: string | null; status: number;
       viralLoadIndication: number; labNumber: string; clinicalNote: string }
): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO laboratory_test
       (uuid, patient_id, lab_test_id, description, lab_number, lab_test_group_id, unit_measurement,
        lab_test_order_status, viral_load_indication, patient_uuid, facility_id, lab_order_id,
        created_by, date_created, modified_by, date_modified, archived, clinical_note)
     VALUES ($1, $2, $3, '', $4, $5, $6, $7, $8, $9, $10, $11, $12, LOCALTIMESTAMP, $12, LOCALTIMESTAMP, 0, $13)
     RETURNING id::int AS id`,
    [randomUUID(), ctx.patient.id, p.labTestId, p.labNumber, p.groupId, p.unit, p.status, p.viralLoadIndication,
     ctx.patient.uuid, ctx.patient.facility_id, p.labOrderId, ctx.createdBy, p.clinicalNote]
  );
  return rows[0].id;
}

export async function insertSample(
  client: PoolClient,
  ctx: WriteContext,
  p: { testId: number; sampleTypeId: number; specimenTs: string; sampleNumber: string | null;
       collectedBy: string; verifiedBy: string; patientCategory: string }
): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO laboratory_sample
       (uuid, sample_number, sample_type_id, date_sample_collected, comment_sample_collected, sample_collected_by,
        date_sample_verified, comment_sample_verified, sample_verified_by, patient_uuid, facility_id, patient_id,
        test_id, created_by, date_created, modified_by, date_modified, archived, patient_category)
     VALUES ($1, $2, $3, $4, '', $5, $4, 'Imported from FileMaker', $6, $7, $8, $9, $10, $11,
             LOCALTIMESTAMP, $11, LOCALTIMESTAMP, 0, $12)
     RETURNING id::int AS id`,
    [randomUUID(), p.sampleNumber, p.sampleTypeId, p.specimenTs, p.collectedBy, p.verifiedBy,
     ctx.patient.uuid, ctx.patient.facility_id, ctx.patient.id, p.testId, ctx.createdBy, p.patientCategory]
  );
  return rows[0].id;
}

export async function insertResult(
  client: PoolClient,
  ctx: WriteContext,
  p: { testId: number; value: string; report: string; resultDate: string; reportedBy: string }
): Promise<number> {
  const ts = `${p.resultDate} 00:00:00`;
  const { rows } = await client.query(
    `INSERT INTO laboratory_result
       (uuid, date_result_reported, result_reported, result_report, result_reported_by, patient_uuid,
        facility_id, patient_id, test_id, date_result_received, created_by, date_created, modified_by,
        date_modified, archived, checked_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $2, $10, LOCALTIMESTAMP, $10, LOCALTIMESTAMP, 0, '')
     RETURNING id::int AS id`,
    [randomUUID(), ts, p.value, p.report, p.reportedBy, ctx.patient.uuid, ctx.patient.facility_id,
     ctx.patient.id, p.testId, ctx.createdBy]
  );
  return rows[0].id;
}

export async function updateResult(
  client: PoolClient,
  createdBy: string,
  p: { resultId: number; value: string; report: string; resultDate: string; reportedBy: string }
) {
  const ts = `${p.resultDate} 00:00:00`;
  await client.query(
    `UPDATE laboratory_result
        SET result_reported = $2, result_report = $3, date_result_reported = $4, date_result_received = $4,
            result_reported_by = COALESCE(NULLIF($5, ''), result_reported_by),
            modified_by = $6, date_modified = LOCALTIMESTAMP
      WHERE id = $1`,
    [p.resultId, p.value, p.report, ts, p.reportedBy, createdBy]
  );
}

/** Mark a test as resulted (status 5) and record the unit the result is in. */
export async function markTestResulted(client: PoolClient, createdBy: string, testId: number, unit: string | null) {
  await client.query(
    `UPDATE laboratory_test
        SET lab_test_order_status = $2, unit_measurement = COALESCE($3, unit_measurement),
            modified_by = $4, date_modified = LOCALTIMESTAMP
      WHERE id = $1`,
    [testId, TEST_STATUS.RESULT_AVAILABLE, unit, createdBy]
  );
}

/** Specimen date/time corrected in FileMaker: move the order and the samples we created. */
export async function updateSpecimenDate(
  client: PoolClient,
  createdBy: string,
  p: { labOrderId: number | null; sampleIds: number[]; specimenTs: string; specimenDate: string }
) {
  if (p.labOrderId) {
    await client.query(
      `UPDATE laboratory_order SET order_date = $2, ordered_date = $3, modified_by = $4, date_modified = LOCALTIMESTAMP
        WHERE id = $1`,
      [p.labOrderId, p.specimenTs, p.specimenDate, createdBy]
    );
  }
  if (p.sampleIds.length) {
    await client.query(
      `UPDATE laboratory_sample
          SET date_sample_collected = $2, date_sample_verified = $2, modified_by = $3, date_modified = LOCALTIMESTAMP
        WHERE id = ANY($1::bigint[])`,
      [p.sampleIds, p.specimenTs, createdBy]
    );
  }
}

export async function upsertImportHeader(
  client: PoolClient,
  p: { fmpRecordId: string; patientUuid: string; hospitalNumber: string; labOrderId: number | null;
       specimenDate: string; specimenTime: string | null; status: string; payload: unknown; changed: boolean }
) {
  await client.query(
    `INSERT INTO fmp_lab_import
       (fmp_record_id, patient_uuid, hospital_number, lab_order_id, specimen_date, specimen_time, status, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (fmp_record_id) DO UPDATE
        SET lab_order_id = COALESCE(fmp_lab_import.lab_order_id, EXCLUDED.lab_order_id),
            specimen_date = EXCLUDED.specimen_date,
            specimen_time = EXCLUDED.specimen_time,
            status = EXCLUDED.status,
            payload = EXCLUDED.payload,
            revision = fmp_lab_import.revision + CASE WHEN $9 THEN 1 ELSE 0 END,
            updated_at = CASE WHEN $9 THEN now() ELSE fmp_lab_import.updated_at END,
            last_seen_at = now()`,
    [p.fmpRecordId, p.patientUuid, p.hospitalNumber, p.labOrderId, p.specimenDate, p.specimenTime, p.status,
     JSON.stringify(p.payload), p.changed]
  );
}

export async function insertImportItem(
  client: PoolClient,
  p: { fmpRecordId: string; fieldKey: string; labTestId: number; testId: number; sampleId: number; adopted: boolean }
) {
  await client.query(
    `INSERT INTO fmp_lab_import_item
       (fmp_record_id, field_key, lab_test_id, laboratory_test_id, laboratory_sample_id, adopted)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [p.fmpRecordId, p.fieldKey, p.labTestId, p.testId, p.sampleId, p.adopted]
  );
}

export async function touchImportItem(client: PoolClient, fmpRecordId: string, fieldKey: string) {
  await client.query(
    "UPDATE fmp_lab_import_item SET updated_at = now() WHERE fmp_record_id = $1 AND field_key = $2",
    [fmpRecordId, fieldKey]
  );
}

export async function insertResultHistory(
  client: PoolClient,
  p: { fmpRecordId: string; fieldKey: string; resultId: number; oldValue: string | null; newValue: string;
       oldDate: string | null; newDate: string; payloadRevision: number }
) {
  await client.query(
    `INSERT INTO fmp_lab_result_history
       (fmp_record_id, field_key, laboratory_result_id, old_value, new_value, old_result_date, new_result_date, revision)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [p.fmpRecordId, p.fieldKey, p.resultId, p.oldValue, p.newValue, p.oldDate, p.newDate, p.payloadRevision]
  );
}

/** Read-only views (no transaction needed) */

export async function getImportSummary(fmpRecordId: string) {
  const { rows } = await pool.query(
    `SELECT h.fmp_record_id, h.hospital_number, h.patient_uuid, h.lab_order_id::int AS lab_order_id,
            to_char(h.specimen_date, 'YYYY-MM-DD') AS specimen_date, h.status, h.revision,
            h.created_at, h.updated_at, h.last_seen_at,
            COALESCE(json_agg(json_build_object(
              'field', i.field_key, 'lab_test_id', i.lab_test_id, 'laboratory_test_id', i.laboratory_test_id,
              'adopted', i.adopted, 'result', r.result_reported, 'result_date', to_char(r.date_result_reported, 'YYYY-MM-DD'),
              'pending', r.id IS NULL) ORDER BY i.laboratory_test_id) FILTER (WHERE i.field_key IS NOT NULL), '[]') AS items
       FROM fmp_lab_import h
       LEFT JOIN fmp_lab_import_item i ON i.fmp_record_id = h.fmp_record_id
       LEFT JOIN LATERAL (SELECT id, result_reported, date_result_reported FROM laboratory_result
                           WHERE test_id = i.laboratory_test_id AND COALESCE(archived, 0) = 0
                           ORDER BY id DESC LIMIT 1) r ON TRUE
      WHERE h.fmp_record_id = $1
      GROUP BY h.fmp_record_id`,
    [fmpRecordId]
  );
  return rows[0] ?? null;
}

/** Tests ordered through FileMaker that still have no result. */
export async function listPending(minDaysWaiting: number, limit: number) {
  const { rows } = await pool.query(
    `SELECT h.fmp_record_id, h.hospital_number, h.patient_uuid, i.field_key AS field, i.lab_test_id,
            i.laboratory_test_id, to_char(h.specimen_date, 'YYYY-MM-DD') AS specimen_date,
            (CURRENT_DATE - h.specimen_date)::int AS days_waiting
       FROM fmp_lab_import_item i
       JOIN fmp_lab_import h ON h.fmp_record_id = i.fmp_record_id
      WHERE NOT EXISTS (SELECT 1 FROM laboratory_result r WHERE r.test_id = i.laboratory_test_id AND COALESCE(r.archived, 0) = 0)
        AND (CURRENT_DATE - h.specimen_date) >= $1
      ORDER BY h.specimen_date, h.fmp_record_id, i.field_key
      LIMIT $2`,
    [minDaysWaiting, limit]
  );
  return rows;
}
