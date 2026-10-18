export type PharmacyCheckStatus = "HAS_PHARMACY" | "NO_PHARMACY" | "PATIENT_NOT_FOUND";

export interface PharmacyCheckRequest {
  hospital_number: string;
  facility_id?: number | string | null;
}

/** One row per patient_person uuid that carries the hospital number. */
export interface PharmacyUuidSummary {
  person_uuid: string;
  pharmacy_count: number;
  last_pharmacy_visit: string | null;
}

export interface PharmacyCheckResult {
  ok: true;
  status: PharmacyCheckStatus;
  hospital_number: string;
  patient_found: boolean;
  has_pharmacy: boolean;
  /** The uuid with the most pharmacy records (first match if none have any). */
  person_uuid: string | null;
  pharmacy_count: number;
  last_pharmacy_visit: string | null;
  /** True when more than one active patient_person row has this hospital number. */
  duplicate_hospital_number: boolean;
  uuids: PharmacyUuidSummary[];
}
