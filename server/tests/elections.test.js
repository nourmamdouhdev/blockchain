import request from 'supertest';
import { query } from '../src/db.js';
import { failNextTokenWrite } from '../src/services/tokens.js';
import { app, auth, columnNames, loginAs, openElection, prepare, refresh, registerVoter } from './helpers.js';

beforeAll(prepare);
beforeEach(refresh);

describe('elections and tokens', () => {
  it('T7 denies a token to an ineligible voter and to a voter who already received one', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const outsider = await registerVoter({ nationalId: '29501011234561', email: 'out@vote.local' });
    const voter = await registerVoter({ nationalId: '29501011234562', email: 'in@vote.local', fullName: 'Mona Adel' });
    const election = await openElection(admin.body.token, ['29501011234562']);

    const denied = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(outsider.token));
    expect(denied.status).toBe(403);

    const first = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(voter.token));
    expect(first.status).toBe(200);
    expect(first.body.tokenId).toMatch(/^0x[a-f0-9]{64}$/);

    const second = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(voter.token));
    expect(second.status).toBe(409);

    const locked = await request(app)
      .post(`/api/elections/${election.electionId}/voters`)
      .set(auth(admin.body.token))
      .send({ nationalIds: ['29501011234561'] });
    expect(locked.status).toBe(409);
  });

  it('T8 refuses results while voting is open and returns them after close', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const early = await request(app).get(`/api/elections/${election.electionId}/results`).set(auth(voter.token));
    expect(early.status).toBe(403);
    expect(election.candidates.every((candidate) => candidate.votes === undefined)).toBe(true);

    await request(app).post(`/api/elections/${election.electionId}/end`).set(auth(admin.body.token));
    const closed = await request(app).get(`/api/elections/${election.electionId}/results`).set(auth(voter.token));
    expect(closed.status).toBe(200);
    expect(closed.body.candidates.map((candidate) => candidate.votes)).toEqual([0, 0]);
  });

  it('T15 rolls back token issuance when the database write fails', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    failNextTokenWrite();
    const failed = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(voter.token));
    expect(failed.status).toBe(500);
    const row = await query(`SELECT has_voted FROM voter_eligibility WHERE user_id IS NOT NULL AND election_id = $1`, [
      election.electionId,
    ]);
    expect(row.rows[0].has_voted).toBe(false);
    const retried = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(voter.token));
    expect(retried.status).toBe(200);
  });

  it('T20 keeps ballot choices, token ids, and voter transaction hashes out of the database', async () => {
    const columns = await columnNames();
    const names = columns.map((column) => column.column_name);
    for (const forbidden of ['token_id', 'selected_candidate', 'candidate_choice', 'vote_tx_hash', 'ballot']) {
      expect(names).not.toContain(forbidden);
    }

    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const token = await request(app)
      .post(`/api/elections/${election.electionId}/token`)
      .set(auth(voter.token));
    const cast = await request(app).post('/api/gateway/vote').send({
      contractAddress: token.body.contractAddress,
      candidate: 1,
      tokenId: token.body.tokenId,
      expiry: token.body.expiry,
      signature: token.body.signature,
    });
    expect(cast.status).toBe(200);

    const logs = await query(`SELECT action, tx_hash FROM audit_logs`);
    expect(logs.rows.some((row) => row.action === 'cast_vote' || row.tx_hash === cast.body.txHash)).toBe(false);
    expect(logs.rows.every((row) => row.tx_hash !== token.body.tokenId)).toBe(true);
    const stored = await query(`SELECT * FROM voter_eligibility`);
    const blob = JSON.stringify(stored.rows);
    expect(blob).not.toContain(token.body.tokenId);
  });
});
