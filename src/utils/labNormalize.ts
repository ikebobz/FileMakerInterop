import { LAB_TESTS_BY_KEY, UNDETECTABLE_VL } from "../config/labMapping";
import {
  LabError,
  LabFormRequest,
  LabResultInput,
  LabTestMapping,
  NormalizedResult,
  ValidatedLabForm,
} from "../types/lab.types";

type Issue = { field: string; message: string };

const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const text = (v: unknown): string | null => (isBlank(v) ? null : String(v).trim());

/** YYYY-MM-DD, or DD-MM-YYYY / DD/MM/YYYY (day first). Returns YYYY-MM-DD or null. */
export function parseDate(value: unknown): string | null {
  if (isBlank(value)) return null;
  const s = String(value).trim();
  let iso: string | null = null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** "9:15", "09:15:00", "9:15 pm" -> "HH:MM", or null if unreadable. */
export function parseTime(value: unknown): string | null {
  const m = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (h < 1 || h > 12) return null;
    h = h === 12 ? (pm ? 12 : 0) : pm ? h + 12 : h;
  }
  if (h > 23 || Number(m[2]) > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** Normalise unit spellings: "µmol/L" -> "umol/l", "10³/µL" -> "10^3/ul" */
export function normUnit(u: unknown): string {
  return String(u ?? "")
    .trim()
    .toLowerCase()
    .replace(/[µμ]/g, "u")
    .replace(/\s+/g, "")
    .replace(/³/g, "^3")
    .replace(/^x?10\^?9\/l$/, "10^3/ul")
    .replace(/^10\^?3\/ul$/, "10^3/ul")
    .replace(/^proportion$/, "prop")
    .replace(/^iu\/l$/, "u/l");
}

const round = (n: number) => Number(n.toPrecision(4));

function parseNumber(field: string, raw: unknown): number {
  const s = String(raw).trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw { field, message: `"${raw}" is not a number` } as Issue;
  return Number(s);
}

function posNeg(field: string, raw: unknown): string {
  const s = String(raw).trim().toLowerCase();
  if (["pos", "positive", "+", "reactive", "detected", "p"].includes(s)) return "Positive";
  if (["neg", "negative", "-", "non-reactive", "nonreactive", "not detected", "n"].includes(s)) return "Negative";
  if (["ind", "indeterminate", "invalid"].includes(s)) return "Indeterminate";
  throw { field, message: `"${raw}" is not Pos/Neg` } as Issue;
}

function viralLoad(field: string, raw: unknown, detectionLimit: unknown) {
  const s = String(raw).trim().toLowerCase().replace(/\s+/g, "");
  if (s.startsWith("<")) {
    const v = UNDETECTABLE_VL[s];
    if (v === undefined) throw { field, message: `unknown detection limit "${raw}" (use <20, <50 or <400)` } as Issue;
    return { value: v, report: `${String(raw).trim()} (undetectable)` };
  }
  if (["tnd", "ld", "undetectable", "notdetected", "targetnotdetected"].includes(s)) {
    const dl = String(detectionLimit ?? "").trim().replace(/\s+/g, "").split("(")[0];
    const v = UNDETECTABLE_VL[dl];
    if (v === undefined) {
      throw { field, message: `"${raw}" needs detection_limit <20, <50 or <400 to apply the undetectable rule` } as Issue;
    }
    return { value: v, report: `${String(raw).trim()} (detection limit ${dl})` };
  }
  return { value: parseNumber(field, raw), report: String(raw).trim() };
}

/** Value -> what gets stored. Throws Issue on unreadable input. */
function normalizeValue(def: LabTestMapping, field: string, entry: Exclude<LabResultInput, string | number | null>, convertUnits: boolean) {
  if (def.kind === "posneg") {
    const v = posNeg(field, entry.value);
    return { resultReported: v, resultReport: v, unit: "+/-" };
  }
  if (def.kind === "choice") {
    const v = String(entry.value).replace(/\s+/g, "");
    if (!def.choices!.includes(v)) throw { field, message: `"${entry.value}" must be one of ${def.choices!.join(", ")}` } as Issue;
    return { resultReported: v, resultReport: v, unit: null };
  }

  const { value, report } = def.viralLoad
    ? viralLoad(field, entry.value, entry.detection_limit)
    : { value: parseNumber(field, entry.value), report: String(entry.value).trim() };

  const accepted = Object.keys(def.units!);
  const inUnit = isBlank(entry.unit) ? accepted[0] : normUnit(entry.unit);
  if (!(inUnit in def.units!)) {
    throw { field, message: `unit "${entry.unit}" not accepted (use one of: ${accepted.join(", ")})` } as Issue;
  }
  const factor = def.units![inUnit];
  if (convertUnits && factor !== 1) {
    const converted = round(value * factor);
    return {
      resultReported: String(converted),
      resultReport: `${report} ${entry.unit ?? inUnit} (converted to ${converted} ${def.unit})`,
      unit: def.unit!,
    };
  }
  return { resultReported: String(value), resultReport: report, unit: convertUnits ? def.unit! : inUnit };
}

/** Validate a FileMaker lab form. Throws LabError(400 | 422) listing every problem found. */
export function validateLabForm(body: LabFormRequest, opts: { convertUnits: boolean; today?: string }): ValidatedLabForm {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const issues: Issue[] = [];
  const b = (body ?? {}) as LabFormRequest;

  const fmpRecordId = text(b.fmp_record_id);
  if (!fmpRecordId) issues.push({ field: "fmp_record_id", message: "is required" });
  else if (fmpRecordId.length > 100) issues.push({ field: "fmp_record_id", message: "is longer than 100 characters" });

  const hospitalNumber = text(b.hospital_number);
  if (!hospitalNumber) issues.push({ field: "hospital_number", message: "is required" });

  let facilityId: number | null = null;
  if (!isBlank(b.facility_id)) {
    facilityId = Number(b.facility_id);
    if (!Number.isInteger(facilityId)) issues.push({ field: "facility_id", message: "must be an integer" });
  }

  const specimenDate = parseDate(b.specimen_date);
  if (!specimenDate) issues.push({ field: "specimen_date", message: `is required as YYYY-MM-DD or DD-MM-YYYY (got "${b.specimen_date ?? ""}")` });
  else if (specimenDate > today) issues.push({ field: "specimen_date", message: "is in the future" });

  const specimenTime = isBlank(b.specimen_time) ? null : parseTime(b.specimen_time);
  if (!isBlank(b.specimen_time) && !specimenTime) issues.push({ field: "specimen_time", message: "must be HH:MM (optionally am/pm)" });

  const dateOfBirth = isBlank(b.date_of_birth) ? null : parseDate(b.date_of_birth);
  if (!isBlank(b.date_of_birth) && !dateOfBirth) issues.push({ field: "date_of_birth", message: "is not a valid date" });

  const formResultDate = isBlank(b.result_date) ? null : parseDate(b.result_date);
  if (!isBlank(b.result_date) && !formResultDate) issues.push({ field: "result_date", message: "is not a valid date" });

  let visitType: ValidatedLabForm["visitType"] = null;
  if (!isBlank(b.visit_type)) {
    const v = String(b.visit_type).trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/^follow_up$/, "followup");
    if (v === "baseline" || v === "followup" || v === "post_eac") visitType = v;
    else issues.push({ field: "visit_type", message: "must be Baseline, Followup or Post EAC" });
  }

  if (issues.length) throw new LabError(400, "BAD_REQUEST", "Payload failed validation", issues);

  const skipped: { field: string; reason: string }[] = [];
  const pending = new Set<string>();
  const results: NormalizedResult[] = [];

  // Tests requested at collection (array or "viral_load, cd4")
  const ordered = Array.isArray(b.tests_ordered)
    ? b.tests_ordered
    : isBlank(b.tests_ordered) ? [] : String(b.tests_ordered).split(/[,;¶\r\n]+/);
  for (const raw of ordered) {
    const key = String(raw).trim();
    if (!key) continue;
    const def = LAB_TESTS_BY_KEY[key];
    if (!def) issues.push({ field: `tests_ordered.${key}`, message: "unknown test (see GET /api/lab/mappings)" });
    else if (def.labTestId === null) skipped.push({ field: key, reason: def.note ?? "No LAMIS test" });
    else pending.add(key);
  }

  if (b.results !== undefined && b.results !== null && (typeof b.results !== "object" || Array.isArray(b.results))) {
    issues.push({ field: "results", message: "must be an object of field: value" });
  }
  for (const [key, rawEntry] of Object.entries(b.results && typeof b.results === "object" ? b.results : {})) {
    const field = `results.${key}`;
    const def = LAB_TESTS_BY_KEY[key];
    if (!def) {
      issues.push({ field, message: "unknown result field (see GET /api/lab/mappings)" });
      continue;
    }
    const entry = rawEntry !== null && typeof rawEntry === "object" ? rawEntry : { value: rawEntry };
    if (isBlank(entry.value)) continue; // blank = not available yet; never clears an existing result
    if (def.labTestId === null) {
      if (!skipped.some((s) => s.field === key)) skipped.push({ field: key, reason: def.note ?? "No LAMIS test" });
      continue;
    }
    try {
      const resultDate = isBlank(entry.result_date) ? formResultDate : parseDate(entry.result_date);
      if (!resultDate) {
        throw {
          field,
          message: isBlank(entry.result_date)
            ? "has a value but no result_date (send result_date on the form or on this result)"
            : `result_date "${entry.result_date}" is not a valid date`,
        } as Issue;
      }
      if (resultDate < specimenDate!) throw { field, message: `result_date ${resultDate} is before specimen_date ${specimenDate}` } as Issue;
      if (resultDate > today) throw { field, message: `result_date ${resultDate} is in the future` } as Issue;
      results.push({ mapping: def, resultDate, ...normalizeValue(def, field, entry, opts.convertUnits) });
      pending.add(key);
    } catch (e) {
      if (e && typeof e === "object" && "field" in e) issues.push(e as Issue);
      else throw e;
    }
  }

  if (issues.length) throw new LabError(422, "INVALID_RESULTS", "One or more tests or results could not be read", issues);
  // An empty pendingKeys is fine for a record already imported (it just reports status);
  // the service rejects it for a brand-new record.

  return {
    fmpRecordId: fmpRecordId!,
    hospitalNumber: hospitalNumber!,
    facilityId,
    patientUuid: text(b.patient_uuid),
    dateOfBirth,
    specimenDate: specimenDate!,
    specimenTime,
    visitType,
    sampleNumber: text(b.sample_number),
    collectedBy: text(b.collected_by),
    labStaff: text(b.lab_staff),
    physician: text(b.physician),
    comments: text(b.comments),
    pendingKeys: [...pending],
    results,
    skipped,
  };
}
