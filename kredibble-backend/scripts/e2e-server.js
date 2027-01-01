/**
 * Starts the API for the admin Playwright suite against a throwaway in-memory
 * MongoDB that holds exactly one admin account. Nothing is persisted and no real
 * database is touched, so it runs the same on a laptop and on a CI runner.
 *
 *   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD  admin to seed (defaults match tests/admin.e2e.spec.ts)
 *   PORT                                  defaults to 4000
 *   CORS_ORIGIN                           defaults to the admin dev servers: :3000 (real API run) and :3100 (mock run)
 *
 * Test-only: it refuses to run with NODE_ENV=production.
 */
import bcrypt from 'bcryptjs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

if (process.env.NODE_ENV === 'production') {
  console.error('e2e-server is test-only and will not start with NODE_ENV=production');
  process.exit(1);
}

const mongo = await MongoMemoryServer.create();
// Set before the app's config loads; dotenv never overrides variables that are already set.
process.env.NODE_ENV = 'development';
process.env.DATABASE_URL = mongo.getUri();
process.env.PORT ||= '4000';
process.env.CORS_ORIGIN ||= 'http://localhost:3000,http://localhost:3100';
// One Playwright suite from one IP would otherwise trip the API rate limits (see env.isE2E).
process.env.E2E_SERVER = '1';
// Never reach real third-party services from the e2e API, whatever .env holds:
// empty values make email a no-op, approving a posting leave its WordPress sync "pending" (not configured),
// and the assistant unable to call an AI provider. Uploads are saved to a throwaway temp folder.
process.env.UPLOAD_DIR = path.join(os.tmpdir(), `kredibble-e2e-uploads-${process.pid}`);
for (const key of [
  'RESEND_API_KEY',
  'WORDPRESS_SYNC_BASE_URL', 'WORDPRESS_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY',
]) {
  process.env[key] = '';
}

const { app } = await import('../src/app.js');
const { connectToDatabase } = await import('../src/lib/mongodb.js');
const { User, StaffMember } = await import('../src/models/User.js');
const { env } = await import('../src/config/env.js');
const { initSocket } = await import('../src/socket.js');

await connectToDatabase();
const adminUser = await User.create({
  name: 'E2E Admin',
  email: process.env.E2E_ADMIN_EMAIL || 'test-admin@kredibble.com',
  role: 'admin',
  emailVerified: true,
  passwordHash: await bcrypt.hash(process.env.E2E_ADMIN_PASSWORD || 'Password123', 12),
});

const { SeekerProfile, HirerAccount } = await import('../src/models/Profiles.js');
const { CompanyVerification } = await import('../src/models/Platform.js');

// One of each record the dashboard's directory pages list (tests/admin.e2e.spec.ts).
const seeker = await User.create({ name: 'E2E Seeker', email: 'e2e-seeker@kredibble.com', role: 'seeker', passwordHash: 'x' });
await SeekerProfile.create({ userId: seeker._id, profession: 'Data Analyst', country: 'Ghana' });
const hirer = await User.create({ name: 'E2E Recruiter', email: 'e2e-hirer@kredibble.com', role: 'hirer', passwordHash: 'x' });
const account = await HirerAccount.create({
  userId: hirer._id,
  companyName: 'E2E Holdings',
  industry: 'Finance',
  location: 'Accra',
  // SEC-151: the posting review page shows who to contact.
  recruiterName: 'E2E Recruiter',
  recruiterEmail: 'recruiting@e2e-holdings.example',
  recruiterPhone: '+233 20 000 1515',
});
await CompanyVerification.create({ hirerId: account._id, name: 'E2E Holdings', overallStatus: 'pending' });

// Team directory (List pages smoke): one staff row so the members table has
// a row with a detail link. The brand-copy test runs against mock staff only.
const staffUser = await User.create({ name: 'E2E Support', email: 'e2e-support@kredibble.com', role: 'seeker', passwordHash: 'x' });
await StaffMember.create({
  userId: staffUser._id,
  name: 'E2E Support',
  email: 'e2e-support@kredibble.com',
  roles: ['support'],
  role: 'Support',
  status: 'active',
  joinedDate: '2026-10-01',
});

const { Report } = await import('../src/models/Community.js');

// Reports queue (SEC-077 Task 4).
await Report.create({
  targetType: 'post',
  targetLabel: 'E2E Reported Post',
  reporterName: 'E2E Reporter',
  reason: 'Scam / Fraud',
  details: 'E2E report details',
  date: '04 Oct 2026',
  status: 'open',
});

const { Event } = await import('../src/models/Platform.js');

// Events (SEC-077 Task 5).
await Event.create({
  title: 'E2E Career Fair',
  hirer: 'E2E Holdings',
  location: 'Accra',
  dateTime: '20 Nov 2026, 10:00 AM GMT',
  capacity: 50,
  attendeesCount: 5,
  status: 'upcoming',
});

const { Grant, GrantApplication } = await import('../src/models/Platform.js');

// Grants (SEC-077 Task 6).
const grant = await Grant.create({
  title: 'E2E Seed Fund',
  hirer: 'E2E Holdings',
  sector: 'Agriculture',
  fundingPool: 10000,
  // The pending application below reserves its 2,000, as applying through the app does (SEC-060, SEC-157).
  allocated: 2000,
  status: 'open',
});
await GrantApplication.create({ grantId: grant._id, applicantName: 'E2E Applicant', requestedAmount: 2000 });

const { Article } = await import('../src/models/Content.js');

// Career resources (SEC-157): one published article, so the real-API list has a row to open.
await Article.create({
  title: 'E2E Career Guide',
  category: 'Career Planning',
  duration: '4 min read',
  summary: 'A seeded article for the admin tests.',
  content: 'First paragraph.\n\nSecond paragraph.',
  status: 'published',
});

const { Channel, ChannelPost, CommunityMembership } = await import('../src/models/Community.js');

// Community moderation (SEC-077 Task 8). The channel itself is flagged so the
// channels list template test has a flagged row in real-API mode.
const channel = await Channel.create({
  name: 'E2E Builders',
  category: 'Tech',
  owner: 'E2E Owner',
  followers: '12 followers',
  postsCount: 1,
  status: 'flagged',
});
await ChannelPost.create({
  channelId: channel._id,
  authorName: 'E2E Poster',
  body: 'E2E spam post',
  date: '04 Oct 2026',
  flagged: true,
});

// A channel as the app creates it: no written owner and no follower text, so the dashboard has to work both out
// (tests/channel-feed-posts.spec.ts, which removes the flagged post).
const appChannel = await Channel.create({ name: 'E2E App Channel', category: 'Careers', createdBy: hirer._id, postsCount: 2 });
await CommunityMembership.create([
  { channelId: appChannel._id, userId: hirer._id, role: 'admin', status: 'active' },
  { channelId: appChannel._id, userId: seeker._id, status: 'active' },
]);
await ChannelPost.create([
  { channelId: appChannel._id, authorId: seeker._id, authorName: 'E2E Seeker', body: 'E2E flagged feed post', flagged: true },
  { channelId: appChannel._id, authorId: hirer._id, authorName: 'E2E Recruiter', body: 'E2E ordinary feed post', link: 'https://example.com/guide', linkText: 'Read the guide' },
]);

const { VerificationDoc } = await import('../src/models/Platform.js');

// Verification review (SEC-077 Task 10): its own company, so approving it can't
// disturb the "E2E Holdings is pending" directory test.
const reviewer = await User.create({ name: 'E2E Verify Owner', email: 'e2e-verify@kredibble.com', role: 'hirer', passwordHash: 'x' });
const reviewAccount = await HirerAccount.create({ userId: reviewer._id, companyName: 'E2E Verify Co', industry: 'Logistics', location: 'Tema' });
const reviewCase = await CompanyVerification.create({
  hirerId: reviewAccount._id,
  name: 'E2E Verify Co',
  industry: 'Logistics',
  companySize: '11-50',
  location: 'Tema',
  website: 'https://verify.example.com',
  companyEmail: 'hello@verify.example.com',
  recruiterName: 'E2E Recruiter Two',
  recruiterRole: 'HR Lead',
  recruiterEmail: 'hr@verify.example.com',
  submittedDate: '03 Oct 2026',
  overallStatus: 'pending',
});
const { Opportunity } = await import('../src/models/Platform.js');

// Opportunity moderation (SEC-077 Task 11). Posted by E2E Holdings' hirer, as the app records it (SEC-151).
await Opportunity.create({
  title: 'E2E Pending Role',
  type: 'job',
  company: 'E2E Holdings',
  location: 'Accra',
  description: 'E2E posting description',
  workType: 'Remote',
  salary: 'GHS 5,000',
  moderationStatus: 'pending',
  vetted: false,
  createdBy: hirer._id,
  hirerId: hirer._id,
  deadline: new Date('2027-03-31T00:00:00Z'),
  applyUrl: 'https://e2e-holdings.example/careers/pending-role',
});

await VerificationDoc.create([
  { companyId: reviewAccount._id, verificationCaseId: reviewCase._id, key: 'businessReg', label: 'E2E Business Registration', fileName: 'registration.pdf' },
  { companyId: reviewAccount._id, verificationCaseId: reviewCase._id, key: 'orgId', label: 'E2E Organisation ID', fileName: 'org-id.pdf' },
  { companyId: reviewAccount._id, verificationCaseId: reviewCase._id, key: 'companyLogo', label: 'E2E Company Logo', fileName: 'logo.png' },
  { companyId: reviewAccount._id, verificationCaseId: reviewCase._id, key: 'proofOfOrg', label: 'E2E Proof of Organisation', fileName: 'tax-certificate.pdf' },
]);

if (process.env.E2E_SEED === 'demo') {
  const { seedDemoData } = await import('../src/lib/demo-seed.js');
  const summary = await seedDemoData({ adminUser });
  console.log(
    `[e2e-server] Demo seed loaded (${summary.staffCount} staff, ${summary.listingCount} listings, ${summary.partnerCount} partners, ${summary.ambassadorCount} ambassadors, ${summary.beneficiaryCount} beneficiaries, ${summary.socialPostCount} social posts)`
  );
}

const server = http.createServer(app);
initSocket(server);
server.listen(env.port, () => {
  console.log(`e2e API listening on http://localhost:${env.port}/api`);
});

const shutdown = async () => {
  server.close();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
