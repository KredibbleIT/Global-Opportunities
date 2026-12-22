import { getAllOpportunities, getEvents, getOpportunitiesOfTypes } from '../src/lib/api';
import { eventBadge, grantDeadlineLabel, isGrantEnded } from '../src/lib/opportunityListing';

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: jest.fn(() => 'http://localhost:4000/api') },
}));

/** An API with `total` listings behind `/opportunities`, paged as the real one is (20 by default, 100 at most). Other paths are empty. */
const mockPagedApi = (total: number, failingPage?: number) => {
  const fetchMock = jest.fn(async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    const page = Number(searchParams.get('page')) || 1;
    const limit = Math.min(100, Number(searchParams.get('limit')) || 20);
    const count = pathname.endsWith('/opportunities') && searchParams.get('type') !== 'competition' ? total : 0;
    const ok = page !== failingPage;
    const data = Array.from({ length: count }, (_, index) => ({ id: `listing-${index}`, title: `Listing ${index}` })).slice((page - 1) * limit, page * limit);
    return {
      ok,
      status: ok ? 200 : 500,
      json: async () => (ok ? { data, pagination: { page, limit, total: count, pages: Math.ceil(count / limit) || 1 } } : { error: { message: 'Server error' } }),
    } as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

// The API sends 20 listings unless asked for more, and the app only ever read that first page: 59 of 79 fellowships never showed.
describe('lists show every listing, not only the first page', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('a category with 79 listings shows 79, in one request', async () => {
    const fetchMock = mockPagedApi(79);
    await expect(getOpportunitiesOfTypes(['fellowship'])).resolves.toHaveLength(79);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('more than 100 listings are read page by page, in order', async () => {
    const fetchMock = mockPagedApi(230);
    const items = await getAllOpportunities({ type: 'jobs' });
    expect(items.map((item) => item.id)).toEqual(Array.from({ length: 230 }, (_, index) => `listing-${index}`));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test('the events list is complete too', async () => {
    mockPagedApi(23);
    await expect(getEvents()).resolves.toHaveLength(23);
  });

  test('a later page that fails leaves the others on screen and is reported', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockPagedApi(230, 2);
    await expect(getAllOpportunities()).resolves.toHaveLength(130);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('a first page that fails rejects, so the screen can offer to try again', async () => {
    mockPagedApi(230, 1);
    await expect(getAllOpportunities()).rejects.toThrow('Server error');
  });
});

// Every event said "Upcoming", also after its day or deadline had passed.
describe('event badges', () => {
  const now = new Date(2026, 11, 22, 9);

  test('an event has ended once its day or its deadline has passed', () => {
    expect(eventBadge({ status: 'published', eventAt: '2026-12-14T08:00' }, now)).toEqual({ text: 'Ended', tone: 'closed' });
    expect(eventBadge({ status: 'published', deadline: '2026-12-18T12:00:00.000Z' }, now)).toEqual({ text: 'Ended', tone: 'closed' });
    expect(eventBadge({ status: 'cancelled' }, now)).toEqual({ text: 'Ended', tone: 'closed' });
  });

  test('one still to come shows how long is left to apply, or that it is upcoming; its own day still counts', () => {
    expect(eventBadge({ eventAt: '2026-12-22T08:00' }, now)).toEqual({ text: 'Upcoming', tone: 'open' });
    expect(eventBadge({ eventAt: '2027-01-14T08:00' }, now)).toEqual({ text: 'Upcoming', tone: 'open' });
    expect(eventBadge({}, now)).toEqual({ text: 'Upcoming', tone: 'open' });
    expect(eventBadge({ deadline: '2026-12-25T12:00:00.000Z' }, now)).toEqual({ text: 'Closes in 3 days', tone: 'soon' });
  });
});

// Dashboard grants have the status "published", which the card read as "not open", so every grant said "Ended".
describe('grant deadlines', () => {
  const now = new Date('2026-12-22T09:00:00');

  test('a published grant is open until its deadline has passed', () => {
    expect(isGrantEnded({ status: 'published', deadline: '2026-12-31T12:00:00.000Z' }, now)).toBe(false);
    expect(isGrantEnded({ status: 'published', deadline: '2026-12-22T12:00:00.000Z' }, now)).toBe(false);
    expect(isGrantEnded({ status: 'published', deadline: '2026-12-18T12:00:00.000Z' }, now)).toBe(true);
    expect(isGrantEnded({ status: 'published' }, now)).toBe(false);
  });

  test('a grant that was closed by hand has ended whatever its deadline', () => {
    expect(isGrantEnded({ status: 'closed', deadline: '2027-06-30T12:00:00.000Z' }, now)).toBe(true);
    expect(isGrantEnded({ status: 'open', deadline: '2027-06-30T12:00:00.000Z' }, now)).toBe(false);
  });

  test('the deadline reads as a date, and text that is not a date is kept as written', () => {
    expect(grantDeadlineLabel({ deadline: '2026-12-31T12:00:00.000Z' })).toBe('31 Dec 2026');
    expect(grantDeadlineLabel({ deadline: 'Rolling' })).toBe('Rolling');
    expect(grantDeadlineLabel({})).toBeUndefined();
  });
});
