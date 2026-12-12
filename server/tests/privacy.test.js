import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { columnNames, prepare } from './helpers.js';

beforeAll(prepare);

describe('T20 schema', () => {
  it('matches the design tables and omits ballot secrets', async () => {
    const columns = await columnNames();
    const byTable = {};
    for (const column of columns) {
      byTable[column.table_name] ||= [];
      byTable[column.table_name].push(column.column_name);
    }
    expect(Object.keys(byTable).sort()).toEqual(
      ['audit_logs', 'candidates', 'elections', 'otp_codes', 'users', 'voter_eligibility'].sort(),
    );
    const joined = Object.values(byTable).flat().join(' ');
    expect(joined).not.toMatch(/token_id|selected_candidate|candidate_choice|vote_tx/);

    const sql = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations', '001_init.sql'),
      'utf8',
    );
    expect(sql).toMatch(/national_id_hash/);
    expect(sql).not.toMatch(/CREATE TABLE[^\(]*token/i);
  });
});
