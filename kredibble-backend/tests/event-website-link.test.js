import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';

// A hirer's event carries a website link (stored as applyUrl and applicationUrl). ALL DATA IS FAKE.

const account = { name: 'Link Hirer', email: 'link.hirer@example.com', password: 'DemoPass123!', role: 'hirer', dateOfBirth: '1990-01-15' };

describe('event website link', () => {
  it('is saved, changed and removed under both names', async () => {
    await request(app).post('/api/v1/auth/register').send(account);
    await User.updateOne({ email: account.email }, { emailVerified: true });
    const login = await request(app).post('/api/v1/auth/login').send({ email: account.email, password: account.password });
    const auth = { Authorization: `Bearer ${login.body.data.token}` };

    const made = await request(app).post('/api/v1/opportunities').set(auth).send({
      title: 'Link check event', type: 'events', company: 'Demo Co', location: 'Accra',
      description: 'An event with a website.', eventDateTime: '2027-01-10T10:00:00Z', applyUrl: 'https://example.com/register', costLabel: 'Paid', format: 'in-person',
    });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ costLabel: 'Paid', format: 'in-person' });
    expect(made.body.data).toMatchObject({ applyUrl: 'https://example.com/register', applicationUrl: 'https://example.com/register' });

    const path = `/api/v1/opportunities/${made.body.data.id}`;
    for (const applyUrl of ['https://example.com/new', '']) {
      expect((await request(app).patch(path).set(auth).send({ applyUrl })).status).toBe(200);
      const read = await request(app).get(path).set(auth);
      expect(read.body.data).toMatchObject({ applyUrl, applicationUrl: applyUrl });
    }
  });
});
