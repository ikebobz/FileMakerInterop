# eac-api

Starter TypeScript + Express API scaffold with layered architecture:
- repositories
- services
- controllers
- routes
- shared error handling middleware

## Quick start

1. Copy environment file:
   - `.env.example` -> `.env`
2. Install dependencies:
   - `npm install`
3. Run in development:
   - `npm run dev`
4. Build:
   - `npm run build`
5. Start compiled app:
   - `npm run start`

## Structure

See `src/` for API implementation split by feature (`eac`, `session`, `lab`).

## Pharmacy check

`POST /api/pharmacy/check` reports whether a hospital number has records in `hiv_art_pharmacy`.

Headers: `Content-Type: application/json`, `x-api-key: <PHARMACY_API_KEY>`

Body:

```json
{ "hospital_number": "IKD/001/2024", "facility_id": 1759 }
```

`facility_id` is optional. The response always includes `ok`; on success `status` is one of
`HAS_PHARMACY`, `NO_PHARMACY` or `PATIENT_NOT_FOUND`, along with `person_uuid`, `pharmacy_count`,
`last_pharmacy_visit`, `duplicate_hospital_number` and a per-uuid breakdown in `uuids`.
Errors return `ok: false` with `status` (`BAD_REQUEST`, `UNAUTHORIZED`, `NOT_CONFIGURED`,
`SERVER_ERROR`) and an `error` message.

The route refuses all requests until `PHARMACY_API_KEY` is set in `.env`.

## Enrollment check

`POST /api/enrollment/check` reports whether a hospital number exists in `patient_person` and,
if so, whether that patient has an active row in `hiv_enrollment`. Same headers, body and API key
as the pharmacy check.

On success `status` is one of `ENROLLED`, `NOT_ENROLLED` or `PATIENT_NOT_FOUND`. The response
includes `person_uuid`, a `patient` object (uuid, hospital number, names, sex, date of birth and
facility, where those columns exist), the latest active `enrollment` row with all its columns,
`enrollment_count`, `duplicate_hospital_number` and a per-uuid breakdown in `uuids`.
Errors use the same `ok: false` shape as the pharmacy check.

## Lab results from FileMaker

`/api/lab` records the NIMR **Adult Lab Test Results Form** in the LAMIS lab tables
(`laboratory_order` → `laboratory_test` → `laboratory_sample` / `laboratory_result`).
Every call needs `x-api-key: <LAB_API_KEY>`. Run `sql/lab_import_setup.sql` once first.

Results usually arrive days or weeks after the sample, and not all at once. So FileMaker pushes the
**same form (same `fmp_record_id`) as often as it likes**, and the API merges each push:

| When | What FileMaker sends | What the API does |
|---|---|---|
| Sample collected | `tests_ordered`, no results | Creates the order, then one test (status 1) and one sample per test. Status `PENDING`. |
| Some results back | the results it has, with `result_date` | Adds a result to each matching test and sets it to status 5. Status `PARTIAL`. |
| Last result back | e.g. viral load | Adds it. Status `COMPLETE`. |
| Value corrected | the new value | Updates that result row in place; the old value goes to `fmp_lab_result_history`. |
| Same data again | anything unchanged | Nothing written; `changed: false`. |

- **Blank fields never delete a result.** An empty field just means "not back yet".
- **Each result can have its own date.** `{"value": "<20", "result_date": "2025-09-15"}` overrides the form-level `result_date`.
- **Tests added later join the same order.** A test first seen on a later push gets its own test and sample in the original order.
- **Samples already logged in LAMIS are reused.** If a lab user logged the sample directly in LAMIS (same patient, test and collection date, no result yet), the API links to that test instead of creating a duplicate. Turn this off with `LAB_ADOPT_EXISTING_SAMPLES=false`.
- **Specimen date/time corrections** in FileMaker move the order and the samples this API created.
- **A record can't change patient.** A different hospital number on an existing record returns `409 PATIENT_CHANGED`.
- **Skipping the first push is fine.** A first push that already has results creates the tests, samples and results in one go.

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/lab/results` | Create or update one form. `?dry_run=true` checks everything and rolls back. 201 if anything changed, 200 if not. |
| POST | `/api/lab/results/batch` | Up to 500 forms. Each succeeds or fails on its own (207 if any fail). |
| GET | `/api/lab/results/:fmpRecordId` | What LAMIS holds for the form: per-test result or pending. |
| GET | `/api/lab/pending?min_days_waiting=14` | Ordered tests that still have no result (to chase, or for FileMaker to re-push). |
| GET | `/api/lab/mappings` | Field names FileMaker may use, their LAMIS `lab_test_id` and accepted units. |

### Body

```json
{
  "fmp_record_id": "LR-000123",
  "hospital_number": "0084390",
  "date_of_birth": "26-01-2015",
  "specimen_date": "22/08/2025",
  "specimen_time": "09:15",
  "visit_type": "Followup",
  "tests_ordered": ["viral_load", "cd4", "hemoglobin"],
  "result_date": "24/08/2025",
  "results": {
    "cd4": 512,
    "hemoglobin": { "value": 132, "unit": "g/L" },
    "viral_load": ""
  },
  "lab_staff": "OKAFOR",
  "physician": "RABIU"
}
```

- **Required:** `fmp_record_id`, `hospital_number` and `specimen_date`. `result_date` is required once any result has a value.
- **Optional:** `facility_id`, `patient_uuid`, `sample_number`, `collected_by` and `comments`.
- **Dates:** `YYYY-MM-DD` or day-first `DD/MM/YYYY`. US `MM/DD/YYYY` is not supported.
- **`date_of_birth` / `patient_uuid`:** use these to choose between patients that share a hospital number; otherwise the API returns `409 PATIENT_AMBIGUOUS` with the candidates.
- **Viral load:** `<20`, `<50` and `<400` are stored as 10, 25 and 200 (the form's rule). `TND` needs `detection_limit`.
- **`visit_type`:** sets the viral load indication. Baseline → 1391, Followup → 301, Post EAC → 302.
- **Unit conversion:** mg/dL, g/L and similar are converted to the unit LAMIS stores, and the original is kept in `result_report`.
- **Mapping:** field names and `lab_test_id`s are defined in `src/config/labMapping.ts`. Fields with no LAMIS test (HBV DNA, TPHA, Anti-HBs …) come back in `skipped`.

Response: `ok`, `status` (`PENDING` / `PARTIAL` / `COMPLETE`), `changed`, `lab_order_id`, `pending_fields`, and
`items[]`, which gives per test the `action` (`PENDING_CREATED`, `RESULT_ADDED`, `RESULT_UPDATED`, `UNCHANGED`, `STILL_PENDING` …) and LAMIS ids.
Errors use the same `{ ok: false, status, error, details? }` shape as the other endpoints.
`filemaker/lab_push_script.txt` is a ready-made FileMaker script.
