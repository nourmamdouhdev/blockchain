import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { getConfig } from './config.js';
import { closeDb, initDb } from './db.js';
import { ensureAdmin } from './services/auth.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
dotenv.config({ path: path.join(root, '.env') });

export async function start() {
  await initDb();
  await ensureAdmin();
  const app = createApp();
  const server = app.listen(getConfig().port, () => {
    console.log(`API listening on http://127.0.0.1:${getConfig().port}`);
  });
  return server;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  start().catch(async (error) => {
    console.error(error);
    await closeDb();
    process.exit(1);
  });
}
