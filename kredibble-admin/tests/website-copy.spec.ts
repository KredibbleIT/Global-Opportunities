/**
 * GOD-T85: Settings > Integrations > "Website listings": the tally of website and app listings, and the copy of the website's
 * listings into the app.
 *
 *  - Real API: the test API has no website connected, so the card says so and offers Try again.
 *  - Real API, with the API's answers stood in for (the test API cannot reach a website): the tally, the skipped list, the
 *    confirm step, the copy in batches (a failed listing is left out of the next batch), the result and the notes.
 *  - Mock mode: no card (it reads the live website, and sample data has none).
 *
 * ALL DATA IS FAKE.
 */
import { expect, test, type Route } from '@playwright/test';
import { MOCK_RUN, defaultBaseUrl } from './mode';

const BASE_URL = defaultBaseUrl();

const PLAN = {
  website: 6,
  inApp: 1,
  toCopy: [
    { wordpressId: '8482', title: 'Pan African Journalism Awards 2027', websiteCategory: 'Award', appType: 'grant' },
    { wordpressId: '8514', title: 'FES Young Leaders 2027', websiteCategory: 'Conference', appType: 'event' },
    { wordpressId: '8508', title: 'Precursor Internship', websiteCategory: 'Jobs & Internships', appType: 'job' },
  ],
  skipped: [{ wordpressId: '7001', title: 'ATRIUM Summer School 2027', reason: 'It has no category on the website.' }],
};

const json = (route: Route, data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status < 400 ? { data } : { success: false, error: { message: data } }) });

test.describe('Website listings card (GOD-T85)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('mock mode has no card: it reads the live website', async ({ page }) => {
    test.skip(!MOCK_RUN, 'mock mode only');
    await page.goto(`${BASE_URL}/settings/integrations`, { timeout: 30_000 });
    await expect(page.getByRole('region', { name: 'WordPress' })).toBeVisible();
    await expect(page.getByTestId('website-copy')).toHaveCount(0);
  });

  test('real API with no website connected: the card says so, and Try again asks again', async ({ page }) => {
    test.skip(MOCK_RUN, 'real API only');
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/admin/sync/website-copy') && request.method() === 'GET') asked += 1;
    });
    await page.goto(`${BASE_URL}/settings/integrations`, { timeout: 30_000 });
    const card = page.getByRole('region', { name: 'Website listings' });
    await expect(card.getByTestId('website-copy-error')).toContainText('The website is not connected', { timeout: 15_000 });
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => asked).toBeGreaterThanOrEqual(2);
  });

  test('the tally, the skipped list, and a copy in batches with a failure and notes', async ({ page }) => {
    test.skip(MOCK_RUN, 'real API only');
    const batches: { limit?: number; exclude?: string[] }[] = [];
    let copiedAll = false;
    await page.route(/\/admin\/sync\/website-copy$/, async (route) => {
      if (route.request().method() === 'GET') {
        return json(route, copiedAll ? { ...PLAN, inApp: 3, toCopy: [PLAN.toCopy[0]] } : PLAN);
      }
      const body = route.request().postDataJSON() as { limit?: number; exclude?: string[] };
      batches.push(body);
      if (batches.length === 1) {
        // the first batch: one listing fails, one is copied with a note
        return json(route, {
          copied: [{ id: 'a'.repeat(24), wordpressId: '8514', title: 'FES Young Leaders 2027', notes: ['Its description had content the app cannot show (img); check it before saving.'] }],
          failed: [{ wordpressId: '8482', title: 'Pan African Journalism Awards 2027', reason: 'The website answered 404 for https://site.example/pan/' }],
          remaining: 1,
          skipped: 1,
        });
      }
      copiedAll = true;
      return json(route, { copied: [{ id: 'b'.repeat(24), wordpressId: '8508', title: 'Precursor Internship', notes: [] }], failed: [], remaining: 0, skipped: 1 });
    });

    await page.goto(`${BASE_URL}/settings/integrations`, { timeout: 30_000 });
    const card = page.getByRole('region', { name: 'Website listings' });
    const tally = card.getByTestId('website-copy-tally');
    await expect(tally).toContainText('6');
    await expect(tally).toContainText('On the website');
    await expect(tally).toContainText('Already in the app');
    await card.getByText('1 skipped: the website team can fix these, then copy again').click();
    await expect(card.getByTestId('website-copy-skipped')).toContainText('ATRIUM Summer School 2027. It has no category on the website.');

    await card.getByRole('button', { name: 'Copy 3 listings' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Copy 3 listings from the website?' });
    await expect(dialog).toContainText('published and vetted');
    await expect(dialog).toContainText('nothing is changed on the website now');
    await dialog.getByRole('button', { name: 'Copy 3 listings' }).click();

    const result = card.getByTestId('website-copy-result');
    await expect(result).toContainText('2 listings copied; 1 could not be copied:', { timeout: 15_000 });
    await expect(result).toContainText('Pan African Journalism Awards 2027: The website answered 404');
    await result.getByText('1 note to check before saving these listings in the admin').click();
    await expect(result).toContainText('FES Young Leaders 2027: Its description had content the app cannot show (img)');
    await expect(page.getByText('2 listings were copied from the website.')).toBeVisible();

    // batches of 10; the failed listing is left out of the next batch
    expect(batches).toEqual([{ limit: 10, exclude: [] }, { limit: 10, exclude: ['8482'] }]);
    // the plan is read again: what is left now
    await expect(card.getByRole('button', { name: 'Copy 1 listing' })).toBeVisible();
  });
});
