import { pool } from "../config/db";
import * as labRepo from "../repositories/lab.repository";
import * as eacRepo from "../repositories/eac.repository";
import { randomUUID } from "crypto";
import type { BulkEacEnrollmentRequest } from "../types/eac.types";

type DbClient = { query: typeof pool.query };

type SessionRow = {
  uuid: string;
  visit_id: string;
  eac_id: string;
  person_uuid: string;
  session_date: string;
  status: string;
  exists: boolean;
};

const VIRAL_LOAD_THRESHOLD = 1000;
const FACILITY_ID = 1759;
const AUDIT_USER = "NIMR_ETL";

/** Treat "", whitespace-only, null, undefined as SQL NULL for date columns. */
function toNullableDate(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Map missing/empty rvl to SQL NULL (double precision). Avoids Number("") === 0. */
function toNullableRvl(value: unknown): number | null {
  if (value === undefined || value === null) return null;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "" || trimmed.toLowerCase() === "null") return null;
    const parsed = Number(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }

  if (typeof value === "number") {
    if (Number.isNaN(value) || value === 0) return null;
    return value;
  }

  return null;
}

/** Persist as jsonb object map: {"0":"item1","1":"item2"} */
function toJsonbIndexedObject(value: string[] | string | null | undefined): string {
  if (value == null) return "{}";

  let list: string[] = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        list = parsed.map(String);
      } else {
        list = [value];
      }
    } catch {
      list = [value];
    }
  }

  const indexed = Object.fromEntries(list.map((item, idx) => [String(idx), item]));
  return JSON.stringify(indexed);
}

export async function enrollIfEligible(patientUuid: string, createdBy: string) {
  const latest = await labRepo.findLatestViralLoad(patientUuid);
  if (!latest) throw new Error("No viral load result found");

  const viralLoad = Number(
    latest.resultreported ?? latest.result_reported ?? latest.viral_load ?? latest.value
  );
  if (Number.isNaN(viralLoad)) throw new Error("Unable to read viral load value from latest result");
  if (viralLoad < VIRAL_LOAD_THRESHOLD) {
    return { enrolled: false, reason: "Viral load below threshold", viralLoad };
  }

  const existing = await eacRepo.listCampaignsByPatient(patientUuid);
  if (existing.length > 0) return { enrolled: true, reused: true, campaign: existing[0] };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const campaign = await eacRepo.createCampaign(client, patientUuid, createdBy);
    await client.query("COMMIT");
    return { enrolled: true, reused: false, campaign };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getCampaignDetails(eacId: string) {
  const campaign = await eacRepo.findCampaignById(eacId);
  if (!campaign) return null;
  const { listSessionsByCampaign } = await import("../repositories/session.repository");
  const sessions = await listSessionsByCampaign(eacId);
  return { campaign, sessions };
}




function buildStatus(defs: {
  eac1_date?: string;
  eac2_date?: string;
  eac3_date?: string;
  additional_eac_date?: string;
}) {
  if (defs.additional_eac_date) return "FOURTH EAC COMPLETED";
  if (defs.eac3_date) return "THIRD EAC COMPLETED";
  if (defs.eac2_date) return "SECOND EAC COMPLETED";
  if (defs.eac1_date) return "FIRST EAC COMPLETED";
  throw new Error("At least eac1_date must be provided");
}

async function resolveVisitId(
  client: { query: typeof pool.query },
  hospitalNumber: string
): Promise<string> {
  const visitRes = await client.query(
    `SELECT uuid FROM patient_visit
     WHERE person_uuid IN (
       SELECT uuid FROM patient_person WHERE hospital_number = $1
     )
     LIMIT 1`,
    [hospitalNumber]
  );

  if (visitRes.rowCount === 0) {
    throw new Error("Visit ID not found for supplied hospital_number");
  }

  return visitRes.rows[0].uuid as string;
}

async function findEacByPersonAndVlDate(
  client: DbClient,
  personUuid: string,
  vlDate: string | null
): Promise<string | null> {
  const res = await client.query(
    `SELECT uuid FROM hiv_eac
     WHERE person_uuid = $1
       AND (
         ($2::date IS NULL AND date_of_last_viral_load IS NULL)
         OR date_of_last_viral_load::date = $2::date
       )
     LIMIT 1`,
    [personUuid, vlDate]
  );
  return res.rows[0]?.uuid ?? null;
}

async function upsertEacCampaign(
  client: DbClient,
  personUuid: string,
  visitId: string,
  status: string,
  input: Pick<BulkEacEnrollmentRequest, "rvl" | "rvl_date">
) {
  const rvl = toNullableRvl(input.rvl);
  const rvlDate = toNullableDate(input.rvl_date);
  const existingUuid = await findEacByPersonAndVlDate(client, personUuid, rvlDate);

  if (existingUuid) {
    const updated = await client.query(
      `
      UPDATE hiv_eac
      SET facility_id = $2,
          last_viral_load = $3::double precision,
          visit_id = $4,
          status = $5,
          last_modified_by = $6,
          last_modified_date = NOW()
      WHERE uuid = $1
      RETURNING *
      `,
      [existingUuid, FACILITY_ID, rvl, visitId, status, AUDIT_USER]
    );
    return { row: updated.rows[0], eacUuid: existingUuid as string, updated: true };
  }

  const eacUuid = randomUUID();
  const inserted = await client.query(
    `
    INSERT INTO hiv_eac (
      uuid, person_uuid, facility_id,
      last_viral_load, date_of_last_viral_load,
      created_by, created_date,
      last_modified_by, last_modified_date,
      archived, status, visit_id
    )
    VALUES ($1,$2,$3,$4::double precision,$5,$6,NOW(),$7,NOW(),0,$8,$9)
    RETURNING *
    `,
    [
      eacUuid,
      personUuid,
      FACILITY_ID,
      rvl,
      rvlDate,
      AUDIT_USER,
      AUDIT_USER,
      status,
      visitId,
    ]
  );
  return { row: inserted.rows[0], eacUuid, updated: false };
}

async function findSessionByPersonAndDate(
  client: DbClient,
  personUuid: string,
  sessionDate: string
): Promise<string | null> {
  const res = await client.query(
    `SELECT uuid FROM hiv_eac_session
     WHERE person_uuid = $1
       AND eac_session_date::date = $2::date
     LIMIT 1`,
    [personUuid, sessionDate]
  );
  return res.rows[0]?.uuid ?? null;
}

async function buildSessionRows(
  client: DbClient,
  input: Pick<
    BulkEacEnrollmentRequest,
    "eac1_date" | "eac2_date" | "eac3_date" | "additional_eac_date"
  >,
  eacId: string,
  personUuid: string,
  visitId: string
): Promise<SessionRow[]> {
  const rows: SessionRow[] = [];

  const addRow = async (sessionDate: string | undefined, status: string) => {
    const normalizedDate = toNullableDate(sessionDate);
    if (!normalizedDate) return;
    const existingUuid = await findSessionByPersonAndDate(client, personUuid, normalizedDate);
    rows.push({
      uuid: existingUuid ?? randomUUID(),
      visit_id: visitId,
      eac_id: eacId,
      person_uuid: personUuid,
      session_date: normalizedDate,
      status,
      exists: existingUuid !== null,
    });
  };

  await addRow(input.eac1_date, "FIRST EAC");
  await addRow(input.eac2_date, "SECOND EAC");
  await addRow(input.eac3_date, "THIRD EAC");
  await addRow(input.additional_eac_date, "FOURTH EAC");

  return rows;
}

async function upsertSessionRow(
  client: DbClient,
  session: SessionRow,
  input: Pick<BulkEacEnrollmentRequest, "adherence" | "barrier" | "intervention">
) {
  const barriers = toJsonbIndexedObject(input.barrier);
  const intervention = toJsonbIndexedObject(input.intervention);

  if (session.exists) {
    const updated = await client.query(
      `
      UPDATE hiv_eac_session
      SET visit_id = $2,
          eac_id = $3,
          eac_session_date = $4,
          status = $5,
          adherence = $6,
          barriers = $7::jsonb,
          intervention = $8::jsonb,
          last_modified_by = $9,
          last_modified_date = NOW(),
          facility_id = $10
      WHERE uuid = $1
      RETURNING *
      `,
      [
        session.uuid,
        session.visit_id,
        session.eac_id,
        session.session_date,
        session.status,
        input.adherence,
        barriers,
        intervention,
        AUDIT_USER,
        FACILITY_ID,
      ]
    );
    return { row: updated.rows[0], updated: true };
  }

  const inserted = await client.query(
    `
    INSERT INTO hiv_eac_session (
      uuid, visit_id, eac_id, person_uuid,
      eac_session_date, status,
      adherence, barriers, intervention,
      created_by, created_date,
      last_modified_by, last_modified_date,
      facility_id, archived
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,NOW(),$11,NOW(),$12,0)
    RETURNING *
    `,
    [
      session.uuid,
      session.visit_id,
      session.eac_id,
      session.person_uuid,
      session.session_date,
      session.status,
      input.adherence,
      barriers,
      intervention,
      AUDIT_USER,
      AUDIT_USER,
      FACILITY_ID,
    ]
  );
  return { row: inserted.rows[0], updated: false };
}

function formatResultReported(value: number | string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number") {
    return Number.isNaN(value) ? null : String(value);
  }
  return null;
}

async function updateLaboratoryViralLoadIndication(
  client: DbClient,
  input: Pick<BulkEacEnrollmentRequest, "hospital_number" | "rep_vl_date" | "rep_vl">
): Promise<number> {
  const repVlDate = toNullableDate(input.rep_vl_date ?? null);
  const resultReported = formatResultReported(input.rep_vl);

  if (!repVlDate || !resultReported) {
    return 0;
  }

  const res = await client.query(
    `
    UPDATE laboratory_test
    SET viral_load_indication = 302
    WHERE id IN (
      SELECT lr.test_id
      FROM laboratory_result lr
      INNER JOIN patient_person p ON p.uuid = lr.patient_uuid
      WHERE p.hospital_number = $1
        AND lr.date_result_reported::date = $2::date
        AND lr.result_reported = $3
    )
    `,
    [input.hospital_number, repVlDate, resultReported]
  );

  return res.rowCount ?? 0;
}

export async function bulkEnrollCampaign(input: BulkEacEnrollmentRequest) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const laboratoryTestsUpdated = await updateLaboratoryViralLoadIndication(client, input);

    const personRes = await client.query(
      `SELECT uuid FROM patient_person WHERE hospital_number = $1 LIMIT 1`,
      [input.hospital_number]
    );

    if (personRes.rowCount === 0) {
      throw new Error("Patient not found for supplied hospital_number");
    }

    const personUuid = personRes.rows[0].uuid as string;
    const status = buildStatus(input);
    const visit_id = await resolveVisitId(client, input.hospital_number);

    const eacResult = await upsertEacCampaign(client, personUuid, visit_id, status, input);

    const sessions = await buildSessionRows(
      client,
      input,
      eacResult.eacUuid,
      personUuid,
      visit_id
    );

    let sessionsCreated = 0;
    let sessionsUpdated = 0;
    const sessionRows = [];

    for (const s of sessions) {
      const result = await upsertSessionRow(client, s, input);
      sessionRows.push(result.row);
      if (result.updated) sessionsUpdated += 1;
      else sessionsCreated += 1;
    }

    await client.query("COMMIT");

    return {
      laboratoryTestsUpdated,
      campaign: eacResult.row,
      campaignUpdated: eacResult.updated,
      sessions: sessionRows,
      sessionsCreated,
      sessionsUpdated,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}