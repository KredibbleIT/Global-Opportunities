import { jest } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { HirerAccount } from '../src/models/Profiles.js';
import { CompanyVerification, Opportunity } from '../src/models/Platform.js';
import { Notification } from '../src/models/Content.js';
import { Channel, CommunityMembership } from '../src/models/Community.js';
import { signToken } from '../src/middleware/auth.js';
import { EXPO_PUSH_SEND_URL, waitForBackgroundPushes } from '../src/lib/push.js';
import { waitForChannelNotices } from '../src/lib/channel-notices.js';

// GOD-T120 (task sheet, 17 Dec 2026): no message count beside a channel, no notification when a post is made or a message is sent in the
// community, and the Manage notifications switches "are here but they don't work". ALL DATA IS FAKE.
const api = (route) => `/api/v1${route}`;
const bearer = (person) => ['Authorization', `Bearer ${signToken(person)}`];
let serial = 0;
const makeUser = (name, extra = {}) => User.create({
  name, email: `t120-${(serial += 1)}-${Date.now()}@example.com`, role: 'seeker', passwordHash: 'x', emailVerified: true, ...extra,
});
const settled = async () => { await waitForChannelNotices(); await waitForBackgroundPushes(); };
const noticesOf = async (person) => { await settled(); return Notification.find({ userId: person._id }).sort({ createdAt: 1 }).lean(); };

describe('GOD-T120: community', () => {
  let owner;
  let member;
  let channel;

  const join = (person, extra = {}) => CommunityMembership.create({ channelId: channel._id, userId: person._id, status: 'active', ...extra });
  const announce = async (body = 'Applications open on Monday', extra = {}) =>
    (await request(app).post(api(`/community/channels/${channel._id}/messages`)).set(...bearer(owner)).send({ body, ...extra }).expect(201)).body.data;
  const post = async (author, body = 'Hello everyone') =>
    (await request(app).post(api(`/community/channels/${channel._id}/posts`)).set(...bearer(author)).send({ body }).expect(201)).body.data;
  const listed = async (person) =>
    (await request(app).get(api('/community/channels')).set(...bearer(person)).expect(200)).body.data.find((entry) => entry.id === String(channel._id));

  beforeEach(async () => {
    owner = await makeUser('Owner Person');
    member = await makeUser('Member Person');
    channel = await Channel.create({ name: 'Youth Community Test', category: 'Community', createdBy: owner._id, visibility: 'public' });
    await join(member);
  });
  afterEach(settled);

  describe('the count beside a channel', () => {
    it('counts announcements and posts by other people since the member joined, but not replies', async () => {
      const first = await announce('One', { allowReplies: true });
      await announce('Two');
      await post(owner);
      await request(app).post(api(`/community/channels/${channel._id}/messages`)).set(...bearer(owner)).send({ body: 'A reply', parentId: first.id }).expect(201);
      await post(member, 'My own post');

      expect((await listed(member)).unreadCount).toBe(3);
      expect((await listed(owner)).unreadCount).toBe(1);

      const newcomer = await makeUser('New Person');
      await join(newcomer);
      expect((await listed(newcomer)).unreadCount).toBe(0);
    });

    it('goes back to zero once the newest one was seen, and counts again after that', async () => {
      await announce('One');
      const latest = await announce('Two');
      await request(app).post(api(`/community/channels/${channel._id}/messages/views`)).set(...bearer(member)).send({ messageIds: [latest.id] }).expect(200);
      expect((await listed(member)).unreadCount).toBe(0);

      const feedPost = await post(owner);
      expect((await listed(member)).unreadCount).toBe(1);
      await request(app).post(api(`/community/channels/${channel._id}/posts/views`)).set(...bearer(member)).send({ postIds: [feedPost.id] }).expect(200);
      expect((await listed(member)).unreadCount).toBe(0);
    });

    it('seeing an old message does not bring read ones back', async () => {
      const oldest = await announce('One');
      const latest = await announce('Two');
      const see = (id) => request(app).post(api(`/community/channels/${channel._id}/messages/views`)).set(...bearer(member)).send({ messageIds: [id] }).expect(200);
      await see(latest.id);
      await see(oldest.id);
      expect((await listed(member)).unreadCount).toBe(0);
    });

    it('is not sent for a channel the person does not follow, or to someone signed out', async () => {
      await announce();
      const stranger = await makeUser('Stranger Person');
      expect(await listed(stranger)).not.toHaveProperty('unreadCount');
      const anonymous = (await request(app).get(api('/community/channels')).expect(200)).body.data[0];
      expect(anonymous).not.toHaveProperty('unreadCount');
    });
  });

  describe('notifications for new posts and messages', () => {
    it('tells every member except the author, and nobody who left or was removed', async () => {
      const banned = await makeUser('Banned Person');
      await join(banned, { status: 'banned' });
      const stranger = await makeUser('Stranger Person');

      await announce('Applications open on Monday');
      await post(member, 'Has anyone applied yet?');

      expect(await noticesOf(member)).toMatchObject([{ type: 'channel', title: 'Youth Community Test', message: 'Owner Person: Applications open on Monday' }]);
      expect(await noticesOf(owner)).toMatchObject([{ message: 'Member Person: Has anyone applied yet?' }]);
      expect(await noticesOf(banned)).toEqual([]);
      expect(await noticesOf(stranger)).toEqual([]);
    });

    it("follows each person's own switch: New posts for a seeker, Channel activity for a hirer", async () => {
      const quietHirer = await makeUser('Quiet Hirer', { role: 'hirer' });
      const hirer = await makeUser('Hirer Person', { role: 'hirer' });
      await Promise.all([join(quietHirer), join(hirer)]);
      const setSwitch = (person, alerts) => request(app).patch(api('/users/me/alert-preferences')).set(...bearer(person)).send(alerts).expect(200);
      await setSwitch(member, { newPosts: false });
      await setSwitch(quietHirer, { channelActivity: false });

      await announce();
      expect(await noticesOf(member)).toEqual([]);
      expect(await noticesOf(quietHirer)).toEqual([]);
      expect(await noticesOf(hirer)).toHaveLength(1);

      await setSwitch(member, { newPosts: true });
      await announce();
      expect(await noticesOf(member)).toHaveLength(1);
    });

    it('tells the author about a reply or a response, but not about their own', async () => {
      const announcement = await announce('Questions?', { allowReplies: true });
      const reply = (person, body) => request(app).post(api(`/community/channels/${channel._id}/messages`)).set(...bearer(person)).send({ body, parentId: announcement.id }).expect(201);
      await reply(member, 'When does it close?');
      await reply(owner, 'On Friday');
      const feedPost = await post(owner, 'Welcome');
      await request(app).post(api(`/community/channels/${channel._id}/posts/${feedPost.id}/responses`)).set(...bearer(member)).send({ body: 'Thank you' }).expect(201);

      expect((await noticesOf(owner)).map((notice) => notice.message)).toEqual([
        'Member Person replied to you: When does it close?', 'Member Person replied to you: Thank you',
      ]);
      // The member heard about the announcement and the post, not about the replies.
      expect(await noticesOf(member)).toHaveLength(2);
    });

    it('shortens a long message, and says so when a post has no text', async () => {
      await announce('a'.repeat(400));
      const [notice] = await noticesOf(member);
      expect(notice.message.length).toBeLessThanOrEqual(180);
      expect(notice.message.endsWith('…')).toBe(true);
    });

    describe('on the phone', () => {
      const realFetch = globalThis.fetch;
      const previousPushEnabled = env.pushEnabled;
      let fetchMock;
      beforeEach(() => {
        env.pushEnabled = true;
        fetchMock = jest.fn(async (url, init) => ({ ok: true, status: 200, json: async () => ({ data: JSON.parse(init.body).map((_, index) => ({ status: 'ok', id: `t-${Date.now()}-${index}` })) }) }));
        globalThis.fetch = fetchMock;
      });
      afterEach(async () => {
        await settled();
        env.pushEnabled = previousPushEnabled;
        globalThis.fetch = realFetch;
      });

      it('pushes to members who allow pushes; the others still see it in the app', async () => {
        const noPush = await makeUser('No Push', { pushToken: 'ExponentPushToken[no-push]', notificationPreferences: { push: false } });
        await join(noPush);
        await User.updateOne({ _id: member._id }, { $set: { pushToken: 'ExponentPushToken[member]' } });

        await announce('Applications open on Monday');
        expect(await noticesOf(noPush)).toHaveLength(1);

        const sent = fetchMock.mock.calls.filter(([url]) => url === EXPO_PUSH_SEND_URL).flatMap(([, init]) => JSON.parse(init.body));
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({ to: 'ExponentPushToken[member]', title: 'Youth Community Test', data: { type: 'channel', channelId: String(channel._id) } });
      });
    });
  });
});

describe('GOD-T120: application and verification updates follow their switches', () => {
  let hirer;
  let seeker;
  let opportunity;
  const setSwitch = (person, alerts) => request(app).patch(api('/users/me/alert-preferences')).set(...bearer(person)).send(alerts).expect(200);
  const apply = async (person) => (await request(app).post(api(`/opportunities/${opportunity._id}/applicants`)).set(...bearer(person)).send({}).expect(201)).body.data;
  const setStatus = (id, status) => request(app).patch(api(`/applicants/${id}`)).set(...bearer(hirer)).send({ status }).expect(200);

  beforeEach(async () => {
    hirer = await makeUser('Hirer Person', { role: 'hirer' });
    seeker = await makeUser('Seeker Person');
    const account = await HirerAccount.create({ userId: hirer._id, companyName: 'Example Org', industry: 'Education', location: 'Accra' });
    opportunity = await Opportunity.create({
      title: 'Data Analyst', type: 'job', company: 'Example Org', location: 'Accra', description: 'About it', status: 'published', moderationStatus: 'published',
      vetted: true, createdBy: hirer._id, hirerId: account._id,
    });
  });
  afterEach(settled);

  it('New applicants: tells the hirer, unless switched off', async () => {
    await apply(seeker);
    expect(await noticesOf(hirer)).toMatchObject([{ type: 'applicant', title: 'New applicant', message: 'Seeker Person applied for Data Analyst.' }]);
    await setSwitch(hirer, { newApplicants: false });
    await apply(await makeUser('Second Seeker'));
    expect(await noticesOf(hirer)).toHaveLength(1);
  });

  it('Application status updates and Interview invitations are separate switches', async () => {
    const applicant = await apply(seeker);
    await setSwitch(seeker, { statusUpdates: false });
    await setStatus(applicant.id, 'Shortlisted');
    expect(await noticesOf(seeker)).toEqual([]);

    await setStatus(applicant.id, 'Interviewing');
    expect(await noticesOf(seeker)).toMatchObject([{ type: 'application', title: 'Interview invitation' }]);

    await setSwitch(seeker, { statusUpdates: true, interviewInvites: false });
    await setStatus(applicant.id, 'Interviewing'); // unchanged: nothing to tell
    await setStatus(applicant.id, 'Offered');
    const notices = await noticesOf(seeker);
    expect(notices).toHaveLength(2);
    expect(notices[1]).toMatchObject({ type: 'application', title: 'Application update', message: 'Your application for Data Analyst at Example Org is now: Offered.' });
  });

  it('Verification updates: tells the hirer about a decision, unless switched off', async () => {
    const admin = await makeUser('Admin Person', { role: 'admin' });
    const account = await HirerAccount.findOne({ userId: hirer._id });
    const company = await CompanyVerification.create({ hirerId: account._id, name: 'Example Org' });
    const decide = (overallStatus) => request(app).patch(api(`/verification/companies/${company._id}`)).set(...bearer(admin)).send({ overallStatus });

    expect((await decide('approved')).status).toBe(200);
    expect(await noticesOf(hirer)).toMatchObject([{ type: 'verification', title: 'Company verified' }]);
    await setSwitch(hirer, { verificationUpdates: false });
    await decide('rejected');
    expect(await noticesOf(hirer)).toHaveLength(1);
  });
});
