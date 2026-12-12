import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { getConfig } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { asDate, generateOtp, hashNationalId, hashOtp, hashPassword, newId, verifyPassword } from '../lib/crypto.js';
import { sendOtp } from './mail.js';

async function clearExpiredLock(user) {
  if (user.locked_until && asDate(user.locked_until).getTime() <= Date.now()) {
    await query(`UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1`, [user.user_id]);
    user.failed_attempts = 0;
    user.locked_until = null;
  }
}

async function registerFailure(user, action) {
  const config = getConfig();
  const attempts = Number(user.failed_attempts) + 1;
  const locked = attempts >= config.otpMaxAttempts;
  await query(
    `UPDATE users SET failed_attempts = $1, locked_until = $2 WHERE user_id = $3`,
    [attempts, locked ? new Date(Date.now() + config.lockoutMinutes * 60 * 1000) : null, user.user_id],
  );
  await audit(user.user_id, action);
  if (locked) {
    await audit(user.user_id, 'account_locked');
    throw new HttpError(423, 'Account is temporarily locked.');
  }
}

export async function registerUser({ nationalId, email, password, fullName, role = 'voter' }) {
  const existing = await query(
    `SELECT user_id FROM users WHERE email = $1 OR national_id_hash = $2`,
    [email.toLowerCase(), hashNationalId(nationalId)],
  );
  if (existing.rows.length) throw new HttpError(409, 'An account with these details already exists.');

  const userId = newId();
  const nationalHash = hashNationalId(nationalId);
  await query(
    `INSERT INTO users (user_id, national_id_hash, full_name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, nationalHash, fullName, email.toLowerCase(), await hashPassword(password), role],
  );
  await query(
    `UPDATE voter_eligibility SET user_id = $1 WHERE national_id_hash = $2 AND user_id IS NULL`,
    [userId, nationalHash],
  );
  await audit(userId, 'register');
  return { userId };
}

export async function ensureAdmin() {
  const config = getConfig();
  if (!config.adminEmail || !config.adminPassword || !config.adminNationalId) return;
  const found = await query(`SELECT user_id FROM users WHERE email = $1`, [config.adminEmail.toLowerCase()]);
  if (found.rows.length) return;
  await registerUser({
    nationalId: config.adminNationalId,
    email: config.adminEmail,
    password: config.adminPassword,
    fullName: config.adminName,
    role: 'admin',
  });
}

export async function login({ nationalId, password }) {
  const found = await query(`SELECT * FROM users WHERE national_id_hash = $1`, [hashNationalId(nationalId)]);
  const user = found.rows[0];
  if (!user) throw new HttpError(401, 'Invalid credentials.');
  await clearExpiredLock(user);
  if (user.locked_until && asDate(user.locked_until).getTime() > Date.now()) {
    throw new HttpError(423, 'Account is temporarily locked.');
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    await registerFailure(user, 'login_failed');
    throw new HttpError(401, 'Invalid credentials.');
  }

  const config = getConfig();
  const code = generateOtp();
  await query(`DELETE FROM otp_codes WHERE user_id = $1`, [user.user_id]);
  await query(
    `INSERT INTO otp_codes (id, user_id, code_hash, expires_at) VALUES ($1, $2, $3, $4)`,
    [newId(), user.user_id, hashOtp(code), new Date(Date.now() + config.otpTtlSeconds * 1000)],
  );
  const delivery = await sendOtp(user.email, code);
  return {
    message: 'OTP sent.',
    ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {}),
  };
}

export async function verifyOtp({ nationalId, code }) {
  const found = await query(`SELECT * FROM users WHERE national_id_hash = $1`, [hashNationalId(nationalId)]);
  const user = found.rows[0];
  if (!user) throw new HttpError(401, 'Invalid OTP.');
  await clearExpiredLock(user);
  if (user.locked_until && asDate(user.locked_until).getTime() > Date.now()) {
    throw new HttpError(423, 'Account is temporarily locked.');
  }

  const otp = await query(
    `SELECT * FROM otp_codes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [user.user_id],
  );
  const row = otp.rows[0];
  const expired = !row || asDate(row.expires_at).getTime() < Date.now();
  const mismatch = !row || row.code_hash !== hashOtp(code);
  if (expired || mismatch) {
    await registerFailure(user, 'otp_failed');
    throw new HttpError(401, 'Invalid OTP.');
  }

  await query(`DELETE FROM otp_codes WHERE user_id = $1`, [user.user_id]);
  await query(`UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1`, [user.user_id]);
  const token = jwt.sign({ sub: user.user_id, role: user.role }, getConfig().jwtSecret, { expiresIn: '8h' });
  return {
    token,
    user: { userId: user.user_id, fullName: user.full_name, email: user.email, role: user.role },
  };
}
