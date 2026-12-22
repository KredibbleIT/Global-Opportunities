import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { signToken } from '../src/middleware/auth.js';

// The person who created a channel (or its admins) edits the channel's profile: name, description and picture. ALL DATA IS FAKE.

const api = (route) => `/api/v1${route}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('channel profile editing', () => {
  let owner;
  let other;
  const bearer = (person) => ['Authorization', `Bearer ${signToken(person)}`];

  beforeEach(async () => {
    const stamp = Date.now();
    owner = await User.create({ name: 'Profile Owner', email: `prof-owner-${stamp}@example.com`, role: 'seeker', passwordHash: 'x' });
    other = await User.create({ name: 'Profile Other', email: `prof-other-${stamp}@example.com`, role: 'hirer', passwordHash: 'x' });
  });

  const create = async () => (await request(app).post(api('/community/channels')).set(...bearer(owner)).send({ name: 'Test Profile Circle', category: 'Tech', bio: 'Old description' }).expect(201)).body.data;
  const patch = (id, person, body) => request(app).patch(api(`/community/channels/${id}`)).set(...bearer(person)).send(body);

  it('lets the creator change the name, description and picture, and take the picture off again', async () => {
    const channel = await create();
    const up = await request(app).post(api('/upload?purpose=channel-avatars')).set(...bearer(owner)).attach('file', PNG, { filename: 'c.png', contentType: 'image/png' }).expect(200);
    const changed = await patch(channel.id, owner, { name: '  Renamed Circle ', bio: 'New description', avatar: up.body.data.url }).expect(200);
    expect(changed.body.data).toMatchObject({ name: 'Renamed Circle', bio: 'New description', avatar: up.body.data.url });

    const cleared = await patch(channel.id, owner, { avatar: '' }).expect(200);
    expect(cleared.body.data.avatar || '').toBe('');
    const read = await request(app).get(api(`/community/channels/${channel.id}`)).set(...bearer(owner)).expect(200);
    expect(read.body.data).toMatchObject({ name: 'Renamed Circle', bio: 'New description' });
    expect(read.body.data.avatar || '').toBe('');
  });

  it('refuses people who do not manage the channel, an empty name and a too-long description', async () => {
    const channel = await create();
    await patch(channel.id, other, { name: 'Hijacked' }).expect(403);
    await patch(channel.id, owner, { name: '   ' }).expect(400);
    await patch(channel.id, owner, { bio: 'x'.repeat(1001) }).expect(400);
    const read = await request(app).get(api(`/community/channels/${channel.id}`)).set(...bearer(owner)).expect(200);
    expect(read.body.data.name).toBe('Test Profile Circle');
  });

  it('keeps "members can reply" as a channel setting that new posts follow', async () => {
    const channel = await create();
    expect(channel.membersCanReply).not.toBe(false);
    const first = await request(app).post(api(`/community/channels/${channel.id}/messages`)).set(...bearer(owner)).send({ body: 'One' }).expect(201);
    expect(first.body.data.allowReplies).toBe(true);
    await patch(channel.id, other, { membersCanReply: false }).expect(403);
    await patch(channel.id, owner, { membersCanReply: false }).expect(200);
    const second = await request(app).post(api(`/community/channels/${channel.id}/messages`)).set(...bearer(owner)).send({ body: 'Two' }).expect(201);
    expect(second.body.data.allowReplies).toBe(false);
  });

  it('lets the channel manager post a picture with or without a caption, and only a picture they uploaded', async () => {
    const channel = await create();
    const post = (person, payload) => request(app).post(api(`/community/channels/${channel.id}/messages`)).set(...bearer(person)).send(payload);
    const up = await request(app).post(api('/upload?purpose=post-images')).set(...bearer(owner)).attach('file', PNG, { filename: 'p.png', contentType: 'image/png' }).expect(200);
    const url = up.body.data.url;
    const captioned = await post(owner, { body: 'Look at this', imageUrl: url }).expect(201);
    expect(captioned.body.data).toMatchObject({ body: 'Look at this', imageUrl: url });
    const bare = await post(owner, { imageUrl: url }).expect(201);
    expect(bare.body.data).toMatchObject({ body: '', imageUrl: url });
    await post(owner, { body: 'x', imageUrl: 'https://example.com/a.png' }).expect(400);
    await post(owner, {}).expect(400);
    const stolen = await request(app).post(api('/upload?purpose=post-images')).set(...bearer(other)).attach('file', PNG, { filename: 'q.png', contentType: 'image/png' }).expect(200);
    await post(owner, { imageUrl: stolen.body.data.url }).expect(400);
    const list = await request(app).get(api(`/community/channels/${channel.id}/messages`)).set(...bearer(owner)).expect(200);
    expect(list.body.data.posts.map((p) => p.imageUrl)).toEqual([url, url]);
  });

  it('shows the newest post, its time and how many posts a follower has not seen on the channel list', async () => {
    const channel = await create();
    const send = (payload) => request(app).post(api(`/community/channels/${channel.id}/messages`)).set(...bearer(owner)).send(payload).expect(201);
    await send({ body: 'Before they joined' });
    await request(app).post(api(`/community/channels/${channel.id}/join-requests`)).set(...bearer(other)).send({}).expect(201);
    const row = async (person) => (await request(app).get(api('/community/channels')).set(...bearer(person)).expect(200)).body.data.find((c) => c.id === channel.id);
    // A newcomer does not start with the channel's whole history as unread (GOD-T120).
    expect(await row(other)).toMatchObject({ followed: true, lastMessage: 'Before they joined', unreadCount: 0 });

    await send({ body: 'First post' });
    const second = await send({ body: 'Second post' });
    expect(await row(other)).toMatchObject({ lastMessage: 'Second post', unreadCount: 2 });
    expect((await row(other)).lastMessageAt).toBeTruthy();
    expect(await row(owner)).toMatchObject({ lastMessage: 'Second post', unreadCount: 0 });

    await request(app).post(api(`/community/channels/${channel.id}/messages/views`)).set(...bearer(other)).send({ messageIds: [second.body.data.id] }).expect(200);
    // Seeing the newest post reads the channel up to it.
    expect((await row(other)).unreadCount).toBe(0);
  });
});
