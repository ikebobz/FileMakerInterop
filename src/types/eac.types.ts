export type EacStatus = "ACTIVE" | "COMPLETED" | "ARCHIVED";

export interface EacCampaign {
  id: number;
  eac_id: string;
  patient_uuid: string;
  created_by: string | null;
  created_date: Date | null;
  modified_by: string | null;
  date_modified: Date | null;
  archived: number | null;
  status: string | null;
}

export interface EacSession {
  id: number;
  uuid: string;
  eac_id: string;
  patient_uuid: string;
  visit_id?: string | null;
  eac_session_date: Date;
  follow_up_date?: Date | null;
  adherence?: string | null;
  referral?: string | null;
  comment?: string | null;
  status?: string | null;
  archived?: number | null;
}

export interface BulkEacEnrollmentRequest {
  rvl?: number | string | null | undefined;
  rvl_date?: string | null;
  adherence: string;
  barrier: string[];
  intervention: string[];
  eac1_date?: string;
  eac2_date?: string;
  eac3_date?: string;
  additional_eac_date?: string;
  rep_vl?: number | string | null;
  rep_vl_date?: string | null;
  hospital_number: string;
}