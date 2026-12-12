import { spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import request from 'supertest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.NODE_ENV = 'test';
process.env.CHAIN_MODE = 'real';
process.env.RPC_URL = 'http://127.0.0.1:18545';
process.env.JWT_SECRET = 'integration-jwt';
process.env.NATIONAL_ID_SALT = 'integration-salt';
process.env.OTP_MAX_ATTEMPTS = '5';
process.env.BCRYPT_ROUNDS = '4';
process.env.CONFIRMATIONS = '1';
process.env.TOKEN_TTL_SECONDS = '900';
process.env.ADMIN_EMAIL = 'admin@vote.local';
process.env.ADMIN_PASSWORD = 'AdminPass123';
process.env.ADMIN_NATIONAL_ID = '29001011234567';
process.env.ADMIN_NAME = 'Election Admin';
process.env.RELAYER_PRIVATE_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
process.env.TOKEN_SIGNER_PRIVATE_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
delete process.env.DATABASE_URL;
delete process.env.SMTP_HOST;

let nodeProcess;

async function waitForRpc() {
  const started = Date.now();
  while (Date.now() - started < 90_000) {
    try {
      const response = await fetch(process.env.RPC_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      });
      if (response.ok) return;
    } catch {
      await delay(500);
    }
  }
  throw new Error('Hardhat node did not start.');
}

describe('local chain flow', () => {
  beforeAll(async () => {
    nodeProcess = spawn('npx hardhat node --hostname 127.0.0.1 --port 18545', {
      cwd: path.join(root, 'contracts'),
      shell: true,
      stdio: 'ignore',
    });
    await waitForRpc();
  }, 120_000);

  afterAll(async () => {
    if (nodeProcess?.pid) {
      spawn('taskkill', ['/F', '/T', '/PID', String(nodeProcess.pid)], { shell: true, stdio: 'ignore' });
    }
    const { closeDb } = await import('../src/db.js');
    await closeDb();
  });

  it('T9 T10 T14 T18 T19 run the full vote flow on Hardhat', async () => {
    const { createApp } = await import('../src/app.js');
    const { initDb, query } = await import('../src/db.js');
    const { ensureAdmin } = await import('../src/services/auth.js');
    const { signToken } = await import('../src/lib/crypto.js');
    const app = createApp();
    await initDb({ memory: true });
    await ensureAdmin();

    const adminLogin = await request(app).post('/api/auth/login').send({
      nationalId: '29001011234567',
      password: 'AdminPass123',
    });
    const adminOtp = await request(app).post('/api/auth/verify-otp').send({
      nationalId: '29001011234567',
      code: adminLogin.body.devOtp,
    });
    const adminToken = adminOtp.body.token;
    const auth = (token) => ({ Authorization: `Bearer ${token}` });

    const voters = [];
    for (let index = 0; index < 3; index += 1) {
      const nationalId = `3010101123456${index}`;
      await request(app).post('/api/auth/register').send({
        nationalId,
        email: `voter${index}@vote.local`,
        password: 'VoterPass123',
        fullName: `Voter ${index}`,
      });
      const login = await request(app).post('/api/auth/login').send({ nationalId, password: 'VoterPass123' });
      const otp = await request(app).post('/api/auth/verify-otp').send({ nationalId, code: login.body.devOtp });
      voters.push({ nationalId, token: otp.body.token });
    }

    const created = await request(app).post('/api/elections').set(auth(adminToken)).send({
      title: 'Faculty Council',
      description: 'Integration election',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(created.status).toBe(201);
    const id = created.body.electionId;
    const firstCandidate = await request(app)
      .post(`/api/elections/${id}/candidates`)
      .set(auth(adminToken))
      .send({ name: 'Amina', manifesto: 'A' });
    const secondCandidate = await request(app)
      .post(`/api/elections/${id}/candidates`)
      .set(auth(adminToken))
      .send({ name: 'Youssef', manifesto: 'B' });
    expect(firstCandidate.status).toBe(201);
    expect(secondCandidate.status).toBe(201);
    const registration = await request(app).post(`/api/elections/${id}/registration`).set(auth(adminToken));
    expect(registration.status).toBe(200);
    const imported = await request(app).post(`/api/elections/${id}/voters`).set(auth(adminToken)).send({
      nationalIds: voters.map((voter) => voter.nationalId),
    });
    expect(imported.status).toBe(200);
    const started = await request(app).post(`/api/elections/${id}/start`).set(auth(adminToken));
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('Voting');

    const issued = [];
    for (const [index, voter] of voters.entries()) {
      const token = await request(app).post(`/api/elections/${id}/token`).set(auth(voter.token));
      expect(token.status).toBe(200);
      issued.push({ ...token.body, candidate: index % 2 });
    }

    const bad = await request(app).post('/api/gateway/vote').send({
      contractAddress: issued[0].contractAddress,
      candidate: 9,
      tokenId: issued[0].tokenId,
      expiry: issued[0].expiry,
      signature: issued[0].signature,
    });
    expect(bad.status).toBe(400);

    const startedAt = Date.now();
    const votes = await Promise.all(
      issued.map((ballot) =>
        request(app).post('/api/gateway/vote').send({
          contractAddress: ballot.contractAddress,
          candidate: ballot.candidate,
          tokenId: ballot.tokenId,
          expiry: ballot.expiry,
          signature: ballot.signature,
        }),
      ),
    );
    const elapsed = Date.now() - startedAt;
    expect(votes.every((vote) => vote.status === 200)).toBe(true);

    const replay = await request(app).post('/api/gateway/vote').send({
      contractAddress: issued[0].contractAddress,
      candidate: issued[0].candidate,
      tokenId: issued[0].tokenId,
      expiry: issued[0].expiry,
      signature: issued[0].signature,
    });
    expect(replay.status).toBe(400);

    const chainRow = await query(`SELECT chain_election_id, contract_address FROM elections WHERE election_id = $1`, [id]);
    const expiredSignature = await signToken({
      contractAddress: chainRow.rows[0].contract_address,
      electionId: chainRow.rows[0].chain_election_id,
      tokenId: `0x${'44'.repeat(32)}`,
      expiry: Math.floor(Date.now() / 1000) - 30,
    });
    const expired = await request(app).post('/api/gateway/vote').send({
      contractAddress: chainRow.rows[0].contract_address,
      candidate: 0,
      tokenId: `0x${'44'.repeat(32)}`,
      expiry: Math.floor(Date.now() / 1000) - 30,
      signature: expiredSignature,
    });
    expect(expired.status).toBe(400);

    await request(app).post(`/api/elections/${id}/end`).set(auth(adminToken));
    await request(app).post(`/api/elections/${id}/publish`).set(auth(adminToken));
    const results = await request(app).get(`/api/elections/${id}/results`).set(auth(adminToken));
    const report = await request(app).get(`/api/elections/${id}/reconciliation`).set(auth(adminToken));
    expect(report.body.votesRecorded).toBe(3);
    expect(report.body.tokensIssued).toBe(3);
    expect(report.body.votesByCandidate).toEqual(results.body.candidates.map((candidate) => candidate.votes));

    const logs = await query(`SELECT tx_hash, action FROM audit_logs`);
    for (const vote of votes) {
      expect(logs.rows.some((row) => row.tx_hash === vote.body.txHash)).toBe(false);
    }

    const fs = await import('node:fs');
    fs.writeFileSync(
      path.join(root, 'measurements.json'),
      JSON.stringify(
        {
          network: 'hardhat-localhost',
          voters: 3,
          confirmationMs: elapsed,
          sampleReceipt: { txHash: votes[0].body.txHash, blockNumber: votes[0].body.blockNumber },
          tally: results.body.candidates.map((candidate) => ({ name: candidate.name, votes: candidate.votes })),
        },
        null,
        2,
      ),
    );
  }, 180_000);
});
