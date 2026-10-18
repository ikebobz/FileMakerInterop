import * as pharmacyRepo from "../repositories/pharmacy.repository";
import type { PharmacyCheckResult } from "../types/pharmacy.types";
import { requireHospitalNumber, toNullableFacilityId } from "../utils/validation";

export async function checkPharmacyByHospitalNumber(
  hospitalNumberInput: unknown,
  facilityIdInput?: unknown
): Promise<PharmacyCheckResult> {
  const hospitalNumber = requireHospitalNumber(hospitalNumberInput);
  const facilityId = toNullableFacilityId(facilityIdInput);

  const uuids = await pharmacyRepo.findPharmacySummaryByHospitalNumber(hospitalNumber, facilityId);

  if (uuids.length === 0) {
    return {
      ok: true,
      status: "PATIENT_NOT_FOUND",
      hospital_number: hospitalNumber,
      patient_found: false,
      has_pharmacy: false,
      person_uuid: null,
      pharmacy_count: 0,
      last_pharmacy_visit: null,
      duplicate_hospital_number: false,
      uuids: [],
    };
  }

  const pharmacyCount = uuids.reduce((sum, u) => sum + u.pharmacy_count, 0);
  // Dates are YYYY-MM-DD strings, so a plain string sort finds the latest
  const lastVisit =
    uuids
      .map((u) => u.last_pharmacy_visit)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  return {
    ok: true,
    status: pharmacyCount > 0 ? "HAS_PHARMACY" : "NO_PHARMACY",
    hospital_number: hospitalNumber,
    patient_found: true,
    has_pharmacy: pharmacyCount > 0,
    person_uuid: uuids[0].person_uuid,
    pharmacy_count: pharmacyCount,
    last_pharmacy_visit: lastVisit,
    duplicate_hospital_number: uuids.length > 1,
    uuids,
  };
}
