import { jest } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { User, RefreshToken } from '../src/models/User.js';

let mongoServer;
let server;
jest.setTimeout(60000);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  
  await mongoose.connect(uri);
  server = app.listen(0);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
  server.close();
});

beforeEach(async () => {
  await User.deleteMany({});
  await RefreshToken.deleteMany({});
  
  const UserConstructor = mongoose.model('User');
  await UserConstructor.create({
    email: 'test53@example.com',
    emailNormalized: 'test53@example.com',
    passwordHash: '$2a$12$0Vmq9Y7r73XzqNej22SIa.sHaSNvNahF8aDpHB3xdngsNnRWy80LW', // 'password123'
    name: 'Test 53 User',
    role: 'seeker',
    emailVerified: true
  });
});

const signIn = async () => {
  const login = await request(server).post('/api/auth/login').send({ email: 'test53@example.com', password: 'password123' });
  expect(login.status).toBe(200);
  return login.body.data.refreshToken;
};
const refresh = (refreshToken) => request(server).post('/api/auth/refresh').send({ refreshToken });

// SEC-164: when the reply to a refresh is lost (the app closes, the signal drops), the phone still has the old token. Using it again counted
// as theft, so one dropped reply signed the person out on every device. One retry is allowed while the replacement was never used.
describe('SEC-164: a phone that never got the reply to its refresh', () => {
  it('may use its old token once more, and stays signed in, as do the other devices', async () => {
    const otherDevice = await signIn();
    const rt1 = await signIn();
    expect((await refresh(rt1)).status).toBe(200); // this reply is lost

    const retry = await refresh(rt1);

    expect(retry.status).toBe(200);
    expect(retry.body.data.token).toBeDefined();
    expect((await refresh(retry.body.data.refreshToken)).status).toBe(200);
    expect((await refresh(otherDevice)).status).toBe(200);
  });

  it('gets one retry only: a third use is a replay and ends every session', async () => {
    const otherDevice = await signIn();
    const rt1 = await signIn();
    await refresh(rt1);
    const retry = await refresh(rt1);

    expect((await refresh(rt1)).status).toBe(401);
    expect((await refresh(retry.body.data.refreshToken)).status).toBe(401);
    expect((await refresh(otherDevice)).status).toBe(401);
  });

  it('a thief who takes the retry is caught when the owner comes back', async () => {
    const stolen = await signIn();
    const owners = (await refresh(stolen)).body.data.refreshToken; // the owner did get this one
    const thief = await refresh(stolen);
    expect(thief.status).toBe(200);

    expect((await refresh(owners)).status).toBe(401);
    expect((await refresh(thief.body.data.refreshToken)).status).toBe(401);
  });

  it('is not given after signing out, or once the old token has expired', async () => {
    const signedOut = await signIn();
    const replacement = (await refresh(signedOut)).body.data.refreshToken;
    await request(server).post('/api/auth/logout').send({ refreshToken: replacement });
    expect((await refresh(signedOut)).status).toBe(401);

    const old = await signIn();
    await refresh(old);
    await RefreshToken.updateMany({ replacedBy: { $ne: null } }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refresh(old)).status).toBe(401);
  });

  it('is not given to a deleted account, and leaves the replacement as it was', async () => {
    const rt1 = await signIn();
    await refresh(rt1);
    await User.updateOne({ email: 'test53@example.com' }, { $set: { role: 'deleted' } });
    expect((await refresh(rt1)).status).toBe(401);
    expect(await RefreshToken.countDocuments({ revokedAt: null })).toBe(1);
  });
});

describe('SEC-053: Refresh Token family revocation', () => {
  it('allows two devices to refresh independently', async () => {
    const res1 = await request(server).post('/api/auth/login').send({ email: 'test53@example.com', password: 'password123' });
    expect(res1.status).toBe(200);
    const rt1 = res1.body.data.refreshToken;

    const res2 = await request(server).post('/api/auth/login').send({ email: 'test53@example.com', password: 'password123' });
    expect(res2.status).toBe(200);
    const rt2 = res2.body.data.refreshToken;

    const ref1 = await request(server).post('/api/auth/refresh').send({ refreshToken: rt1 });
    expect(ref1.status).toBe(200);

    const ref2 = await request(server).post('/api/auth/refresh').send({ refreshToken: rt2 });
    expect(ref2.status).toBe(200);
  });

  it('revokes the whole family if a token is replayed after its replacement was used', async () => {
    const rt1 = await signIn();
    const rt2 = (await refresh(rt1)).body.data.refreshToken;
    const rt3 = (await refresh(rt2)).body.data.refreshToken;

    expect((await refresh(rt1)).status).toBe(401);
    expect((await refresh(rt3)).status).toBe(401);
  });

  it('rejects malformed refresh body with 400', async () => {
    const res = await request(server).post('/api/auth/refresh').send({ refreshToken: { invalid: 'type' } });
    expect(res.status).toBe(400);
  });

  it('SEC-099: POST /auth/logout revokes the refresh token', async () => {
    const login = await request(server).post('/api/auth/login').send({ email: 'test53@example.com', password: 'password123' });
    const rt = login.body.data.refreshToken;
    expect(rt).toBeDefined();

    const logoutRes = await request(server).post('/api/auth/logout').send({ refreshToken: rt });
    expect(logoutRes.status).toBe(204);

    const refRes = await request(server).post('/api/auth/refresh').send({ refreshToken: rt });
    expect(refRes.status).toBe(401);
  });
});
