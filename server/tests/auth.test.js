import request from 'supertest';
import { app, auth, loginAs, prepare, refresh, registerVoter } from './helpers.js';

beforeAll(prepare);
beforeEach(refresh);

describe('authentication', () => {
  it('T6 locks the account after repeated wrong OTP codes', async () => {
    await registerVoter();
    const login = await request(app).post('/api/auth/login').send({
      nationalId: '29501011234561',
      password: 'VoterPass123',
    });
    expect(login.status).toBe(200);
    let last;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = login.body.devOtp === '000000' ? '111111' : '000000';
      last = await request(app).post('/api/auth/verify-otp').send({
        nationalId: '29501011234561',
        code: wrong,
      });
    }
    expect(last.status).toBe(423);
    const again = await request(app).post('/api/auth/login').send({
      nationalId: '29501011234561',
      password: 'VoterPass123',
    });
    expect(again.status).toBe(423);
  });

  it('T16 rejects protected routes without a valid JWT', async () => {
    const missing = await request(app).get('/api/elections');
    expect(missing.status).toBe(401);
    const voter = await registerVoter();
    const forbidden = await request(app).post('/api/elections').set(auth(voter.token)).send({
      title: 'Should fail',
      startTime: new Date().toISOString(),
      endTime: new Date(Date.now() + 1000).toISOString(),
    });
    expect(forbidden.status).toBe(403);
    const junk = await request(app).get('/api/elections').set(auth('not-a-jwt'));
    expect(junk.status).toBe(401);
  });

  it('T17 rejects malformed input and SQL injection strings', async () => {
    const malformed = await request(app).post('/api/auth/login').send({});
    expect(malformed.status).toBe(400);
    const injected = await request(app).post('/api/auth/login').send({
      nationalId: "' OR 1=1 --",
      password: 'anything',
    });
    expect(injected.status).toBe(400);

    const admin = await loginAs('29001011234567', 'AdminPass123');
    const created = await request(app)
      .post('/api/elections')
      .set(auth(admin.body.token))
      .send({
        title: "'; DROP TABLE users; --",
        description: '1; DELETE FROM users',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3_600_000).toISOString(),
      });
    expect(created.status).toBe(201);
    const stillThere = await request(app).get('/api/elections').set(auth(admin.body.token));
    expect(stillThere.status).toBe(200);
    expect(stillThere.body[0].title).toBe("'; DROP TABLE users; --");
  });

  it('issues a JWT only after the correct OTP', async () => {
    const created = await request(app).post('/api/auth/register').send({
      nationalId: '29501011234561',
      email: 'voter@vote.local',
      password: 'VoterPass123',
      fullName: 'Nour Hassan',
    });
    expect(created.status).toBe(201);
    const session = await loginAs('29501011234561', 'VoterPass123');
    expect(session.status).toBe(200);
    expect(session.body.token).toBeTruthy();
    expect(session.body.user.role).toBe('voter');
  });
});
