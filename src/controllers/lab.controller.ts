import { Request, Response } from "express";
import * as labService from "../services/lab.service";
import { LAB_TESTS, UNDETECTABLE_VL, VIRAL_LOAD_INDICATION } from "../config/labMapping";
import { LabError, LabFormRequest } from "../types/lab.types";

const flag = (v: unknown) => ["1", "true", "yes"].includes(String(v ?? "").toLowerCase());

function errorBody(error: any) {
  if (error instanceof LabError) {
    return { http: error.httpStatus, body: { ok: false, status: error.code, error: error.message, ...(error.details ? { details: error.details } : {}) } };
  }
  console.error("[LAB IMPORT ERROR]", error);
  return { http: 500, body: { ok: false, status: "SERVER_ERROR", error: "Database error" } };
}

/**
 * POST /api/lab/results[?dry_run=true]
 * Send the form when the sample is collected (tests_ordered, no results) and again every time
 * results are added or corrected. See README "Lab results from FileMaker".
 */
export async function upsertResults(req: Request, res: Response) {
  try {
    const result = await labService.importLabForm(req.body as LabFormRequest, { dryRun: flag(req.query.dry_run) });
    return res.status(result.changed && !result.dry_run ? 201 : 200).json(result);
  } catch (error) {
    const { http, body } = errorBody(error);
    return res.status(http).json(body);
  }
}

/** POST /api/lab/results/batch – array (or { forms: [...] }) of up to 500 forms, each handled on its own */
export async function upsertResultsBatch(req: Request, res: Response) {
  const forms = Array.isArray(req.body) ? req.body : req.body?.forms;
  if (!Array.isArray(forms) || forms.length === 0 || forms.length > 500) {
    return res.status(400).json({ ok: false, status: "BAD_REQUEST", error: "Send an array (or {\"forms\": [...]}) of 1-500 forms" });
  }
  const dryRun = flag(req.query.dry_run);
  const results = [];
  for (const form of forms) {
    try {
      results.push(await labService.importLabForm(form, { dryRun }));
    } catch (error) {
      results.push({ fmp_record_id: form?.fmp_record_id ?? null, ...errorBody(error).body });
    }
  }
  const failed = results.filter((r: any) => !r.ok).length;
  return res.status(failed ? 207 : 200).json({ ok: failed === 0, total: results.length, succeeded: results.length - failed, failed, results });
}

/** GET /api/lab/results/:fmpRecordId – what LAMIS holds for a FileMaker record */
export async function getResults(req: Request, res: Response) {
  try {
    return res.json(await labService.getLabImport(req.params.fmpRecordId));
  } catch (error) {
    const { http, body } = errorBody(error);
    return res.status(http).json(body);
  }
}

/** GET /api/lab/pending?min_days_waiting=14&limit=500 – ordered tests still without a result */
export async function pending(req: Request, res: Response) {
  try {
    return res.json(await labService.listPendingResults(req.query.min_days_waiting, req.query.limit));
  } catch (error) {
    const { http, body } = errorBody(error);
    return res.status(http).json(body);
  }
}

/** GET /api/lab/mappings – result field names FileMaker may send, and where each lands in LAMIS */
export function mappings(_req: Request, res: Response) {
  return res.json({
    ok: true,
    results: LAB_TESTS.map((t) => ({
      field: t.key, form_label: t.label, lab_test_id: t.labTestId, sample_type_id: t.sampleTypeId ?? null,
      kind: t.kind ?? null, stored_unit: t.unit ?? null, accepted_units: t.units ? Object.keys(t.units) : null,
      ...(t.choices ? { choices: t.choices } : {}), ...(t.note ? { note: t.note } : {}),
    })),
    visit_type: VIRAL_LOAD_INDICATION,
    undetectable_viral_load: UNDETECTABLE_VL,
  });
}
