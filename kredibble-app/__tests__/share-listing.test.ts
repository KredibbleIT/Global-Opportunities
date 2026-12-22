import { canShareListing, shareMessage } from '../src/lib/share-listing';
import { getShareLink } from '../src/lib/api';

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: jest.fn(() => 'http://localhost:4000/api/v1') },
}));

// GOD-T118: an opportunity had no way to be shared with a link, let alone one that credits the ambassador who sent it.
describe('sharing an opportunity', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shares the title with the link the server made', () => {
    expect(shareMessage({ title: ' Youth Fellowship 2027 ' }, 'https://api.example.com/s/1?ref=GOD-AB12CD')).toBe(
      'Youth Fellowship 2027\n\nhttps://api.example.com/s/1?ref=GOD-AB12CD',
    );
    expect(shareMessage({}, 'https://api.example.com/s/1')).toBe('https://api.example.com/s/1');
  });

  it('is offered for dashboard listings only: older events and grants have no share link', () => {
    expect(canShareListing({ id: '1', moderationStatus: 'published' })).toBe(true);
    expect(canShareListing({ id: '1', capacity: 50 })).toBe(false);
    expect(canShareListing(null)).toBe(false);
  });

  it('asks the server for the link, which knows whether the person is an ambassador', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { url: 'https://api.example.com/s/abc?ref=GOD-AB12CD', referral: true } }) }));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(getShareLink('abc')).resolves.toEqual({ url: 'https://api.example.com/s/abc?ref=GOD-AB12CD', referral: true });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain('/opportunities/abc/share-link');
  });
});
