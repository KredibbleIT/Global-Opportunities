import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User, RefreshToken } from '../src/models/User.js';
import { SeekerProfile, HirerAccount } from '../src/models/Profiles.js';
import { clearGoogleKeyCache, GOOGLE_CERTS_URL } from '../src/lib/google-auth.js';

// "Continue with Google". Tokens are signed with a key made here and served in place of Google's. ALL DATA IS FAKE.

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test-key' }] };

const idToken = (claims = {}, options = {}) => jwt.sign(
  { sub: 'google-1', email: 'ama.fake@gmail.com', email_verified: true, given_name: 'Ama', family_name: 'Fake', ...claims },
  options.key ?? privateKey,
  { algorithm: 'RS256', keyid: 'test-key', audience: env.googleClientId, issuer: 'https://accounts.google.com', expiresIn: '5m', ...options.sign },
);
const google = (body) => request(app).post('/api/v1/auth/google').send(body);
const details = { role: 'seeker', dateOfBirth: '2000-05-04' };

const realFetch = globalThis.fetch;
beforeEach(() => {
  clearGoogleKeyCache();
  globalThis.fetch = jest.fn(async (url) => {
    expect(String(url)).toBe(GOOGLE_CERTS_URL);
    return new Response(JSON.stringify(jwks), { status: 200 });
  });
});
afterEach(() => { globalThis.fetch = realFetch; });

describe('Google sign-in', () => {
  it('asks a first-time person for role and date of birth, then makes the account, and signs them in next time', async () => {
    const first = await google({ idToken: idToken() });
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ needsDetails: true, profile: { email: 'ama.fake@gmail.com', firstName: 'Ama', lastName: 'Fake' } });
    expect(await User.countDocuments()).toBe(0);

    const made = await google({ idToken: idToken(), ...details });
    expect(made.status).toBe(200);
    expect(made.body.data.token).toBeTruthy();
    expect(made.body.data.refreshToken).toBeTruthy();
    expect(made.body.data.user).toMatchObject({ email: 'ama.fake@gmail.com', name: 'Ama Fake', role: 'seeker', emailVerified: true });
    expect(made.body.data.user.googleId).toBeUndefined();
    expect(await SeekerProfile.countDocuments()).toBe(1);

    const again = await google({ idToken: idToken() });
    expect(again.body.data.user.id).toBe(made.body.data.user.id);
    expect(await User.countDocuments()).toBe(1);
  });

  it('makes a hirer account, and refuses someone under 16', async () => {
    const young = await google({ idToken: idToken(), role: 'seeker', dateOfBirth: `${new Date().getUTCFullYear() - 10}-01-01` });
    expect(young.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);

    const hirer = await google({ idToken: idToken(), role: 'hirer', dateOfBirth: '1990-01-01' });
    expect(hirer.status).toBe(200);
    expect(await HirerAccount.countDocuments()).toBe(1);
    expect((await google({ idToken: idToken(), role: 'admin', dateOfBirth: '1990-01-01' })).status).toBe(400);
  });

  it.each([
    ['another app\'s token', () => idToken({}, { sign: { audience: 'someone-else' } })],
    ['another issuer', () => idToken({}, { sign: { issuer: 'https://evil.example.com' } })],
    ['an expired token', () => idToken({}, { sign: { expiresIn: -60 } })],
    ['a forged signature', () => idToken({}, { key: other.privateKey })],
    ['an unverified email', () => idToken({ email_verified: false })],
    ['not a token', () => 'nonsense'],
  ])('refuses %s', async (_label, make) => {
    const res = await google({ idToken: make(), ...details });
    expect(res.status).toBe(401);
    expect(await User.countDocuments()).toBe(0);
  });

  const existing = (overrides = {}) => User.create({ name: 'Ama Fake', email: 'ama.fake@gmail.com', role: 'seeker', passwordHash: 'x', emailVerified: true, ...overrides });

  it('links a verified account with the same email and keeps its password', async () => {
    const user = await existing();
    const res = await google({ idToken: idToken() });
    expect(res.body.data.user.id).toBe(String(user._id));
    const saved = await User.findById(user._id).select('+googleId');
    expect(saved.googleId).toBe('google-1');
    expect(saved.passwordHash).toBe('x');
  });

  it('drops the password and sessions of an account whose email was never verified', async () => {
    const user = await existing({ emailVerified: false });
    await RefreshToken.create({ userId: user._id, tokenHash: 'someone-elses', expiresAt: new Date(Date.now() + 60000) });
    expect((await google({ idToken: idToken() })).status).toBe(200);
    const saved = await User.findById(user._id);
    expect(saved.passwordHash).toBeUndefined();
    expect(saved.tokenVersion).toBe(1);
    expect(await RefreshToken.countDocuments({ tokenHash: 'someone-elses' })).toBe(0);
  });

  it('does not link by email when Google does not run that mailbox', async () => {
    await existing({ email: 'ama.fake@example.com' });
    const res = await google({ idToken: idToken({ email: 'ama.fake@example.com' }) });
    expect(res.status).toBe(409);
  });

  it('refuses staff and suspended accounts', async () => {
    await existing({ role: 'admin' });
    expect((await google({ idToken: idToken() })).status).toBe(403);
    await User.deleteMany({});
    const user = await existing();
    await SeekerProfile.create({ userId: user._id, profession: 'Test', status: 'suspended' });
    expect((await google({ idToken: idToken() })).status).toBe(403);
  });

  it('says Google sign-in is unavailable when Google\'s keys cannot be read', async () => {
    globalThis.fetch = jest.fn(async () => new Response('no', { status: 500 }));
    expect((await google({ idToken: idToken() })).status).toBe(503);
  });

  it('tells a Google-only account how to get the password that deleting it needs', async () => {
    const made = await google({ idToken: idToken(), ...details });
    const res = await request(app).delete('/api/v1/auth/me')
      .set('Authorization', `Bearer ${made.body.data.token}`)
      .send({ password: 'Whatever123', confirmation: 'DELETE MY ACCOUNT' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Forgot password/);
  });
});
