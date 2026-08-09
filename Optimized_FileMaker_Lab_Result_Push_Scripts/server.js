// ============================================================================
// Lab ETL API
//
// A thin, authenticated HTTP layer over the upsert_lab_result() Postgres
// function, designed to be called from a FileMaker script via
// "Insert from URL" with cURL options (POST + JSON body).
// ============================================================================

require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL, // e.g. postgres://user:pass@host:5432/dbname
});

const API_KEY = process.env.LAB_ETL_API_KEY;

// --- simple API key auth -----------------------------------------------
function checkApiKey(req, res, next) {
  const key = req.get('X-API-Key');
  if (!API_KEY || !key || key !== API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// --- endpoint -------------------------------------------------------------
app.post('/api/lab-results', checkApiKey, async (req, res) => {
  const {
    patient_uuid,
    date_sample_collected,
    date_result_reported,
    result_reported,
    facility_id,
  } = req.body || {};

  const missing = [];
  if (!patient_uuid) missing.push('patient_uuid');
  if (!date_sample_collected) missing.push('date_sample_collected');
  if (!date_result_reported) missing.push('date_result_reported');
  if (!result_reported) missing.push('result_reported');
  if (facility_id === undefined || facility_id === null) missing.push('facility_id');

  if (missing.length) {
    return res.status(400).json({
      error: `Missing required field(s): ${missing.join(', ')}`,
    });
  }

  try {
    const { rows } = await pool.query(
      'SELECT * FROM public.upsert_lab_result($1, $2, $3, $4, $5)',
      [patient_uuid, date_sample_collected, date_result_reported, result_reported, facility_id]
    );

    const result = rows[0]; // { action: 'updated' | 'inserted', laboratory_result_id, test_id }
    return res.status(200).json(result);
  } catch (err) {
    // SQLSTATE P0002 = no_data_found, raised when no matching laboratory_sample exists
    if (err.code === 'P0002') {
      return res.status(404).json({ error: err.message });
    }
    console.error('upsert_lab_result failed:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/healthz', (_req, res) => res.status(200).send('ok'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Lab ETL API listening on port ${PORT}`));
