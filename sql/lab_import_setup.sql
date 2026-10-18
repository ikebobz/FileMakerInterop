-- Tables the /api/lab endpoints use to track FileMaker lab forms across pushes.
-- Run once in the LAMIS database (the one DB_NAME points at). Safe to re-run.

-- One row per FileMaker lab form
CREATE TABLE IF NOT EXISTS public.fmp_lab_import (
    fmp_record_id   varchar(100) PRIMARY KEY,
    patient_uuid    varchar(64)  NOT NULL,
    hospital_number varchar(255) NOT NULL,
    lab_order_id    bigint,
    specimen_date   date         NOT NULL,
    specimen_time   varchar(5),
    status          varchar(10)  NOT NULL,          -- PENDING | PARTIAL | COMPLETE
    payload         jsonb        NOT NULL,          -- last body FileMaker sent
    revision        integer      NOT NULL DEFAULT 1,
    created_at      timestamptz  NOT NULL DEFAULT now(),
    updated_at      timestamptz  NOT NULL DEFAULT now(),  -- last time anything changed
    last_seen_at    timestamptz  NOT NULL DEFAULT now()   -- last time FileMaker pushed it
);
CREATE INDEX IF NOT EXISTS ix_fmp_lab_import_status ON public.fmp_lab_import (status, specimen_date);

-- One row per test on the form, linked to the LAMIS test/sample it created or adopted
CREATE TABLE IF NOT EXISTS public.fmp_lab_import_item (
    fmp_record_id        varchar(100) NOT NULL REFERENCES public.fmp_lab_import (fmp_record_id)
                                      DEFERRABLE INITIALLY DEFERRED,
    field_key            varchar(50)  NOT NULL,     -- e.g. viral_load, cd4
    lab_test_id          integer      NOT NULL,     -- laboratory_labtest.id
    laboratory_test_id   bigint       NOT NULL UNIQUE,
    laboratory_sample_id bigint       NOT NULL,
    adopted              boolean      NOT NULL DEFAULT false,  -- true = sample was logged in LAMIS, not created here
    created_at           timestamptz  NOT NULL DEFAULT now(),
    updated_at           timestamptz  NOT NULL DEFAULT now(),
    PRIMARY KEY (fmp_record_id, field_key)
);

-- Every time a result already in LAMIS is changed by a later push
CREATE TABLE IF NOT EXISTS public.fmp_lab_result_history (
    id                   bigserial PRIMARY KEY,
    fmp_record_id        varchar(100) NOT NULL,
    field_key            varchar(50)  NOT NULL,
    laboratory_result_id bigint       NOT NULL,
    old_value            varchar(255),
    new_value            varchar(255) NOT NULL,
    old_result_date      date,
    new_result_date      date         NOT NULL,
    revision             integer      NOT NULL,
    changed_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_fmp_lab_result_history_record ON public.fmp_lab_result_history (fmp_record_id);

-- Speeds up matching results to samples already logged in LAMIS
CREATE INDEX IF NOT EXISTS ix_laboratory_test_patient_labtest
    ON public.laboratory_test (patient_uuid, lab_test_id) WHERE archived = 0;

-- Optional, recommended: run the API as a limited login instead of postgres.
-- CREATE ROLE eac_api LOGIN PASSWORD 'change-me';
-- GRANT SELECT ON public.patient_person, public.laboratory_labtest TO eac_api;
-- GRANT SELECT, INSERT, UPDATE ON public.laboratory_order, public.laboratory_test,
--       public.laboratory_sample, public.laboratory_result,
--       public.fmp_lab_import, public.fmp_lab_import_item, public.fmp_lab_result_history TO eac_api;
-- GRANT USAGE ON SEQUENCE public.laboratory_order_id_seq, public.laboratory_test_id_seq,
--       public.laboratory_sample_id_seq, public.laboratory_result_id_seq,
--       public.fmp_lab_result_history_id_seq TO eac_api;
-- (plus whatever the pharmacy/enrollment/EAC endpoints need)
