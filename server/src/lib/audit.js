import { query } from '../db.js';
import { newId } from './crypto.js';
import { HttpError } from './errors.js';

const ALLOWED = new Set([
  'register',
  'login_failed',
  'account_locked',
  'otp_failed',
  'election_created',
  'candidate_added',
  'voter_list_imported',
  'phase_changed',
]);

export async function audit(userId, action, txHash = null) {
  if (!ALLOWED.has(action)) {
    throw new HttpError(500, 'This action cannot be written to the audit log.');
  }
  if (txHash && !['election_created', 'candidate_added', 'phase_changed'].includes(action)) {
    throw new HttpError(500, 'Transaction hashes are stored only for administrator chain actions.');
  }
  await query(
    `INSERT INTO audit_logs (log_id, user_id, action, tx_hash) VALUES ($1, $2, $3, $4)`,
    [newId(), userId, action, txHash],
  );
}
