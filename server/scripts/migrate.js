import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
dotenv.config({ path: path.join(root, '.env') });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL to a PostgreSQL connection string, then run this script.');
  console.error('Without DATABASE_URL the API uses embedded PostgreSQL and migrates on startup.');
  process.exit(1);
}

const sql = fs.readFileSync(path.join(root, 'db', 'migrations', '001_init.sql'), 'utf8');
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query(sql);
await client.end();
console.log('Migrations applied.');
