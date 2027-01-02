import { jest } from '@jest/globals';
import { env } from '../src/config/env.js';
import { Opportunity } from '../src/models/Platform.js';
import { syncToWordpress } from '../src/lib/wordpress-sync.js';

// 30 Nov 2026: a listing for Albania never reached the website. The GOD Track plugin turns a country name into its own
// country code and refuses the whole listing ("Use a country name or code from the GOD Track country list.") when the
// country is not on its list, which is much shorter than the admin's (GOD-T98). A country refusal is now sent again
// without the country, and the listing says so. Every request goes to a stub; nothing reaches a website.
// ALL DATA IS FAKE.

const SITE = 'https://site.example';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const COUNTRY_REFUSAL = { code: 'rest_invalid_param', message: 'Use a country name or code from the GOD Track country list.' };

let fetchSpy;
let saved;
beforeEach(() => {
  saved = { baseUrl: env.wordpressSyncBaseUrl, apiKey: env.wordpressApiKey, mediaUser: env.wordpressMediaUser };
  env.wordpressSyncBaseUrl = `${SITE}/wp-json/god/v1/admin`;
  env.wordpressApiKey = 'test-wordpress-key';
  env.wordpressMediaUser = ''; // no pictures in these listings
  fetchSpy = jest.spyOn(globalThis, 'fetch');
});
afterEach(() => {
  fetchSpy.mockRestore();
  env.wordpressSyncBaseUrl = saved.baseUrl;
  env.wordpressApiKey = saved.apiKey;
  env.wordpressMediaUser = saved.mediaUser;
});

const listing = (overrides = {}) => Opportunity.create({
  title: 'Test Fellowship in Albania',
  type: 'fellowship',
  company: 'Test Foundation',
  location: 'Tirana',
  country: 'Albania',
  description: 'A listing made in a test.',
  status: 'published',
  vetted: true,
  ...overrides,
});
const sentRecords = () => fetchSpy.mock.calls.map(([, options]) => JSON.parse(options.body).record);

describe('A country the website does not know never keeps a listing off the website', () => {
  it('sends the listing again without the country, and notes it on the listing', async () => {
    const record = await listing();
    fetchSpy.mockResolvedValueOnce(json(400, COUNTRY_REFUSAL)).mockResolvedValueOnce(json(201, { wordpressId: 9001 }));

    const result = await syncToWordpress('opportunities', record);

    expect(result).toMatchObject({ status: 'synced', wordpressId: '9001' });
    expect(sentRecords().map((sent) => sent.country)).toEqual(['Albania', undefined]);
    expect(sentRecords()[1]).toMatchObject({ title: 'Test Fellowship in Albania', location: 'Tirana', status: 'published' });
    const stored = await Opportunity.findById(record._id).lean();
    expect(stored.wordpressSync).toMatchObject({
      status: 'synced',
      wordpressId: '9001',
      note: 'The website does not know the country "Albania", so the listing was sent without a country.',
    });
    expect(stored.wordpressSync.lastError).toBeUndefined();
  });

  it('a later push the website takes whole clears the note', async () => {
    const record = await listing({ country: 'Ghana', wordpressSync: { wordpressId: '9001', status: 'synced', note: 'The website does not know the country "Albania", so the listing was sent without a country.' } });
    fetchSpy.mockResolvedValueOnce(json(200, { wordpressId: 9001 }));

    await syncToWordpress('opportunities', record);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sentRecords()[0].country).toBe('Ghana');
    expect((await Opportunity.findById(record._id).lean()).wordpressSync.note).toBeUndefined();
  });

  it('any other refusal is not retried, and stays a failure with the website\'s reason', async () => {
    const record = await listing();
    fetchSpy.mockResolvedValueOnce(json(422, { code: 'rest_invalid_param', message: 'Record fields must be scalar values.' }));

    const result = await syncToWordpress('opportunities', record);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'failed', error: 'Record fields must be scalar values.' });
  });

  it('when the second push fails too, the listing is failed with that reason and no note', async () => {
    const record = await listing();
    fetchSpy.mockResolvedValueOnce(json(400, COUNTRY_REFUSAL)).mockResolvedValueOnce(json(422, { message: 'An explicit unvetted publish is not allowed.' }));

    const result = await syncToWordpress('opportunities', record);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ status: 'failed', error: 'An explicit unvetted publish is not allowed.' });
    expect((await Opportunity.findById(record._id).lean()).wordpressSync.note).toBeUndefined();
  });

  it('a listing for Worldwide sends no country, so there is nothing to retry', async () => {
    const record = await listing({ country: 'Worldwide' });
    fetchSpy.mockResolvedValueOnce(json(201, { wordpressId: 9002 }));

    await syncToWordpress('opportunities', record);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sentRecords()[0].country).toBeUndefined();
  });
});
