/** Error carrying an HTTP status, matching what errorHandler expects. */
export class ValidationError extends Error {
  status = 400;
}

/** Trimmed hospital number, or a ValidationError if missing/blank. */
export function requireHospitalNumber(value: unknown): string {
  const hospitalNumber = typeof value === "string" ? value.trim() : "";
  if (!hospitalNumber) {
    throw new ValidationError("hospital_number is required");
  }
  return hospitalNumber;
}

/** Optional integer facility id: "", null and undefined mean "all facilities". */
export function toNullableFacilityId(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new ValidationError("facility_id must be an integer");
  }
  return parsed;
}
