import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { HirerAccount } from '../src/models/Profiles.js';
import { Channel, ChannelPost, CommunityMembership } from '../src/models/Community.js';
import { signAdminToken } from '../src/middleware/auth.js';

// What the dashboard shows about a channel: who owns it, how many people follow it, and the posts in its feed. ALL DATA IS FAKE.

const api = (path) => `/api/v1${path}`;

describe('channel details in the dashboard', () => {
  let adminCookie;
  let admin;
  let seeker;
  let hirer;
  let stamp;

  const makeUser = (name, role) => User.create({ name, email: `chd-${name.toLowerCase().replace(/\W+/g, '-')}-${stamp}@example.com`, role, passwordHash: 'x' });
  const makeChannel = (fields) => Channel.create({ category: 'Tech', ...fields });
  const join = (channel, user, status = 'active') => CommunityMembership.create({ channelId: channel._id, userId: user._id, status });
  const detail = async (channel) => (await request(app).get(api(`/admin/community/channels/${channel._id}`)).set('Cookie', adminCookie).expect(200)).body.data;
  const listed = async (channel) => {
    const res = await request(app).get(api('/admin/community/channels?limit=100')).set('Cookie', adminCookie).expect(200);
    return res.body.data.find((entry) => entry.id === String(channel._id));
  };

  beforeEach(async () => {
    stamp = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    admin = await makeUser('Test Admin', 'admin');
    seeker = await makeUser('Test Seeker', 'seeker');
    hirer = await makeUser('Test Recruiter', 'hirer');
    await HirerAccount.create({ userId: hirer._id, companyName: 'Test Holdings', industry: 'Finance', location: 'Accra' });
    adminCookie = `kredibble_admin_token=${signAdminToken(admin)}`;
  });

  describe('owner', () => {
    it("is the company for a hirer's channel, in the list and on the channel", async () => {
      const channel = await makeChannel({ name: 'Hirer channel', createdBy: hirer._id });
      expect((await listed(channel)).owner).toBe('Test Holdings');
      expect((await detail(channel)).owner).toBe('Test Holdings');
    });

    it("is the person for a seeker's channel, and for a hirer without a company account", async () => {
      const soloHirer = await makeUser('Solo Recruiter', 'hirer');
      expect((await detail(await makeChannel({ name: 'Seeker channel', createdBy: seeker._id }))).owner).toBe('Test Seeker');
      expect((await detail(await makeChannel({ name: 'Solo channel', createdBy: soloHirer._id }))).owner).toBe('Solo Recruiter');
    });

    it('is the company for an older channel that only names the hirer account', async () => {
      const account = await HirerAccount.findOne({ userId: hirer._id });
      expect((await detail(await makeChannel({ name: 'Older channel', hirerId: account._id }))).owner).toBe('Test Holdings');
    });

    it('keeps an owner that was written down, and names the desk for a channel staff made', async () => {
      expect((await detail(await makeChannel({ name: 'Named', owner: 'Named Owner', createdBy: seeker._id }))).owner).toBe('Named Owner');
      expect((await detail(await makeChannel({ name: 'Staff made', createdBy: admin._id }))).owner).toBe('Global Opportunity Desk');
    });

    it('says so when the account was deleted, and when nobody was recorded; never "Public"', async () => {
      const gone = await makeUser('Gone Person', 'seeker');
      const channel = await makeChannel({ name: 'Orphan', createdBy: gone._id });
      await User.updateOne({ _id: gone._id }, { $set: { role: 'deleted' } });
      expect((await detail(channel)).owner).toBe('Deleted account');
      await User.deleteOne({ _id: gone._id });
      expect((await detail(channel)).owner).toBe('Deleted account');
      expect((await detail(await makeChannel({ name: 'Nobody' }))).owner).toBe('Not recorded');
    });
  });

  describe('followers', () => {
    it('counts active members only, each channel its own, and says 0 when there are none', async () => {
      const busy = await makeChannel({ name: 'Busy', createdBy: hirer._id });
      const empty = await makeChannel({ name: 'Empty', createdBy: hirer._id });
      await join(busy, hirer);
      await join(busy, seeker);
      await join(busy, await makeUser('Waiting Person', 'seeker'), 'pending');
      await join(busy, await makeUser('Banned Person', 'seeker'), 'banned');

      expect((await listed(busy)).memberCount).toBe(2);
      expect((await detail(busy)).memberCount).toBe(2);
      expect((await listed(empty)).memberCount).toBe(0);
      expect((await detail(empty)).memberCount).toBe(0);
    });
  });

  describe('feed posts', () => {
    it('come with flagged posts first, then the newest, so a flagged post is never pages down', async () => {
      const channel = await makeChannel({ name: 'Feed', createdBy: hirer._id });
      const at = (minute) => new Date(Date.UTC(2026, 11, 1, 10, minute));
      await ChannelPost.create([
        { channelId: channel._id, authorName: 'A', body: 'old spam', flagged: true, createdAt: at(1) },
        { channelId: channel._id, authorName: 'B', body: 'older', createdAt: at(2) },
        { channelId: channel._id, authorName: 'C', body: 'newest', createdAt: at(3) },
      ]);
      const res = await request(app).get(api(`/admin/community/channels/${channel._id}/posts`)).set('Cookie', adminCookie).expect(200);
      expect(res.body.data.map((post) => post.body)).toEqual(['old spam', 'newest', 'older']);
      expect(res.body.meta.total).toBe(3);
    });
  });
});
