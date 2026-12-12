import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getConfig } from './config.js';

const migrationSql = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations', '001_init.sql'),
  'utf8',
);

let pool = null;
let pglite = null;

function wrap(result) {
  return {
    rows: result.rows,
    rowCount: result.rowCount ?? result.affectedRows ?? result.rows?.length ?? 0,
  };
}

export async function initDb({ memory = false } = {}) {
  const config = getConfig();
  if (config.databaseUrl && !memory) {
    pool = new pg.Pool({ connectionString: config.databaseUrl });
    await pool.query(migrationSql);
    return;
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const dir = memory ? undefined : config.pgliteDir || undefined;
  if (dir) fs.mkdirSync(dir, { recursive: true });
  pglite = new PGlite(dir);
  await pglite.exec(migrationSql);
}

export async function query(text, params = []) {
  if (pool) return wrap(await pool.query(text, params));
  if (!pglite) throw new Error('Database is not initialized.');
  return wrap(await pglite.query(text, params));
}

export async function withTransaction(fn) {
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn((text, params = []) => client.query(text, params).then(wrap));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  if (!pglite) throw new Error('Database is not initialized.');
  return pglite.transaction(async (tx) => fn((text, params = []) => tx.query(text, params).then(wrap)));
}

export async function resetDb() {
  await query(
    `TRUNCATE audit_logs, otp_codes, voter_eligibility, candidates, elections, users RESTART IDENTITY CASCADE`,
  );
}

export async function closeDb() {
  if (pool) await pool.end();
  if (pglite) await pglite.close();
  pool = null;
  pglite = null;
}
