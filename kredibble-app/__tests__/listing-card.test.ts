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
    expect(summary({ type: 'job', title: 'Analyst' })).toMatchObject({ organization: '', fact: '', when: { text: 'No closing date', tone: 'none' } });
    expect(summary({ type: 'job', location: 'Accra', country: 'Ghana', jobType: 'part-time' }).fact).toBe('Accra, Ghana');
    expect(summary({ type: 'job', jobType: 'part-time' }).fact).toBe('Part-time');
    expect(summary({ type: 'internships' })).toMatchObject({ typeLabel: 'Internship', savedType: 'internships' });
  });

  it('keeps "Ended" for past events and grants', () => {
    expect(summary({ type: 'event', eventAt: '2026-12-14T08:00' }).status).toMatchObject({ text: 'Ended' });
    expect(summary({ type: 'event', eventAt: '2027-01-14T08:00', eventDateTime: 'Thu, 14 Jan 2027, 08:00', location: 'Accra', price: 'free' })).toMatchObject({ when: { text: 'On 14 Jan' }, fact: 'Free', status: { text: 'Upcoming' } });
    expect(summary({ type: 'grant', deadline: '2026-12-11' }).status).toMatchObject({ text: 'Ended' });
  });

  it('knows an item of the older collections by the list it came from', () => {
    expect(summary({ org: 'Fund', deadline: 'Rolling' }, 'funding')).toMatchObject({ savedType: 'grants', organization: 'Fund', when: { text: 'Rolling', tone: 'none' }, status: null });
    expect(summary({ title: 'Meetup' }, 'events').pathname).toBe('/events/[id]');
  });

  it('opens programmes on the shared page', () => {
    expect(summary({ type: 'scholarship' })).toMatchObject({ typeLabel: 'Scholarship', pathname: '/opportunities/listing/[id]', status: { text: 'Open' } });
  });
});

describe('the deadline on the card', () => {
  const when = (item: Record<string, unknown>, key?: string) => summary(item, key).when;

  it('counts the days left, and turns amber in the last two weeks', () => {
    expect(when({ type: 'job', deadline: '2026-12-22' })).toEqual({ text: 'Closes today', tone: 'soon' });
    expect(when({ type: 'job', deadline: '2026-12-23' })).toEqual({ text: 'Closes tomorrow', tone: 'soon' });
    expect(when({ type: 'scholarship', deadline: '2026-12-26' })).toEqual({ text: '4 days left', tone: 'soon' });
    expect(when({ type: 'grant', deadline: '2027-01-19' })).toEqual({ text: '28 days left', tone: 'open' });
  });

  it('says when a past one closed, with the year only when it is long ago', () => {
    expect(when({ type: 'job', deadline: '2026-11-30' })).toEqual({ text: 'Closed 30 Nov', tone: 'closed' });
    expect(when({ type: 'grant', deadline: '2025-11-30' })).toEqual({ text: 'Ended 30 Nov 2025', tone: 'closed' });
    expect(when({ type: 'event', eventAt: '2026-12-14T08:00' })).toEqual({ text: 'Ended 14 Dec', tone: 'closed' });
  });

  it('shows no date for a grant closed by hand before its deadline', () => {
    expect(when({ type: 'grant', status: 'closed', deadline: '2027-01-19' })).toEqual({ text: 'Ended', tone: 'closed' });
  });
});

describe('the one fact on the card', () => {
  const fact = (item: Record<string, unknown>, key?: string) => summary(item, key).fact;

  it('is what it pays, tidied, or else where it is', () => {
    expect(fact({ type: 'scholarship', costLabel: 'fully funded', location: 'Oxford' })).toBe('Fully funded');
    expect(fact({ type: 'fellowship', costLabel: 'Equity-free  funded' })).toBe('Equity-free funded');
    expect(fact({ type: 'fellowship', fundingType: 'stipend' })).toBe('Stipend');
    expect(fact({ type: 'grant', budget: 'US$5,000' })).toBe('US$5,000');
    expect(fact({ type: 'event', price: '50 GHS' })).toBe('Ticket: 50 GHS');
  });

  it('prefers a real place to "online", and never says "Online, Worldwide"', () => {
    expect(fact({ type: 'fellowship', format: 'online', location: 'Heilbronn, Germany' })).toBe('Heilbronn, Germany');
    expect(fact({ type: 'fellowship', format: 'online', location: 'Online', country: 'Worldwide' })).toBe('Online');
    expect(fact({ type: 'fellowship', format: 'in-person' })).toBe('In person');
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
