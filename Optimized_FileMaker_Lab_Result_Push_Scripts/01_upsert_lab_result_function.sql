-- ============================================================================
-- upsert_lab_result()
--
-- Implements the workflow requested:
--   1. Look up test_id in laboratory_sample using patient_uuid + date_sample_collected
--   2. If a laboratory_result row already exists for that test_id, update its
--      date_result_reported and result_reported columns
--   3. Otherwise, insert a new laboratory_result row
--
-- ASSUMPTION: laboratory_sample has columns patient_uuid, date_sample_collected,
-- and test_id. Adjust the SELECT below if the real column names differ.
--
-- Requires the uuid-ossp extension for uuid_generate_v4().
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.upsert_lab_result(
    p_patient_uuid           character varying,
    p_date_sample_collected  date,
    p_date_result_reported   timestamp without time zone,
    p_result_reported        character varying,
    p_facility_id            integer
)
RETURNS TABLE (
    action                text,
    laboratory_result_id  bigint,
    test_id               integer
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_test_id     integer;
    v_result_id   bigint;
BEGIN
    ------------------------------------------------------------------------
    -- Step 1: resolve test_id from laboratory_sample
    ------------------------------------------------------------------------
    SELECT ls.test_id
      INTO v_test_id
      FROM public.laboratory_sample ls inner join laboratory_test lt on lt.id = ls.test_id
     WHERE ls.patient_uuid = p_patient_uuid
       AND ls.date_sample_collected::date = p_date_sample_collected
	   and lt.lab_test_id = 16
	   and ls.archived = 0 and lt.archived = 0
     ORDER BY ls.id DESC        -- if multiple samples match, take the most recent
     LIMIT 1;

    IF v_test_id IS NULL THEN
        RAISE EXCEPTION
            'No laboratory_sample found for patient_uuid=% and date_sample_collected=%',
            p_patient_uuid, p_date_sample_collected
            USING ERRCODE = 'no_data_found';   -- maps to SQLSTATE P0002
    END IF;

    ------------------------------------------------------------------------
    -- Prevent a race condition if two requests for the same test_id land
    -- at the same time. Lock is released automatically at COMMIT.
    ------------------------------------------------------------------------
    PERFORM pg_advisory_xact_lock(hashtext(v_test_id::text));

    ------------------------------------------------------------------------
    -- Step 2: try to update an existing laboratory_result row
    ------------------------------------------------------------------------
    UPDATE public.laboratory_result
       SET date_result_reported = p_date_result_reported,
           result_reported      = p_result_reported
     WHERE test_id = v_test_id
     RETURNING id INTO v_result_id;

    IF FOUND THEN
        RETURN QUERY SELECT 'updated'::text, v_result_id, v_test_id;
        RETURN;
    END IF;

    ------------------------------------------------------------------------
    -- Step 3: no existing row for this test_id -> insert a new one
    ------------------------------------------------------------------------
    INSERT INTO public.laboratory_result (
        uuid,
        patient_uuid,
        facility_id,
        test_id,
        result_reported,
        result_report,
        date_result_reported,
        archived,
        date_created,
        date_modified,
        created_by,
        modified_by
    ) VALUES (
        uuid_generate_v4()::text,
        p_patient_uuid,
        p_facility_id,
        v_test_id,
        p_result_reported,
        p_result_reported,   -- result_report mirrors result_reported per spec
        p_date_result_reported,
        0,
        now(),
        now(),
        'optimized_lab_ETL',
        'optimized_lab_ETL'
    )
    RETURNING id INTO v_result_id;

    RETURN QUERY SELECT 'inserted'::text, v_result_id, v_test_id;
END;
$$;
