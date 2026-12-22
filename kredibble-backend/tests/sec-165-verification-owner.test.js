import request from 'supertest';
import { app } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { HirerAccount } from '../src/models/Profiles.js';
import { CompanyVerification, VerificationDoc } from '../src/models/Platform.js';

// SEC-165: company reviews belong to the company that asked, and the Desk's decision reaches its account. ALL DATA IS FAKE.
const api = (route) => `/api/v1${route}`;
const bearer = (person) => ['Authorization', `Bearer ${signToken(person)}`];
let serial = 0;

const makeUser = (name, role) => User.create({
  name, role, email: `sec165-${(serial += 1)}-${Date.now()}@example.com`, passwordHash: 'x', emailVerified: true,
});
const makeHirer = async (companyName) => {
  const user = await makeUser(`${companyName} Recruiter`, 'hirer');
  const account = await HirerAccount.create({ userId: user._id, companyName, industry: 'Technology', location: 'Accra' });
  return { user, account };
};

describe('SEC-165: company verification', () => {
  let mine;
  let other;
  let admin;

  const get = (route, person) => request(app).get(api(route)).set(...bearer(person));
  const post = (route, person, body) => request(app).post(api(route)).set(...bearer(person)).send(body);
  const decide = (review, overallStatus) =>
    request(app).patch(api(`/verification/companies/${review._id}`)).set(...bearer(admin)).send({ overallStatus }).expect(200);
  const statusOf = async (review) => (await CompanyVerification.findById(review._id).lean()).overallStatus;
  const isVerified = async (hirer) => (await HirerAccount.findById(hirer.account._id).lean()).verified;

  beforeEach(async () => {
    mine = await makeHirer('Sankofa Works');
    other = await makeHirer('Sankofa Foods');
    admin = await makeUser('Desk Admin', 'admin');
  });

  describe('who can read a review request', () => {
    let myReview;
    let otherReview;

    beforeEach(async () => {
      myReview = await CompanyVerification.create({ hirerId: mine.user._id, name: 'Sankofa Works', recruiterEmail: 'me@example.com' });
      otherReview = await CompanyVerification.create({ hirerId: other.user._id, name: 'Sankofa Foods' });
    });

    it('lists only the hirer\'s own request, also when a search matches both', async () => {
      for (const route of ['/verification/companies', '/verification/companies?q=Sankofa&limit=100']) {
        const res = await get(route, mine.user).expect(200);
        expect(res.body.data.map((item) => item.id)).toEqual([String(myReview._id)]);
        expect(res.body.pagination.total).toBe(1);
      }
    });

    it('keeps the owner\'s request readable, with the fields the app compares', async () => {
      const res = await get(`/verification/companies/${myReview._id}`, mine.user).expect(200);
      expect(res.body.data).toMatchObject({ hirerId: String(mine.user._id), overallStatus: 'pending', recruiterEmail: 'me@example.com' });
    });

    it('answers "not found" for another company\'s request', async () => {
      await get(`/verification/companies/${otherReview._id}`, mine.user).expect(404);
    });

    it('finds a request that is stored under the hirer\'s account id', async () => {
      const third = await makeHirer('Sankofa Labs');
      const review = await CompanyVerification.create({ hirerId: third.account._id, name: 'Sankofa Labs' });
      const res = await get('/verification/companies', third.user).expect(200);
      expect(res.body.data.map((item) => item.id)).toEqual([String(review._id)]);
    });

    it('still shows an admin every request', async () => {
      const res = await get('/verification/companies', admin).expect(200);
      expect(res.body.data).toHaveLength(2);
    });
  });

  describe('who can read and attach documents', () => {
    let myDoc;
    let otherDoc;
    let otherReview;

    beforeEach(async () => {
      myDoc = await VerificationDoc.create({ companyId: mine.user._id, key: 'orgId', fileName: 'https://files.example.com/mine.pdf' });
      otherDoc = await VerificationDoc.create({ companyId: other.user._id, key: 'orgId', fileName: 'https://files.example.com/other.pdf' });
      otherReview = await CompanyVerification.create({ hirerId: other.user._id, name: 'Sankofa Foods' });
    });

    it('lists only the hirer\'s own documents', async () => {
      const res = await get('/verification/documents', mine.user).expect(200);
      expect(res.body.data.map((item) => item.id)).toEqual([String(myDoc._id)]);
    });

    it('opens the hirer\'s own document and not another company\'s', async () => {
      await get(`/verification/documents/${myDoc._id}`, mine.user).expect(200);
      await get(`/verification/documents/${otherDoc._id}`, mine.user).expect(404);
    });

    it('refuses a document aimed at another company\'s request, on both routes', async () => {
      const body = { key: 'orgId', verificationCaseId: String(otherReview._id) };
      await post(`/verification/companies/${mine.user._id}/documents`, mine.user, body).expect(403);
      await post('/verification/documents', mine.user, body).expect(403);
      expect(await VerificationDoc.countDocuments()).toBe(2);
    });
  });

  describe('asking for a review', () => {
    it('answers 409 when the company already asked, whichever id the first request is stored under', async () => {
      await post('/verification/companies', mine.user, { name: 'Sankofa Works' }).expect(201);
      const again = await post('/verification/companies', mine.user, { name: 'Sankofa Works' }).expect(409);
      expect(again.body.error.message).toMatch(/already/i);

      await CompanyVerification.create({ hirerId: other.account._id, name: 'Sankofa Foods' });
      await post('/verification/companies', other.user, { name: 'Sankofa Foods' }).expect(409);
      expect(await CompanyVerification.countDocuments()).toBe(2);
    });

    it('answers 409, not 500, to the second of two requests sent at the same moment', async () => {
      await CompanyVerification.init();
      const replies = await Promise.all([1, 2, 3].map(() => post('/verification/companies', mine.user, { name: 'Sankofa Works' })));
      expect(replies.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    });
  });

  describe('the decision reaches the account', () => {
    it.each([['user id', 'user'], ['account id', 'account']])('marks the company verified when approved, stored under the %s', async (_label, key) => {
      const review = await CompanyVerification.create({ hirerId: mine[key]._id, name: 'Sankofa Works' });
      await decide(review, 'approved');
      expect(await isVerified(mine)).toBe(true);
      expect(await isVerified(other)).toBe(false);
    });

    it.each(['rejected', 'pending'])('takes the mark away when an approval becomes %s', async (next) => {
      const review = await CompanyVerification.create({ hirerId: mine.user._id, name: 'Sankofa Works' });
      await decide(review, 'approved');
      await decide(review, next);
      expect(await isVerified(mine)).toBe(false);
    });

    it('leaves the mark alone when the hirer only edits the request', async () => {
      const review = await CompanyVerification.create({ hirerId: mine.user._id, name: 'Sankofa Works' });
      await decide(review, 'approved');
      await request(app).patch(api(`/verification/companies/${review._id}`)).set(...bearer(mine.user))
        .send({ website: 'https://example.com', overallStatus: 'rejected' }).expect(200);
      expect(await isVerified(mine)).toBe(true);
    });
  });

  describe('a replacement document', () => {
    it.each([
      ['the company route', () => `/verification/companies/${mine.user._id}/documents`],
      ['the documents route', () => '/verification/documents'],
    ])('puts a rejected request back in the queue, through %s', async (_label, route) => {
      const review = await CompanyVerification.create({ hirerId: mine.user._id, name: 'Sankofa Works', overallStatus: 'rejected' });
      const otherReview = await CompanyVerification.create({ hirerId: other.user._id, name: 'Sankofa Foods', overallStatus: 'rejected' });
      await post(route(), mine.user, { key: 'orgId', fileName: 'https://files.example.com/new.pdf' }).expect(201);
      expect(await statusOf(review)).toBe('pending');
      expect(await statusOf(otherReview)).toBe('rejected');
    });

    it('does not undo an approval', async () => {
      const review = await CompanyVerification.create({ hirerId: mine.user._id, name: 'Sankofa Works', overallStatus: 'approved' });
      await post(`/verification/companies/${mine.user._id}/documents`, mine.user, { key: 'companyLogo' }).expect(201);
      expect(await statusOf(review)).toBe('approved');
    });
  });
});
