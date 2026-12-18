import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pool, waitForDb } from './pool.js';
import { log } from '../core/logger.js';

const here = dirname(fileURLToPath(import.meta.url));

export async function migrate({ quiet = false } = {}) {
  const ready = await waitForDb();
  if (!ready) throw new Error('database unreachable');
  const sql = await readFile(join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
  const { rows } = await pool.query(
    `SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  if (!quiet) log.info(`schema applied - ${rows[0].tables} tables in public schema`);
  return rows[0].tables;
}

if (process.argv[1] && process.argv[1].endsWith('migrate.js')) {
  migrate()
    .then(() => pool.end())
    .catch((err) => {
      log.error('migration failed', err.message);
      process.exit(1);
    });
}
