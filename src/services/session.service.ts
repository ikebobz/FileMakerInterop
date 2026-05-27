import { pool } from "../config/db";
import * as sessionRepo from "../repositories/session.repository";

export async function addSession(input: any) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const session = await sessionRepo.createSession(client, input);
    await client.query("COMMIT");
    return session;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}