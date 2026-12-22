import http from 'http';
import request from 'supertest';
import { io as ClientIO } from 'socket.io-client';
import { app } from '../src/app.js';
import { initSocket } from '../src/socket.js';
import { User, AuditLog } from '../src/models/User.js';
import { Channel, ChannelMessage, CommunityMembership } from '../src/models/Community.js';
import { signToken, signAdminToken } from '../src/middleware/auth.js';

// GOD-T128: an admin switches a channel between public and private. ALL DATA IS FAKE.

const api = (path) => `/api/v1${path}`;

describe('switching a channel between public and private', () => {
  let adminCookie;
  let owner;
  let member;
  let outsider;
  const bearer = (user) => ['Authorization', `Bearer ${signToken(user)}`];

  beforeEach(async () => {
    const stamp = Date.now();
    const person = (name, role = 'seeker') => User.create({ name, email: `t128-${name.toLowerCase()}-${stamp}@example.com`, role, passwordHash: 'x' });
    adminCookie = `kredibble_admin_token=${signAdminToken(await person('Admin', 'admin'))}`;
    owner = await person('Owner');
    member = await person('Member');
    outsider = await person('Outsider');
  });

  const make = async (visibility) => {
    const channel = await Channel.create({ name: 'Test Circle', category: 'General', visibility, requiresApproval: visibility === 'private', createdBy: owner._id });
    await CommunityMembership.create({ channelId: channel._id, userId: member._id, status: 'active' });
    await ChannelMessage.create({ channelId: channel._id, senderId: owner._id, senderName: 'Owner', senderRole: 'seeker', body: 'An earlier post' });
    return channel;
  };
  const adminPatch = (channel, body) => request(app).patch(api(`/admin/community/channels/${channel._id}`)).set('Cookie', adminCookie).send(body);
  const read = (channel, user) => request(app).get(api(`/community/channels/${channel._id}/messages`)).set(...bearer(user));
  const lists = async (channel, user) => (await request(app).get(api('/community/channels')).set(...bearer(user)).expect(200)).body.data.some((entry) => entry.id === String(channel._id));
  const join = (channel, user) => request(app).post(api(`/community/channels/${channel._id}/join-requests`)).set(...bearer(user)).send({});

  it('made private: members stay, everybody else can no longer find or read it, and joining needs approval', async () => {
    const channel = await make('public');
    expect(await lists(channel, outsider)).toBe(true);
    await read(channel, outsider).expect(200);

    const res = await adminPatch(channel, { visibility: 'private' }).expect(200);
    expect(res.body.data).toMatchObject({ visibility: 'private', requiresApproval: true });

    expect(await lists(channel, member)).toBe(true);
    await read(channel, member).expect(200);
    expect(await lists(channel, owner)).toBe(true);
    expect(await lists(channel, outsider)).toBe(false);
    await read(channel, outsider).expect(403);
    expect((await join(channel, outsider).expect(202)).body.data.accepted).toBe(false);
  });

  it('made public: anyone can read and join, and people waiting for approval are let in; banned people stay out', async () => {
    const channel = await make('private');
    const waiting = await User.create({ name: 'Waiting', email: `t128-waiting-${Date.now()}@example.com`, role: 'seeker', passwordHash: 'x' });
    await join(channel, waiting).expect(202);
    const banned = await User.create({ name: 'Banned', email: `t128-banned-${Date.now()}@example.com`, role: 'seeker', passwordHash: 'x' });
    await CommunityMembership.create({ channelId: channel._id, userId: banned._id, status: 'banned' });

    const res = await adminPatch(channel, { visibility: 'public' }).expect(200);
    expect(res.body.data).toMatchObject({ visibility: 'public', requiresApproval: false });

    await read(channel, outsider).expect(200);
    expect((await join(channel, outsider).expect(201)).body.data.accepted).toBe(true);
    expect((await CommunityMembership.findOne({ channelId: channel._id, userId: waiting._id })).status).toBe('active');
    expect((await CommunityMembership.findOne({ channelId: channel._id, userId: banned._id })).status).toBe('banned');
  });

  it('records the switch in the audit trail, and leaves approval alone when nothing was switched', async () => {
    const channel = await make('public');
    await Channel.updateOne({ _id: channel._id }, { requiresApproval: true });
    const same = await adminPatch(channel, { name: 'Renamed Circle', visibility: 'public' }).expect(200);
    expect(same.body.data).toMatchObject({ name: 'Renamed Circle', requiresApproval: true });

    await adminPatch(channel, { visibility: 'private' }).expect(200);
    const entries = await AuditLog.find({ action: 'channel.moderate', resourceId: channel._id }).sort({ createdAt: 1 }).lean();
    expect(entries.map((entry) => entry.metadata.visibility)).toEqual([undefined, 'public to private']);
  });

  it('refuses anything else, and people who are not admins', async () => {
    const channel = await make('public');
    await adminPatch(channel, { visibility: 'secret' }).expect(400);
    const res = await request(app).patch(api(`/admin/community/channels/${channel._id}`)).set(...bearer(owner)).send({ visibility: 'private' });
    expect([401, 403]).toContain(res.status);
    expect((await Channel.findById(channel._id)).visibility).toBe('public');
  });

  it('follows the same rules when the creator switches it from the app', async () => {
    const channel = await make('private');
    const res = await request(app).patch(api(`/community/channels/${channel._id}`)).set(...bearer(owner)).send({ visibility: 'public' }).expect(200);
    expect(res.body.data).toMatchObject({ visibility: 'public', requiresApproval: false });
    const strict = await request(app).patch(api(`/community/channels/${channel._id}`)).set(...bearer(owner)).send({ visibility: 'private', requiresApproval: false }).expect(200);
    expect(strict.body.data).toMatchObject({ visibility: 'private', requiresApproval: false });
  });

  describe('with the live chat open', () => {
    let server;
    let io;
    let url;
    const sockets = [];

    beforeAll(async () => {
      server = http.createServer(app);
      io = initSocket(server);
      await new Promise((resolve) => server.listen(0, resolve));
      url = `http://localhost:${server.address().port}`;
    });
    afterAll(async () => {
      sockets.forEach((socket) => socket.close());
      io.close();
      await new Promise((resolve) => server.close(resolve));
    });

    const openChat = async (channel, user) => {
      const socket = ClientIO(url, { auth: { token: signToken(user) }, transports: ['websocket'], forceNew: true, reconnection: false });
      sockets.push(socket);
      const seen = [];
      socket.on('channel_removed', ({ channelId }) => seen.push(`left ${channelId}`));
      socket.on('chat_message', ({ body }) => seen.push(body));
      await new Promise((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
      expect(await new Promise((resolve) => socket.emit('join_channel', String(channel._id), resolve))).toEqual({ ok: true });
      return seen;
    };

    it('takes everybody who is not a member out of the chat at once when it is made private', async () => {
      const channel = await make('public');
      const outsiderSaw = await openChat(channel, outsider);
      const memberSaw = await openChat(channel, member);

      await adminPatch(channel, { visibility: 'private' }).expect(200);
      await request(app).post(api(`/community/channels/${channel._id}/messages`)).set(...bearer(owner)).send({ body: 'Members only' }).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(outsiderSaw).toEqual([`left ${channel._id}`]);
      expect(memberSaw).toEqual(['Members only']);
    });
  });
});
