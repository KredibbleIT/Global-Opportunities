import { bySoonest, isOver, listingSummary, matchesQuery, stillOpen } from '../src/lib/listing-card';
import { getEvents } from '../src/lib/api';

const NOW = new Date(2026, 11, 22, 10);
const summary = (item: Record<string, unknown>, key?: string) => listingSummary(item, key, NOW);

describe('one card for every kind of listing', () => {
  it('shows when a job closes, and that a past one is closed', () => {
    expect(summary({ type: 'job', deadline: '2026-12-31' })).toMatchObject({ typeLabel: 'Job', status: { text: 'Closes in 9 days', tone: 'soon' }, pathname: '/jobs/[id]' });
    expect(summary({ type: 'job', deadline: '2026-12-11' }).status).toEqual({ text: 'Closed', tone: 'closed' });
    expect(summary({ type: 'job' }).status).toBeNull();
  });

  it('says only what the listing says: no made-up place, company or job type', () => {
    expect(summary({ type: 'job', title: 'Analyst' })).toMatchObject({ organization: '', facts: [] });
    expect(summary({ type: 'job', location: 'Accra', country: 'Ghana', jobType: 'part-time' }).facts).toEqual(['Accra, Ghana · Part-time']);
    expect(summary({ type: 'internships' })).toMatchObject({ typeLabel: 'Internship', savedType: 'internships' });
  });

  it('keeps "Ended" for past events and grants', () => {
    expect(summary({ type: 'event', eventAt: '2026-12-14T08:00' }).status).toMatchObject({ text: 'Ended' });
    expect(summary({ type: 'event', eventAt: '2027-01-14T08:00', eventDateTime: 'Thu, 14 Jan 2027, 08:00', location: 'Accra', price: 'free' })).toMatchObject({ facts: ['Thu, 14 Jan 2027, 08:00 · Accra', 'Free'], status: { text: 'Upcoming' } });
    expect(summary({ type: 'grant', deadline: '2026-12-11' }).status).toMatchObject({ text: 'Ended' });
  });

  it('knows an item of the older collections by the list it came from', () => {
    expect(summary({ org: 'Fund', deadline: 'Rolling' }, 'funding')).toMatchObject({ savedType: 'grants', organization: 'Fund', facts: ['Deadline: Rolling'], status: null });
    expect(summary({ title: 'Meetup' }, 'events').pathname).toBe('/events/[id]');
  });

  it('opens programmes on the shared page', () => {
    expect(summary({ type: 'scholarship' })).toMatchObject({ typeLabel: 'Scholarship', pathname: '/opportunities/listing/[id]', status: { text: 'Open' } });
  });
});

describe('the order and search of a list', () => {
  const items = [
    { id: 'closed-long-ago', type: 'job', deadline: '2026-11-29' },
    { id: 'no-date', type: 'job' },
    { id: 'later', type: 'job', deadline: '2027-01-19' },
    { id: 'closed-lately', type: 'job', deadline: '2026-12-11' },
    { id: 'soon', type: 'job', deadline: '2026-12-23' },
  ];

  it('puts the soonest closing first and closed ones last', () => {
    expect(bySoonest(items, 'jobs', NOW).map((item) => item.id)).toEqual(['soon', 'later', 'no-date', 'closed-lately', 'closed-long-ago']);
    expect(stillOpen(items, 'jobs', NOW).map((item) => item.id)).toEqual(['no-date', 'later', 'soon']);
    expect(isOver({ type: 'event', eventAt: '2026-12-14T08:00' }, 'events', NOW)).toBe(true);
  });

  it('searches the title, organisation, place and description', () => {
    const item = { title: 'Data Analyst', company: 'Acme', location: 'Kumasi', description: 'Excel and SQL' };
    for (const term of ['analyst', 'ACME', 'kumasi', 'sql', ' ']) expect(matchesQuery(item, term)).toBe(true);
    expect(matchesQuery(item, 'nurse')).toBe(false);
  });
});

describe('a list that cannot be loaded', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('is not shown as an empty one when only the older, empty collection answers', async () => {
    global.fetch = jest.fn(async (url: any) =>
      String(url).includes('/opportunities')
        ? { ok: false, status: 500, json: async () => ({ error: { message: 'Server error' } }) }
        : { ok: true, status: 200, json: async () => ({ data: [] }) }) as any;
    await expect(getEvents()).rejects.toThrow('Server error');
  });
});
