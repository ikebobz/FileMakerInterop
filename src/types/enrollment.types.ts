export type EnrollmentCheckStatus = "ENROLLED" | "NOT_ENROLLED" | "PATIENT_NOT_FOUND";

/** A row as returned by Postgres to_jsonb(): column name -> value. */
export type JsonRow = Record<string, unknown>;

export interface EnrollmentUuidSummary {
  person_uuid: string;
  enrollment_count: number;
}

export interface EnrollmentCheckResult {
  ok: true;
  status: EnrollmentCheckStatus;
  hospital_number: string;
  patient_found: boolean;
  enrolled: boolean;
  /** The uuid that has the enrollment (first match if none are enrolled). */
  person_uuid: string | null;
  /** Selected identifying fields from patient_person (whichever exist in your schema). */
  patient: JsonRow | null;
  /** The most recent active hiv_enrollment row for person_uuid, all columns. */
  enrollment: JsonRow | null;
  /** Active enrollment rows across every uuid with this hospital number. */
  enrollment_count: number;
  /** True when more than one active patient_person row has this hospital number. */
  duplicate_hospital_number: boolean;
  uuids: EnrollmentUuidSummary[];
}
