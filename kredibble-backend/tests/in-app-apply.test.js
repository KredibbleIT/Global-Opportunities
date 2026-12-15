import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Applicant, Opportunity } from '../src/models/Platform.js';
import { signAdminToken, signToken } from '../src/middleware/auth.js';

// A listing with its own application link can also take applications in the app when staff turn on `inAppApply`. The app then shows
// "Apply in the app" under "Apply on the website", and the person's own note goes with the application. ALL DATA IS FAKE.
const api = (path) => `/api/v1${path}`;

describe('In-app applications beside the website link', () => {
  let adminCookie;
  let seeker;

  beforeEach(async () => {
    await Promise.all([Opportunity.deleteMany({}), Applicant.deleteMany({}), User.deleteMany({})]);
    const admin = await User.create({ name: 'Admin In App', email: 'admin.inapp@example.com', role: 'admin', passwordHash: 'x' });
    adminCookie = `kredibble_admin_token=${signAdminToken(admin)}`;
    seeker = await User.create({ name: 'Seeker In App', email: 'seeker.inapp@example.com', role: 'seeker', passwordHash: 'x', tokenVersion: 1, emailVerified: true });
  });

  const createListing = (fields = {}) => request(app)
    .post(api('/admin/opportunities'))
    .set('Cookie', adminCookie)
    .send({
      title: 'Example Partners Fellowship',
      company: 'Example Partners',
      type: 'fellowship',
      description: 'An example fellowship.',
      location: 'Remote',
      applyUrl: 'https://example.org/apply',
      ...fields,
    });

  it('is off unless staff turn it on, and staff can switch it either way', async () => {
    const off = await createListing().expect(201);
    expect(off.body.data.inAppApply).toBe(false);

    const on = await createListing({ title: 'Second Fellowship', inAppApply: true }).expect(201);
    expect(on.body.data.inAppApply).toBe(true);

    const switched = await request(app)
      .patch(api(`/admin/opportunities/${on.body.data.id}`))
      .set('Cookie', adminCookie)
      .send({ inAppApply: false })
      .expect(200);
    expect(switched.body.data.inAppApply).toBe(false);
  });

  it('refuses a value that is not true or false', async () => {
    await createListing({ inAppApply: 'yes' }).expect(400);
  });

  it('the app sees the switch on a published listing', async () => {
    const listing = await Opportunity.create({
      title: 'Published Fellowship', type: 'fellowship', company: 'Example Partners', location: 'Remote', description: 'About it',
      applyUrl: 'https://example.org/apply', inAppApply: true, status: 'published', moderationStatus: 'published', vetted: true,
    });
    const res = await request(app).get(api(`/opportunities/${listing._id}`)).set('Authorization', `Bearer ${signToken(seeker)}`).expect(200);
    expect(res.body.data.inAppApply).toBe(true);
  });

  it('keeps the note the person wrote with their application, and refuses one over 2000 characters', async () => {
    const listing = await Opportunity.create({
      title: 'Note Fellowship', type: 'fellowship', company: 'Example Partners', location: 'Remote', description: 'About it',
      applyUrl: 'https://example.org/apply', inAppApply: true, status: 'published', moderationStatus: 'published', vetted: true,
    });
    const bearer = `Bearer ${signToken(seeker)}`;

    await request(app).post(api(`/opportunities/${listing._id}/applicants`)).set('Authorization', bearer)
      .send({ coverLetter: 'x'.repeat(2001) })
      .expect(400);

    await request(app).post(api(`/opportunities/${listing._id}/applicants`)).set('Authorization', bearer)
      .send({ coverLetter: '  I have run a community legal clinic for three years.  ' })
      .expect(201);
    const saved = await Applicant.findOne({ opportunityId: listing._id }).lean();
    expect(saved.coverLetter).toBe('I have run a community legal clinic for three years.');

    const counted = await Opportunity.findById(listing._id).lean();
    expect(counted.applications.app).toBe(1);
  });
});
