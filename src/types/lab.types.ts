/** One result field on the NIMR Adult Lab Test Results Form, as FileMaker sends it. */
export type LabResultInput =
  | string
  | number
  | null
  | {
      value?: string | number | null;
      unit?: string | null;
      /** "<20", "<50" or "<400" – used when value is TND/undetectable (viral load only) */
      detection_limit?: string | null;
      /** Per-test release/report date; overrides the form-level result_date */
      result_date?: string | null;
    };

export interface LabFormRequest {
  /** FileMaker primary key of the lab form. Must never change for that record. */
  fmp_record_id: string | number;
  hospital_number: string;
  facility_id?: number | string | null;
  patient_uuid?: string | null;
  date_of_birth?: string | null;
  specimen_date: string;
  specimen_time?: string | null;
  /** Date results were released/reported. Required only when results are sent. */
  result_date?: string | null;
  visit_type?: string | null;
  sample_number?: string | null;
  collected_by?: string | null;
  lab_staff?: string | null;
  physician?: string | null;
  comments?: string | null;
  /** Tests requested at sample collection; creates pending tests before any result exists. */
  tests_ordered?: string[] | string | null;
  results?: Record<string, LabResultInput> | null;
}

export type LabFieldKind = "numeric" | "posneg" | "choice";

export interface LabTestMapping {
  key: string;
  label: string;
  /** laboratory_labtest.id, or null when LAMIS has no such test */
  labTestId: number | null;
  sampleTypeId?: number;
  kind?: LabFieldKind;
  unit?: string;
  /** accepted input unit -> factor converting it to `unit`; first is the default */
  units?: Record<string, number>;
  choices?: string[];
  viralLoad?: boolean;
  note?: string;
}

/** A form field after validation and unit conversion. */
export interface NormalizedResult {
  mapping: LabTestMapping;
  resultReported: string;
  resultReport: string;
  unit: string | null;
  resultDate: string;
}

export interface ValidatedLabForm {
  fmpRecordId: string;
  hospitalNumber: string;
  facilityId: number | null;
  patientUuid: string | null;
  dateOfBirth: string | null;
  specimenDate: string;
  specimenTime: string | null;
  visitType: "baseline" | "followup" | "post_eac" | null;
  sampleNumber: string | null;
  collectedBy: string | null;
  labStaff: string | null;
  physician: string | null;
  comments: string | null;
  /** fields to have a test + sample for (ordered ∪ resulted), all mapped to LAMIS */
  pendingKeys: string[];
  results: NormalizedResult[];
  skipped: { field: string; reason: string }[];
}

export type LabItemAction =
  | "PENDING_CREATED" //       test + sample created, waiting for result
  | "PENDING_ADOPTED" //       linked to a sample already logged in LAMIS, still waiting
  | "RESULT_ADDED" //          result written to a test that was pending
  | "RESULT_UPDATED" //        result value/date corrected
  | "CREATED_WITH_RESULT" //   test + sample + result created in one go
  | "ADOPTED_WITH_RESULT" //   LAMIS sample found and its result written
  | "UNCHANGED"
  | "STILL_PENDING";

export interface LabItemOutcome {
  field: string;
  lab_test_id: number;
  action: LabItemAction;
  value: string | null;
  unit: string | null;
  laboratory_test_id: number;
  laboratory_sample_id: number;
  laboratory_result_id: number | null;
  previous_value?: string | null;
}

/** PENDING: nothing resulted yet · PARTIAL: some tests still waiting · COMPLETE: all resulted */
export type LabFormStatus = "PENDING" | "PARTIAL" | "COMPLETE";

export interface LabImportResult {
  ok: true;
  status: LabFormStatus;
  dry_run: boolean;
  changed: boolean;
  fmp_record_id: string;
  patient_uuid: string;
  lab_order_id: number;
  pending_fields: string[];
  items: LabItemOutcome[];
  skipped: { field: string; reason: string }[];
}

/** Error with an HTTP status and machine-readable status code, for FileMaker. */
export class LabError extends Error {
  constructor(
    public httpStatus: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
  }
}
