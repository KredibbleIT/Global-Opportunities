/**
 * A channel people made in the app, as the dashboard shows it: its real owner, how many people follow it, and the posts in its feed,
 * which staff can remove. Before this, the owner read "Public", the followers "Unavailable", and the page said "No posts yet" even for a
 * channel flagged for spam.
 *
 * Real API only: the channel "E2E App Channel" comes from kredibble-backend/scripts/e2e-server.js. ALL DATA IS FAKE.
 */
import { expect, test } from '@playwright/test';
import { MOCK_RUN, defaultBaseUrl } from './mode';

const BASE_URL = defaultBaseUrl();
const CHANNEL = 'E2E App Channel';

test.describe('A channel made in the app', () => {
  test.skip(MOCK_RUN, 'needs the seeded channel of the real e2e API');

  test('shows its owner, followers and feed posts, and a flagged post can be removed', async ({ page }) => {
    await page.goto(`${BASE_URL}/community`, { timeout: 30_000 });
    const row = page.getByTestId('table-row').filter({ hasText: CHANNEL });
    await expect(row).toContainText('E2E Holdings', { timeout: 15_000 });
    await expect(row).not.toContainText('Unavailable');
    await row.getByRole('link').first().click();
    await expect(page).toHaveURL(/\/community\/[0-9a-f]{24}/, { timeout: 15_000 });

    // It opens on the feed posts, the flagged one first.
    await expect(page.getByRole('tab', { name: 'Feed posts' })).toHaveAttribute('aria-selected', 'true');
    const posts = page.getByRole('list', { name: 'Feed posts' }).getByRole('listitem');
    await expect(posts).toHaveCount(2);
    await expect(posts.first()).toContainText('E2E flagged feed post');
    await expect(posts.first()).toContainText('Flagged');
    await expect(posts.nth(1).getByRole('link', { name: /Read the guide/ })).toHaveAttribute('href', 'https://example.com/guide');

    // The group chat is still there, and is a separate thing.
    await page.getByRole('tab', { name: 'Group chat' }).click();
    await expect(page.getByText('No posts yet. Write the first one below.')).toBeVisible();
    await page.getByRole('tab', { name: 'Feed posts' }).click();

    // Cancel keeps the post; Remove post deletes it on the server too.
    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog', { name: 'Remove this post?' }));
    await page.getByRole('button', { name: 'Remove post by E2E Seeker' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(posts).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove post by E2E Seeker' }).click();
    await dialog.getByRole('button', { name: 'Remove post' }).click();
    await expect(page.getByText('The post by E2E Seeker was removed.')).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await expect(posts).toHaveCount(1, { timeout: 15_000 });
    await expect(posts.first()).toContainText('E2E ordinary feed post');
  });
});
