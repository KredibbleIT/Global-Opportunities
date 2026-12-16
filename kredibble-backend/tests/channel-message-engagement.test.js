import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Channel, ChannelMessage, ChannelMessageReaction, ChannelMessageView, CommunityMembership } from '../src/models/Community.js';
import { signToken } from '../src/middleware/auth.js';

// The channel screen works like a WhatsApp channel: announcements carry reactions (one per person, totals visible to everyone) and a
// view count (each member once, the sender's own views not counted). The header shows how many people follow the channel.
// ALL DATA IS FAKE.

const api = (route) => `/api/v1${route}`;
const bearer = (person) => ['Authorization', `Bearer ${signToken(person)}`];

describe('Channel announcements: reactions, views and followers', () => {
  let owner;
  let reader;
  let another;
  let channel;

  const makeUser = (name) => User.create({ name, email: `cme-${name.replace(/\s+/g, '').toLowerCase()}-${Date.now()}-${Math.random()}@example.com`, role: 'seeker', passwordHash: 'x' });
  const messages = (path = '') => api(`/community/channels/${channel._id}/messages${path}`);
  const announce = async (body = 'Applications open on Monday') =>
    (await request(app).post(messages()).set(...bearer(owner)).send({ body, allowReplies: true }).expect(201)).body.data;

  beforeEach(async () => {
    await Promise.all([Channel.deleteMany({}), ChannelMessage.deleteMany({}), ChannelMessageReaction.deleteMany({}), ChannelMessageView.deleteMany({}), CommunityMembership.deleteMany({})]);
    owner = await makeUser('Owner Person');
    reader = await makeUser('Reader Person');
    another = await makeUser('Another Person');
    channel = await Channel.create({ name: 'Youth Community Test', category: 'Community', createdBy: owner._id, visibility: 'public' });
  });

  it('a new announcement starts with no reactions and no views', async () => {
    const message = await announce();
    expect(message).toMatchObject({ viewCount: 0, reactions: [], myReaction: null });
  });

  it('keeps one reaction per person, lets them change or remove it, and the channel shows the totals', async () => {
    const message = await announce();

    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '👍' }).expect(200);
    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(another)).send({ emoji: '👍' }).expect(200);
    const changed = await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '❤️' }).expect(200);
    expect(changed.body.data).toEqual({ reactions: [{ emoji: '👍', count: 1 }, { emoji: '❤️', count: 1 }], myReaction: '❤️' });
    expect(await ChannelMessageReaction.countDocuments({ messageId: message.id })).toBe(2);

    const list = await request(app).get(messages()).set(...bearer(another)).expect(200);
    const seen = list.body.data.posts.find((post) => post.id === message.id);
    expect(seen.reactions).toEqual([{ emoji: '👍', count: 1 }, { emoji: '❤️', count: 1 }]);
    expect(seen.myReaction).toBe('👍');

    const removed = await request(app).delete(messages(`/${message.id}/reaction`)).set(...bearer(reader)).expect(200);
    expect(removed.body.data).toEqual({ reactions: [{ emoji: '👍', count: 1 }], myReaction: null });
  });

  it('refuses a reaction outside the six, and on a reply', async () => {
    const message = await announce();
    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '💩' }).expect(400);
    const reply = (await request(app).post(messages()).set(...bearer(reader)).send({ body: 'Thanks!', parentId: message.id }).expect(201)).body.data;
    await request(app).put(messages(`/${reply.id}/reaction`)).set(...bearer(reader)).send({ emoji: '👍' }).expect(404);
  });

  it('the thread shows the announcement with its reactions', async () => {
    const message = await announce();
    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '🎉' }).expect(200);
    const thread = await request(app).get(messages(`/${message.id}/replies`)).set(...bearer(reader)).expect(200);
    expect(thread.body.data.post).toMatchObject({ reactions: [{ emoji: '🎉', count: 1 }], myReaction: '🎉' });
  });

  it('counts each person once as a viewer, and not the sender', async () => {
    const first = await announce('First');
    const second = await announce('Second');
    const views = (person) => request(app).post(messages('/views')).set(...bearer(person)).send({ messageIds: [first.id, second.id] }).expect(200);

    expect((await views(reader)).body.data.counted).toBe(2);
    expect((await views(reader)).body.data.counted).toBe(0);
    expect((await views(another)).body.data.counted).toBe(2);
    expect((await views(owner)).body.data.counted).toBe(0);

    const list = await request(app).get(messages()).set(...bearer(reader)).expect(200);
    expect(list.body.data.posts.map((post) => post.viewCount)).toEqual([2, 2]);
  });

  it('a banned member can neither react nor be counted', async () => {
    const message = await announce();
    await CommunityMembership.create({ channelId: channel._id, userId: reader._id, status: 'banned' });
    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '👍' }).expect(403);
    await request(app).post(messages('/views')).set(...bearer(reader)).send({ messageIds: [message.id] }).expect(403);
  });

  it('deleting an announcement removes its reactions and views', async () => {
    const message = await announce();
    await request(app).put(messages(`/${message.id}/reaction`)).set(...bearer(reader)).send({ emoji: '👍' }).expect(200);
    await request(app).post(messages('/views')).set(...bearer(reader)).send({ messageIds: [message.id] }).expect(200);
    await ChannelMessage.findOneAndDelete({ _id: message.id });
    expect(await ChannelMessageReaction.countDocuments({ messageId: message.id })).toBe(0);
    expect(await ChannelMessageView.countDocuments({ messageId: message.id })).toBe(0);
  });

  it('the channel says how many people follow it', async () => {
    await CommunityMembership.create({ channelId: channel._id, userId: reader._id, status: 'active' });
    await CommunityMembership.create({ channelId: channel._id, userId: another._id, status: 'pending' });
    const res = await request(app).get(api(`/community/channels/${channel._id}`)).set(...bearer(reader)).expect(200);
    expect(res.body.data.memberCount).toBe(1);
  });
});
