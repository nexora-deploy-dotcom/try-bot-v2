import pg from 'pg';
import { config } from '../config.js';
import { log } from '../core/logger.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseUrl?.includes('sslmode=require') || /neon\.tech/.test(config.databaseUrl ?? '')
    ? { rejectUnauthorized: false }
    : undefined,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15_000,
});

pool.on('error', (err) => log.error('postgres pool error', err.message));

export async function query(text, params = []) {
  const started = Date.now();
  const res = await pool.query(text, params);
  const ms = Date.now() - started;
  if (ms > 1500) log.warn(`slow query (${ms}ms)`, text.slice(0, 120));
  return res;
}

export async function one(text, params = []) {
  const res = await query(text, params);
  return res.rows[0] ?? null;
}

export async function many(text, params = []) {
  const res = await query(text, params);
  return res.rows;
}

/** Run fn inside a transaction. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function waitForDb(attempts = 20, delayMs = 3000) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      return true;
    } catch (err) {
      log.warn(`db not ready (${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return false;
}
