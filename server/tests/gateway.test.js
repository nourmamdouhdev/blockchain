import request from 'supertest';
import { signToken } from '../src/lib/crypto.js';
import { failNextTransaction } from '../src/services/chain.js';
import { query } from '../src/db.js';
import { app, auth, loginAs, openElection, prepare, refresh, registerVoter } from './helpers.js';

beforeAll(prepare);
beforeEach(refresh);

async function votedBody(voterToken, electionId, candidate = 0) {
  const issued = await request(app).post(`/api/elections/${electionId}/token`).set(auth(voterToken));
  expect(issued.status).toBe(200);
  return {
    issued: issued.body,
    payload: {
      contractAddress: issued.body.contractAddress,
      candidate,
      tokenId: issued.body.tokenId,
      expiry: issued.body.expiry,
      signature: issued.body.signature,
    },
  };
}

describe('gateway', () => {
  it('T1 and T9 record one vote and return a receipt without a session', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId, 0);
    const vote = await request(app).post('/api/gateway/vote').send(payload);
    expect(vote.status).toBe(200);
    expect(vote.body.status).toBe('confirmed');
    expect(vote.body.txHash).toMatch(/^0x[a-f0-9]{64}$/);
    expect(vote.headers['set-cookie']).toBeUndefined();

    await request(app).post(`/api/elections/${election.electionId}/end`).set(auth(admin.body.token));
    const results = await request(app).get(`/api/elections/${election.electionId}/results`).set(auth(voter.token));
    expect(results.body.candidates.map((candidate) => candidate.votes)).toEqual([1, 0]);
  });

  it('T2 and T13 count a repeated token only once', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId, 0);
    const calls = await Promise.all([
      request(app).post('/api/gateway/vote').send(payload),
      request(app).post('/api/gateway/vote').send(payload),
      request(app).post('/api/gateway/vote').send({ ...payload, candidate: 1 }),
    ]);
    const successes = calls.filter((call) => call.status === 200);
    expect(successes).toHaveLength(1);
    expect(calls.some((call) => call.status === 400 && /already used/i.test(call.body.error))).toBe(true);
  });

  it('T3 and T12 reject a forged token and a token for another election', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId);
    const forged = await request(app)
      .post('/api/gateway/vote')
      .send({ ...payload, signature: `0x${'ab'.repeat(65)}` });
    expect(forged.status).toBe(400);

    const row = await query(`SELECT chain_election_id FROM elections WHERE election_id = $1`, [election.electionId]);
    const other = await signToken({
      contractAddress: payload.contractAddress,
      electionId: `0x${'22'.repeat(32)}`,
      tokenId: payload.tokenId,
      expiry: payload.expiry,
    });
    expect(row.rows[0].chain_election_id).not.toBe(`0x${'22'.repeat(32)}`);
    const wrongElection = await request(app).post('/api/gateway/vote').send({ ...payload, signature: other });
    expect(wrongElection.status).toBe(400);
    expect(wrongElection.body.error).toMatch(/Invalid token/i);
  });

  it('T11 rejects an expired token', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId);
    const expiry = Math.floor(Date.now() / 1000) - 5;
    const signature = await signToken({
      contractAddress: payload.contractAddress,
      electionId: (await query(`SELECT chain_election_id FROM elections WHERE election_id = $1`, [election.electionId]))
        .rows[0].chain_election_id,
      tokenId: `0x${'33'.repeat(32)}`,
      expiry,
    });
    const expired = await request(app).post('/api/gateway/vote').send({
      ...payload,
      tokenId: `0x${'33'.repeat(32)}`,
      expiry,
      signature,
    });
    expect(expired.status).toBe(400);
    expect(expired.body.error).toMatch(/expired/i);
  });

  it('T14 and T18 keep the token usable when submission fails', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId, 1);
    failNextTransaction();
    const failed = await request(app).post('/api/gateway/vote').send(payload);
    expect(failed.status).toBe(400);
    const retried = await request(app).post('/api/gateway/vote').send(payload);
    expect(retried.status).toBe(200);
    const again = await request(app).post('/api/gateway/vote').send(payload);
    expect(again.status).toBe(400);
  });

  it('T4 rejects a ballot after voting has ended', async () => {
    const admin = await loginAs('29001011234567', 'AdminPass123');
    const voter = await registerVoter();
    const election = await openElection(admin.body.token, [voter.nationalId]);
    const { payload } = await votedBody(voter.token, election.electionId);
    await request(app).post(`/api/elections/${election.electionId}/end`).set(auth(admin.body.token));
    const late = await request(app).post('/api/gateway/vote').send(payload);
    expect(late.status).toBe(409);
  });
});
