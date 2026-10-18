import { pool } from "../config/db";
import { LAB_TESTS_BY_KEY, TEST_STATUS, VIRAL_LOAD_INDICATION } from "../config/labMapping";
import * as repo from "../repositories/labImport.repository";
import type { ImportItemRow, PatientRow, WriteContext } from "../repositories/labImport.repository";
import {
  LabError,
  LabFormRequest,
  LabFormStatus,
  LabImportResult,
  LabItemOutcome,
  ValidatedLabForm,
} from "../types/lab.types";
import { validateLabForm } from "../utils/labNormalize";

const settings = () => ({
  createdBy: process.env.LAB_CREATED_BY || "fmp-import",
  patientCategory: process.env.LAB_PATIENT_CATEGORY || "NON-PEP",
  convertUnits: (process.env.LAB_CONVERT_UNITS || "true").toLowerCase() !== "false",
  adoptExisting: (process.env.LAB_ADOPT_EXISTING_SAMPLES || "true").toLowerCase() !== "false",
});

class DryRunRollback extends Error {}

const describe = (p: PatientRow) => ({
  patient_uuid: p.uuid, surname: p.surname, first_name: p.first_name, date_of_birth: p.date_of_birth, sex: p.sex,
});

async function resolvePatient(client: any, f: ValidatedLabForm): Promise<PatientRow> {
  const rows = await repo.findPatientsByHospitalNumber(client, f.hospitalNumber, f.facilityId);
  if (!rows.length) {
    throw new LabError(404, "PATIENT_NOT_FOUND", `No active patient with hospital_number "${f.hospitalNumber}"`);
  }
  let candidates = rows;
  if (f.patientUuid) candidates = candidates.filter((p) => p.uuid === f.patientUuid);
  if (f.dateOfBirth) candidates = candidates.filter((p) => p.date_of_birth === f.dateOfBirth);
  if (candidates.length === 0) {
    throw new LabError(409, "PATIENT_MISMATCH",
      `hospital_number "${f.hospitalNumber}" exists but not with the patient_uuid/date_of_birth sent`, rows.map(describe));
  }
  if (candidates.length > 1) {
    throw new LabError(409, "PATIENT_AMBIGUOUS",
      `${candidates.length} patients share hospital_number "${f.hospitalNumber}"; send date_of_birth or patient_uuid`,
      candidates.map(describe));
  }
  return candidates[0];
}

/**
 * Record a FileMaker lab form in LAMIS. Safe to call repeatedly for the same fmp_record_id:
 *
 *  - first push (sample collected, no results yet): creates the order and, per ordered test,
 *    a laboratory_test (status 1) + laboratory_sample. No laboratory_result yet.
 *  - later pushes (results trickle in over days/weeks): for each result now filled in, adds the
 *    laboratory_result and sets the test to status 5. Corrected values update the result in place
 *    (old value kept in fmp_lab_result_history). Blank fields never clear anything.
 *  - tests first seen on a later push are added to the same order.
 *  - if the sample was already logged directly in LAMIS (same patient, test and collection date,
 *    no result yet), that test is reused instead of creating a duplicate.
 */
export async function importLabForm(body: LabFormRequest, opts: { dryRun?: boolean } = {}): Promise<LabImportResult> {
  const cfg = settings();
  const f = validateLabForm(body, { convertUnits: cfg.convertUnits });
  const dryRun = Boolean(opts.dryRun);

  const client = await pool.connect();
  let outcome: LabImportResult | undefined;
  try {
    await client.query("BEGIN");
    await repo.lockRecord(client, f.fmpRecordId);

    const header = await repo.findImportHeader(client, f.fmpRecordId);
    if (!header && f.pendingKeys.length === 0) {
      throw new LabError(422, "NO_TESTS", "Nothing to record: send tests_ordered and/or results that map to a LAMIS test",
        f.skipped.length ? f.skipped : undefined);
    }
    let patient: PatientRow;
    if (header) {
      // The record is already tied to a patient; a different hospital number means a data-entry fix
      // that has to be handled by hand, not silently moved.
      if (header.hospital_number.trim().toUpperCase() !== f.hospitalNumber.toUpperCase()) {
        throw new LabError(409, "PATIENT_CHANGED",
          `fmp_record_id ${f.fmpRecordId} was recorded for hospital_number "${header.hospital_number}", not "${f.hospitalNumber}"`);
      }
      const p = await repo.findPatientByUuid(client, header.patient_uuid);
      if (!p) throw new LabError(409, "PATIENT_MISSING", `Patient ${header.patient_uuid} no longer exists`);
      patient = p;
    } else {
      patient = await resolvePatient(client, f);
    }

    const ctx: WriteContext = { createdBy: cfg.createdBy, patient };
    const existing = new Map<string, ImportItemRow>(
      (await repo.findImportItems(client, f.fmpRecordId)).map((i) => [i.field_key, i])
    );
    const resultByKey = new Map(f.results.map((r) => [r.mapping.key, r]));
    const specimenTs = `${f.specimenDate} ${f.specimenTime ?? "00:00"}:00`;
    const vlIndication = f.visitType ? VIRAL_LOAD_INDICATION[f.visitType] : 0;
    const userid = f.physician || f.labStaff || cfg.createdBy;

    const neededIds = [...new Set(f.pendingKeys.map((k) => LAB_TESTS_BY_KEY[k].labTestId!))];
    const groups = neededIds.length ? await repo.findLabTestGroups(client, neededIds) : new Map<number, number>();
    const missing = neededIds.filter((id) => !groups.has(id));
    if (missing.length) {
      throw new LabError(500, "MAPPING_ERROR", `lab_test_id(s) ${missing.join(", ")} in labMapping.ts are not in laboratory_labtest`);
    }

    let labOrderId: number | null = header?.lab_order_id ?? null;
    let ownOrderId: number | null = null; // order this record created (or created earlier)
    if (header?.lab_order_id && [...existing.values()].some((i) => !i.adopted)) ownOrderId = header.lab_order_id;
    let changed = !header;

    // Specimen date/time corrected in FileMaker -> move what we created (not samples LAMIS owns)
    if (header && (header.specimen_date !== f.specimenDate || (header.specimen_time ?? null) !== f.specimenTime)) {
      const ownSamples = [...existing.values()].filter((i) => !i.adopted).map((i) => i.laboratory_sample_id);
      await repo.updateSpecimenDate(client, cfg.createdBy, {
        labOrderId: ownOrderId, sampleIds: ownSamples, specimenTs, specimenDate: f.specimenDate,
      });
      changed = true;
    }

    const items: LabItemOutcome[] = [];
    const revision = (header?.revision ?? 0) + 1;

    for (const key of f.pendingKeys) {
      const def = LAB_TESTS_BY_KEY[key];
      const labTestId = def.labTestId!;
      const result = resultByKey.get(key);
      const item = existing.get(key);

      if (!item) {
        // New for this record: reuse a sample logged in LAMIS, or create test + sample
        let testId: number;
        let sampleId: number;
        let adopted = false;
        const found = cfg.adoptExisting
          ? await repo.findAdoptableTest(client, patient.uuid, labTestId, f.specimenDate)
          : null;
        if (found) {
          ({ laboratory_test_id: testId, laboratory_sample_id: sampleId } = found);
          adopted = true;
          labOrderId = labOrderId ?? found.lab_order_id;
        } else {
          if (!ownOrderId) {
            ownOrderId = await repo.insertOrder(client, ctx, { specimenTs, specimenDate: f.specimenDate, userid });
            labOrderId = labOrderId ?? ownOrderId;
          }
          testId = await repo.insertTest(client, ctx, {
            labOrderId: ownOrderId, labTestId, groupId: groups.get(labTestId)!,
            unit: result?.unit ?? def.unit ?? null,
            status: result ? TEST_STATUS.RESULT_AVAILABLE : TEST_STATUS.SAMPLE_COLLECTED,
            viralLoadIndication: def.viralLoad ? vlIndication : 0,
            labNumber: f.sampleNumber ?? "", clinicalNote: f.comments ?? "",
          });
          sampleId = await repo.insertSample(client, ctx, {
            testId, sampleTypeId: def.sampleTypeId!, specimenTs, sampleNumber: f.sampleNumber,
            collectedBy: f.collectedBy ?? "", verifiedBy: f.labStaff ?? "", patientCategory: cfg.patientCategory,
          });
        }
        await repo.insertImportItem(client, { fmpRecordId: f.fmpRecordId, fieldKey: key, labTestId, testId, sampleId, adopted });

        let resultId: number | null = null;
        if (result) {
          resultId = await repo.insertResult(client, ctx, {
            testId, value: result.resultReported, report: result.resultReport, resultDate: result.resultDate,
            reportedBy: f.labStaff ?? "",
          });
          if (adopted) await repo.markTestResulted(client, cfg.createdBy, testId, result.unit);
        }
        changed = true;
        items.push({
          field: key, lab_test_id: labTestId,
          action: result ? (adopted ? "ADOPTED_WITH_RESULT" : "CREATED_WITH_RESULT") : adopted ? "PENDING_ADOPTED" : "PENDING_CREATED",
          value: result?.resultReported ?? null, unit: result?.unit ?? null,
          laboratory_test_id: testId, laboratory_sample_id: sampleId, laboratory_result_id: resultId,
        });
        continue;
      }

      // Already linked to this record
      const base = {
        field: key, lab_test_id: labTestId,
        laboratory_test_id: item.laboratory_test_id, laboratory_sample_id: item.laboratory_sample_id,
      };
      if (!result) {
        items.push({ ...base, action: item.result_id ? "UNCHANGED" : "STILL_PENDING",
          value: item.result_reported, unit: null, laboratory_result_id: item.result_id });
        continue;
      }
      if (!item.result_id) {
        const resultId = await repo.insertResult(client, ctx, {
          testId: item.laboratory_test_id, value: result.resultReported, report: result.resultReport,
          resultDate: result.resultDate, reportedBy: f.labStaff ?? "",
        });
        await repo.markTestResulted(client, cfg.createdBy, item.laboratory_test_id, result.unit);
        await repo.touchImportItem(client, f.fmpRecordId, key);
        changed = true;
        items.push({ ...base, action: "RESULT_ADDED", value: result.resultReported, unit: result.unit, laboratory_result_id: resultId });
        continue;
      }
      const same = item.result_reported === result.resultReported && item.date_result_reported === result.resultDate;
      if (same) {
        items.push({ ...base, action: "UNCHANGED", value: result.resultReported, unit: result.unit, laboratory_result_id: item.result_id });
        continue;
      }
      await repo.insertResultHistory(client, {
        fmpRecordId: f.fmpRecordId, fieldKey: key, resultId: item.result_id,
        oldValue: item.result_reported, newValue: result.resultReported,
        oldDate: item.date_result_reported, newDate: result.resultDate, payloadRevision: revision,
      });
      await repo.updateResult(client, cfg.createdBy, {
        resultId: item.result_id, value: result.resultReported, report: result.resultReport,
        resultDate: result.resultDate, reportedBy: f.labStaff ?? "",
      });
      await repo.markTestResulted(client, cfg.createdBy, item.laboratory_test_id, result.unit);
      await repo.touchImportItem(client, f.fmpRecordId, key);
      changed = true;
      items.push({ ...base, action: "RESULT_UPDATED", value: result.resultReported, unit: result.unit,
        laboratory_result_id: item.result_id, previous_value: item.result_reported });
    }

    // Tests linked on an earlier push but not mentioned this time still count toward the form status
    for (const [key, item] of existing) {
      if (f.pendingKeys.includes(key)) continue;
      items.push({
        field: key, lab_test_id: item.lab_test_id, action: item.result_id ? "UNCHANGED" : "STILL_PENDING",
        value: item.result_reported, unit: null, laboratory_test_id: item.laboratory_test_id,
        laboratory_sample_id: item.laboratory_sample_id, laboratory_result_id: item.result_id,
      });
    }

    const pendingFields = items.filter((i) => i.laboratory_result_id === null).map((i) => i.field);
    const status: LabFormStatus =
      pendingFields.length === 0 ? "COMPLETE" : pendingFields.length === items.length ? "PENDING" : "PARTIAL";

    await repo.upsertImportHeader(client, {
      fmpRecordId: f.fmpRecordId, patientUuid: patient.uuid, hospitalNumber: f.hospitalNumber,
      labOrderId, specimenDate: f.specimenDate, specimenTime: f.specimenTime, status, payload: body, changed,
    });

    outcome = {
      ok: true, status, dry_run: dryRun, changed,
      fmp_record_id: f.fmpRecordId, patient_uuid: patient.uuid, lab_order_id: labOrderId!,
      pending_fields: pendingFields, items, skipped: f.skipped,
    };
    if (dryRun) throw new DryRunRollback();
    await client.query("COMMIT");
    return outcome;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (err instanceof DryRunRollback && outcome) return outcome;
    throw err;
  } finally {
    client.release();
  }
}

export async function getLabImport(fmpRecordId: string) {
  const row = await repo.getImportSummary(fmpRecordId);
  if (!row) throw new LabError(404, "NOT_FOUND", `No lab form imported with fmp_record_id "${fmpRecordId}"`);
  return { ok: true, ...row };
}

export async function listPendingResults(minDaysInput: unknown, limitInput: unknown) {
  const minDays = minDaysInput === undefined || minDaysInput === "" ? 0 : Number(minDaysInput);
  const limit = limitInput === undefined || limitInput === "" ? 500 : Number(limitInput);
  if (!Number.isInteger(minDays) || minDays < 0) throw new LabError(400, "BAD_REQUEST", "min_days_waiting must be a whole number >= 0");
  if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw new LabError(400, "BAD_REQUEST", "limit must be 1-5000");
  const rows = await repo.listPending(minDays, limit);
  return { ok: true, count: rows.length, pending: rows };
}
