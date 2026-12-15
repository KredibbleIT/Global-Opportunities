import request from 'supertest';
import { app } from '../src/app.js';
import { Opportunity } from '../src/models/Platform.js';

// "Viewed by N people": each person counts once, however often they open a listing. ALL DATA IS FAKE.

describe('listing viewers', () => {
  it('counts different people, not openings', async () => {
    const listing = await Opportunity.create({ title: 'Viewed listing', type: 'job', company: 'Demo Co', location: 'Accra', description: 'A listing to view.' });
    const view = (body) => request(app).post(`/api/v1/opportunities/${listing._id}/views`).send(body);
    for (const body of [{ visitorId: 'one' }, { visitorId: 'one' }, { visitorId: 'two' }, {}]) expect((await view(body)).status).toBe(202);

    const saved = await Opportunity.findById(listing._id).lean();
    expect(saved.viewersCount).toBe(2);
    expect(saved.views.app).toBe(4);
  });
});
