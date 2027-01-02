/**
 * The website copy of a curated listing (GOD-T112 follow-up): the admin says when the website refused a listing or its picture.
 *
 *  - "Website status (no browser)": how the API's `wordpressSync` and a save's `sync` become what the admin says (src/lib/website-sync.ts).
 *  - "Website card and the note after Save (real API)": a draft that is not vetted yet says it is not sent and why; a picture the
 *    website refused is reported after Save and on the listing page. The test API has no website connection, so the refused picture
 *    is put into the API's answers here, worded as WordPress refused Thrive's on 27 Nov 2026.
 *
 * ALL DATA IS FAKE.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { MOCK_RUN, defaultBaseUrl } from './mode';
import { pictureErrorText, websiteSaveProblem, websiteStatusOf, websiteSummary, websiteUnpublishProblem, type ListingWebsiteStatus } from '../src/lib/website-sync';

const BASE_URL = defaultBaseUrl();
const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const REFUSED = 'logo: Sorry, you are not allowed to create posts as this user. (https://example.org/wp-json/wp/v2/media). Check WORDPRESS_MEDIA_USER and WORDPRESS_MEDIA_APP_PASSWORD, and that the user may upload files.';

test.describe('Website status (no browser)', () => {
  test('a listing the website has, with a refused picture: synced, with the WordPress id and the picture error', () => {
    const status = websiteStatusOf({
      sync: { status: 'synced', wordpressId: '8539' },
      wordpressSync: { status: 'synced', wordpressId: '8539', lastAttemptAt: '2026-11-27T10:00:00.000Z', media: { lastError: ` ${REFUSED} ` } },
    });
    expect(status).toEqual({ state: 'synced', wordpressId: '8539', reason: undefined, pictureError: REFUSED, lastAttemptAt: '2026-11-27T10:00:00.000Z' });
    expect(websiteSaveProblem('Thrive', status)).toBe('Thrive was saved and sent to the website, but its picture was not. The reason is under Website on the listing page.');
    expect(websiteUnpublishProblem('Thrive', status)).toBeUndefined(); // the website heard about it
    // the main line names the missing picture, so it never reads "the latest changes" above a refusal
    expect(websiteSummary(status!, true)).toBe('The website has the latest changes, except the picture.');
    expect(websiteSummary(status!, false)).toBe('The website has the latest changes as a draft, except the picture. It shows there once the listing is published.');
  });

  test('the same refusal for the logo and the cover is said once; different ones are kept as the API wrote them', () => {
    const reason = 'Sorry, you are not allowed to create posts as this user. (https://example.org/wp-json/wp/v2/media).';
    expect(pictureErrorText(`logo: ${reason} cover: ${reason}`)).toBe(`logo and cover: ${reason}`);
    expect(websiteStatusOf({ wordpressSync: { status: 'synced', media: { lastError: `logo: ${reason} cover: ${reason}` } } })?.pictureError).toBe(`logo and cover: ${reason}`);
    expect(pictureErrorText(`logo: ${reason} cover: WordPress returned 413`)).toBe(`logo: ${reason} cover: WordPress returned 413`);
    expect(pictureErrorText(`cover: ${reason}`)).toBe(`cover: ${reason}`);
  });

  test('a refused listing: failed, with the reason from the save, and both notes say the website was not updated', () => {
    const status = websiteStatusOf({ sync: { status: 'failed', error: 'WordPress returned 500' }, wordpressSync: { status: 'failed', lastError: 'WordPress returned 500' } });
    expect(status?.state).toBe('failed');
    expect(status?.reason).toBe('WordPress returned 500');
    expect(websiteSummary(status!, true)).toBe('The website was not updated. Save the listing again to try again.');
    expect(websiteSaveProblem('Thrive', status)).toBe('Thrive was saved, but the website was not updated. The reason is under Website on the listing page.');
    expect(websiteUnpublishProblem('Thrive', status)).toBe('Thrive was unpublished here, but the website was not updated, so it may still show the listing. The reason is under Website on the listing page.');
  });

  test('a listing not sent yet says why in plain words, and an old picture error is not shown for it', () => {
    const unvetted = websiteStatusOf({ wordpressSync: { status: 'pending', lastError: 'Awaiting opportunity vetting before WordPress publication', media: { lastError: REFUSED } } })!;
    expect(unvetted.pictureError).toBeUndefined(); // the pictures were not sent this time, so that error may be out of date
    expect(websiteSummary(unvetted, false)).toBe('Not sent to the website yet: it is sent once the listing is vetted.');
    expect(websiteSaveProblem('Thrive', unvetted)).toBeUndefined(); // expected for a draft: nothing went wrong

    const notSetUp = websiteStatusOf({ sync: { status: 'pending' }, wordpressSync: { status: 'pending', lastError: 'WordPress sync is not configured' } })!;
    expect(websiteSummary(notSetUp, true)).toBe('Not sent to the website yet: the connection to the website is not set up on the server.');
    expect(websiteSummary({ state: 'pending', reason: 'Something new' }, true)).toBe('Not sent to the website yet: Something new.');
    expect(websiteSummary({ state: 'pending' }, true)).toBe('Not sent to the website yet.');
  });

  test('a note on a listing the website took (a country not on its list) shows only while it is synced', () => {
    const note = 'The website does not know the country "Albania", so the listing was sent without a country.';
    expect(websiteStatusOf({ wordpressSync: { status: 'synced', wordpressId: '9001', note } })?.note).toBe(note);
    expect(websiteStatusOf({ wordpressSync: { status: 'failed', lastError: 'x', note } })?.note).toBeUndefined();
    expect(websiteSaveProblem('Albania listing', websiteStatusOf({ wordpressSync: { status: 'synced', note } }))).toBeUndefined(); // saved and live: not an error
  });

  test('synced says whether the website shows it; no status, or one the admin does not know, shows nothing', () => {
    const synced: ListingWebsiteStatus = { state: 'synced', wordpressId: '8539' };
    expect(websiteSummary(synced, true)).toBe('The website has the latest changes.');
    expect(websiteSummary(synced, false)).toBe('The website has the latest changes as a draft. It shows there once the listing is published.');
    expect(websiteSaveProblem('Thrive', synced)).toBeUndefined();
    expect(websiteStatusOf({})).toBeUndefined();
    expect(websiteStatusOf({ wordpressSync: null, sync: null })).toBeUndefined();
    expect(websiteStatusOf({ wordpressSync: { status: 'queued' } })).toBeUndefined();
    expect(websiteSaveProblem('Thrive', undefined)).toBeUndefined();
    // a synced listing has no reason, even if one was left behind
    expect(websiteStatusOf({ wordpressSync: { status: 'synced', lastError: 'old' } })?.reason).toBeUndefined();
  });
});

test.describe('Website card and the note after Save (real API)', () => {
  test.skip(MOCK_RUN, 'real API only: sample listings have no website status');
  test.use({ viewport: { width: 1440, height: 900 } });

  /** Fills the required fields of a new listing. */
  const fillBasics = async (page: Page, title: string) => {
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Description', { exact: true }).fill('A listing saved by the website status test.');
    await page.getByLabel('Offering organisation').fill('Test Organisation');
    await page.getByRole('combobox', { name: 'Opportunity type' }).click();
    await page.getByRole('option', { name: 'Programmes' }).click();
    await page.getByRole('combobox', { name: 'Country' }).click();
    await page.getByRole('option', { name: 'Ghana' }).click();
    await page.getByLabel('Application deadline').fill('2099-12-31');
    await page.getByLabel('Official application link').fill('https://example.org/apply');
  };

  const deleteListing = (page: Page, id: string | undefined) =>
    id ? page.evaluate(async ({ api, id }) => { await fetch(`${api}/admin/opportunities/${id}`, { method: 'DELETE', credentials: 'include' }); }, { api: API_URL, id }) : undefined;

  test('a draft that is not vetted yet: a plain "saved" note, and the Website card says it is sent once vetted', async ({ page }) => {
    test.setTimeout(90_000);
    const title = `E2E website pending ${Date.now()}`;
    await page.goto(`${BASE_URL}/opportunities/new`, { timeout: 30_000 });
    await page.getByTestId('sidebar-toggle').waitFor();
    await fillBasics(page, title);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(`${title} was saved as a draft.`)).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/opportunities\/[0-9a-f]{24}$/, { timeout: 15_000 });
    const id = /([0-9a-f]{24})$/.exec(page.url())?.[1];
    try {
      // a fresh load: the status comes from the API's record, not from the save
      await page.reload();
      const card = page.getByRole('region', { name: 'Website' });
      await expect(card.getByTestId('website-status')).toHaveText('Not sent to the website yet: it is sent once the listing is vetted.');
      await expect(card.getByTestId('website-picture-error')).toHaveCount(0);
      await expect(card.getByTestId('website-error')).toHaveCount(0);
      await expect(card).toContainText('Last attempt');
    } finally {
      await deleteListing(page, id);
    }
  });

  test('a picture the website refused: the note after Save says so, and the listing page shows the reason and the WordPress id', async ({ page }) => {
    test.setTimeout(90_000);
    const title = `E2E website picture ${Date.now()}`;
    /** The API's answer, as if the website had the listing but refused its picture. */
    const refusePicture = async (route: Route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body?.data && typeof body.data === 'object') {
        body.data.wordpressSync = { status: 'synced', wordpressId: '8539', lastAttemptAt: new Date().toISOString(), media: { lastError: REFUSED } };
        if (route.request().method() !== 'GET') body.data.sync = { status: 'synced', wordpressId: '8539' };
      }
      await route.fulfill({ response, json: body });
    };
    // The create (POST /admin/opportunities) and the listing page's read (GET /admin/opportunities/:id); everything else goes through.
    await page.route(/\/admin\/opportunities(\/[0-9a-f]{24})?$/, (route) => {
      const method = route.request().method();
      const one = /\/[0-9a-f]{24}$/.test(route.request().url());
      return (method === 'POST' && !one) || (method === 'GET' && one) ? refusePicture(route) : route.continue();
    });

    await page.goto(`${BASE_URL}/opportunities/new`, { timeout: 30_000 });
    await page.getByTestId('sidebar-toggle').waitFor();
    await fillBasics(page, title);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(`${title} was saved and sent to the website, but its picture was not. The reason is under Website on the listing page.`)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(`${title} was saved as a draft.`)).toHaveCount(0); // the problem replaces the plain success
    await expect(page).toHaveURL(/\/opportunities\/[0-9a-f]{24}$/, { timeout: 15_000 });
    const id = /([0-9a-f]{24})$/.exec(page.url())?.[1];
    try {
      const card = page.getByRole('region', { name: 'Website' });
      await expect(card.getByTestId('website-status')).toHaveText('The website has the latest changes as a draft, except the picture. It shows there once the listing is published.');
      await expect(card.getByTestId('website-picture-error')).toHaveText(`The picture was not sent: ${REFUSED} Save the listing again to try again.`);
      await expect(card.getByTestId('website-error')).toHaveCount(0);
      await expect(card).toContainText('WordPress ID');
      await expect(card).toContainText('8539');
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await deleteListing(page, id);
    }
  });
});
