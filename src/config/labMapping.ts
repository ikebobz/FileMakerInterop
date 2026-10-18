import type { LabTestMapping } from "../types/lab.types";

/**
 * NIMR "Adult Lab Test Results Form" (Lab.fp7 v7) field -> LAMIS laboratory_labtest.
 * Edit here if reports expect different ids (e.g. 82/83 instead of 15/14 for ALT/AST).
 * Sample types: 1 Blood, 4 DBS, 5 Plasma, 6 Serum, 8 Urine.
 */
const S = { BLOOD: 1, PLASMA: 5, SERUM: 6, URINE: 8 };

export const LAB_TESTS: LabTestMapping[] = [
  // Section 6
  { key: "viral_load", label: "HIV-1 Viral load", labTestId: 16, sampleTypeId: S.PLASMA, kind: "numeric", unit: "copies/ml", units: { "c/ml": 1, "copies/ml": 1 }, viralLoad: true },
  { key: "cd4", label: "CD4 count", labTestId: 1, sampleTypeId: S.BLOOD, kind: "numeric", unit: "cells/ul", units: { "cells/mm3": 1, "cells/ul": 1 } },
  { key: "cd4_visitect", label: "CD4 VISITECT", labTestId: 50, sampleTypeId: S.BLOOD, kind: "choice", choices: ["<200", ">200"] },
  { key: "hemoglobin", label: "Hemoglobin", labTestId: 8, sampleTypeId: S.BLOOD, kind: "numeric", unit: "g/dl", units: { "g/dl": 1, "g/l": 0.1 } },
  { key: "wbc", label: "WBC", labTestId: 2, sampleTypeId: S.BLOOD, kind: "numeric", unit: "x10^9 c/l", units: { "10^3/ul": 1 } },
  { key: "lymphocytes", label: "Lymphocytes", labTestId: 3, sampleTypeId: S.BLOOD, kind: "numeric", unit: "%", units: { "%": 1, prop: 100 } },
  { key: "neutrophils", label: "Neutrophils (%)", labTestId: 5, sampleTypeId: S.BLOOD, kind: "numeric", unit: "%", units: { "%": 1, prop: 100 } },
  { key: "neutrophil_count", label: "Neutrophil count", labTestId: null, note: "LAMIS has only Polymorphs (5), already used for Neutrophils %" },
  { key: "platelets", label: "Platelet", labTestId: 10, sampleTypeId: S.BLOOD, kind: "numeric", unit: "x10^9 c/l", units: { "10^3/ul": 1 } },
  { key: "creatinine", label: "Creatinine", labTestId: 12, sampleTypeId: S.BLOOD, kind: "numeric", unit: "umol/l", units: { "mg/dl": 88.4, "mmol/l": 1000, "umol/l": 1 } },
  { key: "alt", label: "ALT", labTestId: 15, sampleTypeId: S.BLOOD, kind: "numeric", unit: "u/l", units: { "u/l": 1, "ukat/l": 60 } },
  { key: "total_cholesterol", label: "Total chol.", labTestId: 23, sampleTypeId: S.SERUM, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 1 / 38.67, "mmol/l": 1 } },
  { key: "urea", label: "Urea", labTestId: 20, sampleTypeId: S.PLASMA, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 0.357, "mmol/l": 1 } },
  { key: "glucose", label: "Glucose", labTestId: 13, sampleTypeId: S.BLOOD, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 1 / 18.016, "mmol/l": 1 } },
  { key: "glucose_2hpp", label: "2HPP Glucose", labTestId: null, note: "No 2-hour post-prandial glucose test in laboratory_labtest" },
  { key: "hbsag", label: "HBsAg", labTestId: 27, sampleTypeId: S.BLOOD, kind: "posneg" },
  { key: "hcv_antibody", label: "HCV antibody", labTestId: 75, sampleTypeId: S.BLOOD, kind: "posneg" },
  // Section 7, left column
  { key: "sodium", label: "Sodium", labTestId: 17, sampleTypeId: S.PLASMA, kind: "numeric", unit: "mmol/l", units: { "mmol/l": 1, "mg/dl": 1 / 2.299 } },
  { key: "potassium", label: "Potassium", labTestId: 11, sampleTypeId: S.BLOOD, kind: "numeric", unit: "mmol/l", units: { "mmol/l": 1 } },
  { key: "bicarbonate", label: "Bicarbonate", labTestId: 19, sampleTypeId: S.PLASMA, kind: "numeric", unit: "mmol/l", units: { "mmol/l": 1 } },
  { key: "hdl", label: "HDL chol.", labTestId: 25, sampleTypeId: S.SERUM, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 1 / 38.67, "mmol/l": 1 } },
  { key: "ldl", label: "LDL chol.", labTestId: 24, sampleTypeId: S.SERUM, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 1 / 38.67, "mmol/l": 1 } },
  { key: "triglycerides", label: "Triglycerides", labTestId: 26, sampleTypeId: S.SERUM, kind: "numeric", unit: "mmol/l", units: { "mg/dl": 1 / 88.57, "mmol/l": 1 } },
  { key: "total_protein", label: "Total protein", labTestId: 34, sampleTypeId: S.BLOOD, kind: "numeric", unit: "g/dl", units: { "g/dl": 1, "g/l": 0.1 } },
  { key: "albumin", label: "Albumin", labTestId: 85, sampleTypeId: S.BLOOD, kind: "numeric", unit: "g/l", units: { "g/dl": 10, "g/l": 1 } },
  { key: "bilirubin", label: "Bilirubin", labTestId: 21, sampleTypeId: S.SERUM, kind: "numeric", unit: "umol/l", units: { "mg/dl": 17.1, "umol/l": 1 } },
  { key: "alk_phos", label: "Alk. phos.", labTestId: 33, sampleTypeId: S.BLOOD, kind: "numeric", unit: "u/l", units: { "u/l": 1, "ukat/l": 60 } },
  { key: "ast", label: "AST", labTestId: 14, sampleTypeId: S.BLOOD, kind: "numeric", unit: "u/l", units: { "u/l": 1, "ukat/l": 60 } },
  // Section 7, right column
  { key: "anti_hbs", label: "Anti-HBs", labTestId: null, note: "No matching LAMIS test" },
  { key: "anti_hbe", label: "Anti-HBe", labTestId: null, note: "No matching LAMIS test" },
  { key: "prothrombin_time", label: "Proth. time", labTestId: null, note: "No matching LAMIS test" },
  { key: "hbv_dna", label: "HBV DNA", labTestId: null, note: "No matching LAMIS test" },
  { key: "hcv_pcr_rna", label: "HCV PCR RNA", labTestId: null, note: "No matching LAMIS test" },
  { key: "lad_serum", label: "LAD (serum)", labTestId: null, note: "No matching LAMIS test" },
  { key: "lad_csf", label: "LAD (CSF)", labTestId: null, note: "No matching LAMIS test" },
  { key: "rpr", label: "RPR", labTestId: null, note: "Closest LAMIS test is VDRL (32); set labTestId: 32 if acceptable" },
  { key: "tpha", label: "TPHA", labTestId: null, note: "No matching LAMIS test" },
  { key: "malaria", label: "Malaria", labTestId: 29, sampleTypeId: S.BLOOD, kind: "posneg" },
  { key: "blood_crag", label: "Blood CrAg", labTestId: 69, sampleTypeId: S.BLOOD, kind: "posneg" },
  { key: "urine_tb_lam", label: "Urine TB LF-LAM", labTestId: 51, sampleTypeId: S.URINE, kind: "posneg" },
];

export const LAB_TESTS_BY_KEY: Record<string, LabTestMapping> = Object.fromEntries(
  LAB_TESTS.map((t) => [t.key, t])
);

/** Form section 6 -> base_application_codeset VIRAL_LOAD_INDICATION */
export const VIRAL_LOAD_INDICATION = {
  baseline: 1391, // Baseline (At ART Initiation)
  followup: 301, //  Routine (every 12 months)
  post_eac: 302, //  Confirmation (3-6 months after intense adherence counselling)
} as const;

/** Form rule for undetectable viral load */
export const UNDETECTABLE_VL: Record<string, number> = { "<20": 10, "<50": 25, "<400": 200 };

/** laboratory_test.lab_test_order_status values used by LAMIS */
export const TEST_STATUS = { SAMPLE_COLLECTED: 1, RESULT_AVAILABLE: 5 } as const;
