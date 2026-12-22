import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { signToken } from '../src/middleware/auth.js';

// A hirer puts a picture on an event or a funding posting: it is uploaded first, then saved as a link. ALL DATA IS FAKE.

const api = (route) => `/api/v1${route}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('hirer posting picture', () => {
  let auth;

  beforeEach(async () => {
    const hirer = await User.create({ name: 'Picture Hirer', email: `pic-hirer-${Date.now()}@example.com`, role: 'hirer', passwordHash: 'x', emailVerified: true });
    auth = ['Authorization', `Bearer ${signToken(hirer)}`];
  });

  const post = (extra = {}) => request(app).post(api('/opportunities')).set(...auth).send({
    title: 'Picture event', type: 'events', company: 'Demo Co', location: 'Accra', description: 'An event with a banner.', ...extra,
  });

  it('uploads a picture, saves it on the posting and lets it be changed and removed', async () => {
    const upload = await request(app).post(api('/upload?purpose=listing-images')).set(...auth).attach('file', PNG, { filename: 'b.png', contentType: 'image/png' }).expect(200);
    const made = await post({ imageUrl: upload.body.data.url }).expect(201);
    expect(made.body.data).toMatchObject({ imageUrl: upload.body.data.url, coverImage: upload.body.data.url });

    const path = api(`/opportunities/${made.body.data.id}`);
    await request(app).patch(path).set(...auth).send({ imageUrl: '' }).expect(200);
    const read = await request(app).get(path).set(...auth).expect(200);
    expect(read.body.data.imageUrl || '').toBe('');
    expect(read.body.data.coverImage || '').toBe('');
  });

  it('refuses a picture that is not a web address', async () => {
    await post({ imageUrl: 'data:image/png;base64,AAAA' }).expect(400);
    await post({ imageUrl: 'file:///data/user/0/photo.jpg' }).expect(400);
  });
});
