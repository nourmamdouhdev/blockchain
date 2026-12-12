import request from 'supertest';
import { createApp } from '../src/app.js';
import { initDb, query, resetDb } from '../src/db.js';
import { ensureAdmin } from '../src/services/auth.js';
import { resetChain } from '../src/services/chain.js';

export const app = createApp();

export async function prepare() {
  await initDb({ memory: true });
}

export async function refresh() {
  await resetDb();
  resetChain();
  await ensureAdmin();
}

export async function loginAs(nationalId, password) {
  const login = await request(app).post('/api/auth/login').send({ nationalId, password });
  if (!login.body.devOtp) return login;
  const otp = await request(app).post('/api/auth/verify-otp').send({ nationalId, code: login.body.devOtp });
  return otp;
}

export function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

export async function registerVoter({
  nationalId = '29501011234561',
  email = 'voter@vote.local',
  fullName = 'Nour Hassan',
} = {}) {
  await request(app).post('/api/auth/register').send({
    nationalId,
    email,
    password: 'VoterPass123',
    fullName,
  });
  const session = await loginAs(nationalId, 'VoterPass123');
  return { nationalId, token: session.body.token, user: session.body.user };
}

export async function openElection(adminToken, nationalIds) {
  const created = await request(app)
    .post('/api/elections')
    .set(auth(adminToken))
    .send({
      title: 'Student Union 2026',
      description: 'One seat on the council',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() + 3_600_000).toISOString(),
    });
  const id = created.body.electionId;
  await request(app).post(`/api/elections/${id}/candidates`).set(auth(adminToken)).send({
    name: 'Amina Nabil',
    manifesto: 'Longer library hours',
  });
  await request(app).post(`/api/elections/${id}/candidates`).set(auth(adminToken)).send({
    name: 'Youssef Adel',
    manifesto: 'Open labs on Fridays',
  });
  await request(app).post(`/api/elections/${id}/registration`).set(auth(adminToken));
  await request(app).post(`/api/elections/${id}/voters`).set(auth(adminToken)).send({ nationalIds });
  const started = await request(app).post(`/api/elections/${id}/start`).set(auth(adminToken));
  return started.body;
}

export async function columnNames() {
  const result = await query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  return result.rows;
}
