import * as enrollmentRepo from "../repositories/enrollment.repository";
import type { EnrollmentCheckResult, JsonRow } from "../types/enrollment.types";
import { requireHospitalNumber, toNullableFacilityId } from "../utils/validation";

/**
 * patient_person fields returned to the caller. Only those that exist in your
 * schema are included; bulky JSON columns (address, contact_point, ...) are left out.
 */
const PATIENT_FIELDS = [
  "uuid",
  "hospital_number",
  "first_name",
  "surname",
  "other_name",
  "sex",
  "date_of_birth",
  "facility_id",
];

/** Candidate enrollment date columns, most preferred first, used to pick the latest enrollment. */
const ENROLLMENT_DATE_FIELDS = ["date_of_registration", "date_enrollment", "date_started", "created_date"];

function pickFields(row: JsonRow, fields: string[]): JsonRow {
  const out: JsonRow = {};
  for (const f of fields) {
    if (f in row) out[f] = row[f];
  }
  return out;
}

/** Sort key for an enrollment: its first available date, then its id. */
function enrollmentSortKey(row: JsonRow): [string, number] {
  const dateField = ENROLLMENT_DATE_FIELDS.find((f) => row[f] != null);
  const date = dateField ? String(row[dateField]) : "";
  const id = Number(row.id ?? 0);
  return [date, Number.isNaN(id) ? 0 : id];
}

function latestEnrollment(rows: JsonRow[]): JsonRow | null {
  if (rows.length === 0) return null;
  return [...rows].sort((a, b) => {
    const [da, ia] = enrollmentSortKey(a);
    const [db, ib] = enrollmentSortKey(b);
    if (da !== db) return da < db ? 1 : -1; // newest date first (ISO strings sort correctly)
    return ib - ia;
  })[0];
}

export async function checkEnrollmentByHospitalNumber(
  hospitalNumberInput: unknown,
  facilityIdInput?: unknown
): Promise<EnrollmentCheckResult> {
  const hospitalNumber = requireHospitalNumber(hospitalNumberInput);
  const facilityId = toNullableFacilityId(facilityIdInput);

  const persons = await enrollmentRepo.findPersonsByHospitalNumber(hospitalNumber, facilityId);

  if (persons.length === 0) {
    return {
      ok: true,
      status: "PATIENT_NOT_FOUND",
      hospital_number: hospitalNumber,
      patient_found: false,
      enrolled: false,
      person_uuid: null,
      patient: null,
      enrollment: null,
      enrollment_count: 0,
      duplicate_hospital_number: false,
      uuids: [],
    };
  }

  const personUuids = persons.map((p) => String(p.uuid));
  const enrollments = await enrollmentRepo.findEnrollmentsByPersonUuids(personUuids);

  const byPerson = new Map<string, JsonRow[]>(personUuids.map((u) => [u, []]));
  for (const e of enrollments) {
    byPerson.get(String(e.person_uuid))?.push(e);
  }

  const uuids = personUuids
    .map((u) => ({ person_uuid: u, enrollment_count: byPerson.get(u)!.length }))
    .sort((a, b) => b.enrollment_count - a.enrollment_count || a.person_uuid.localeCompare(b.person_uuid));

  // Prefer the uuid that is actually enrolled
  const chosenUuid = uuids[0].person_uuid;
  const chosenPerson = persons.find((p) => String(p.uuid) === chosenUuid)!;
  const enrollment = latestEnrollment(byPerson.get(chosenUuid)!);

  return {
    ok: true,
    status: enrollments.length > 0 ? "ENROLLED" : "NOT_ENROLLED",
    hospital_number: hospitalNumber,
    patient_found: true,
    enrolled: enrollments.length > 0,
    person_uuid: chosenUuid,
    patient: pickFields(chosenPerson, PATIENT_FIELDS),
    enrollment,
    enrollment_count: enrollments.length,
    duplicate_hospital_number: persons.length > 1,
    uuids,
  };
}
