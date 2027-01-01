import request from 'supertest';
import { app } from '../src/app.js';
import { User, StaffMember, AuditLog } from '../src/models/User.js';
import { HirerAccount } from '../src/models/Profiles.js';
import { Opportunity } from '../src/models/Platform.js';
import { Notification } from '../src/models/Content.js';
import { signAdminToken } from '../src/middleware/auth.js';
import { invalidateTogglesCache } from '../src/lib/permissions.js';

// An employer heard when their posting was rejected (SEC-151) but never when it was approved. ALL DATA IS FAKE.

let sequence = 0;
const makeUser = (role, name) => {
  sequence += 1;
  const email = `approved-${role}-${sequence}-${Date.now()}@example.com`;
  return User.create({ name, email, emailNormalized: email, role, emailVerified: true, passwordHash: 'x' });
};

describe('an employer is told when their posting is approved', () => {
  let cookie;
  let staff;
  let hirer;

  const makePosting = (fields = {}) => Opportunity.create({
    title: 'Junior Data Analyst', type: 'job', company: 'Test Holdings', location: 'Accra', description: 'Analyse data.',
    createdBy: hirer._id, hirerId: hirer._id, moderationStatus: 'pending', ...fields,
  });
  const patch = (posting, body) => request(app).patch(`/api/v1/admin/opportunities/${posting._id}`).set('Cookie', cookie).send(body).expect(200);
  const noticesFor = (user) => Notification.find({ userId: user._id }).sort({ createdAt: 1 }).lean();
  const approve = { vetted: true, moderationStatus: 'published' };

  beforeEach(async () => {
    invalidateTogglesCache();
    staff = await makeUser('admin', 'Test Moderator');
    await StaffMember.create({ userId: staff._id, name: staff.name, email: staff.email, roles: ['super_admin'], status: 'active' });
    cookie = `kredibble_admin_token=${signAdminToken(staff)}`;
    hirer = await makeUser('hirer', 'Test Recruiter');
    await HirerAccount.create({ userId: hirer._id, companyName: 'Test Holdings', industry: 'Finance', location: 'Accra' });
  });

  it('in the app and as a push, only them, and it is audited', async () => {
    const posting = await makePosting();
    await patch(posting, approve);

    const notices = await noticesFor(hirer);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ title: 'Your posting is live', type: 'opportunity', audience: 'user' });
    expect(notices[0].message).toContain('"Junior Data Analyst" was approved');
    const audit = await AuditLog.findOne({ action: 'opportunity.update', resourceId: posting._id }).lean();
    expect(audit.metadata).toMatchObject({ status: 'published', hirerNotified: true });
  });

  it('finds them when the posting names their company account instead', async () => {
    const account = await HirerAccount.findOne({ userId: hirer._id });
    await patch(await makePosting({ hirerId: account._id, createdBy: staff._id }), approve);
    expect(await noticesFor(hirer)).toHaveLength(1);
    expect(await noticesFor(staff)).toHaveLength(0);
  });

  it('once: approving again or editing a live posting says nothing more', async () => {
    const posting = await makePosting();
    await patch(posting, approve);
    await patch(posting, approve);
    await patch(posting, { location: 'Kumasi' });
    expect(await noticesFor(hirer)).toHaveLength(1);
  });

  it('after an earlier rejection too', async () => {
    const posting = await makePosting();
    await patch(posting, { moderationStatus: 'rejected', rejectionReason: 'incomplete' });
    await patch(posting, approve);
    expect((await noticesFor(hirer)).map((notice) => notice.title)).toEqual(['Your posting was not approved', 'Your posting is live']);
  });

  it('but not for an edit that leaves it waiting, nor for a listing staff wrote themselves', async () => {
    await patch(await makePosting(), { location: 'Kumasi' });
    await patch(await makePosting({ createdBy: staff._id, hirerId: undefined }), approve);
    expect(await Notification.countDocuments({ type: 'opportunity' })).toBe(0);
  });
});
