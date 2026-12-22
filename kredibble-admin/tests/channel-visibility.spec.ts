/**
 * Switching a community channel between public and private in "Edit channel" (GOD-T128).
 *
 *  - Mock mode (npm run test:e2e:mock): the switch is saved in the sample store and kept when the window is opened again.
 *  - Real API (npm run test:e2e): a private channel is created through the dashboard, made public, and is still public after a reload.
 *
 * ALL DATA IS FAKE.
 */
import { expect, test, type Page } from '@playwright/test';
import { MOCK_RUN, defaultBaseUrl } from './mode';

const BASE_URL = defaultBaseUrl();

async function openEdit(page: Page, name: string) {
  await page.getByRole('button', { name: `Channel actions for ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit channel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit channel' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('Edit channel switches a channel between public and private, and says what that does before it is saved', async ({ page }) => {
  await page.goto(`${BASE_URL}/community`, { timeout: 30_000 });
  let name: string;
  if (MOCK_RUN) {
    const label = await page.getByRole('button', { name: /^Channel actions for/ }).first().getAttribute('aria-label');
    name = String(label).replace('Channel actions for ', '');
  } else {
    name = `Test Visibility ${Date.now()}`;
    await page.getByRole('button', { name: 'Create channel' }).first().click();
    const create = page.getByRole('dialog', { name: 'Create channel' });
    await create.getByLabel('Name').fill(name);
    await create.getByRole('button', { name: 'Create channel' }).click();
    await expect(create).toHaveCount(0);
  }

  // Sample channels start public; a channel created in the dashboard starts private.
  const [from, to, warning] = MOCK_RUN
    ? ['Public', 'Private (invite only)', 'only current members can still find and read this channel']
    : ['Private (invite only)', 'Public', 'can read everything already posted here'];

  const dialog = await openEdit(page, name);
  const visibility = dialog.getByRole('combobox', { name: 'Who can join' });
  await expect(visibility).toContainText(from);
  await expect(dialog.getByText(warning)).toHaveCount(0);
  await visibility.click();
  await page.getByRole('option', { name: to }).click();
  await expect(visibility).toContainText(to);
  await expect(dialog.getByText(warning)).toBeVisible();
  await dialog.getByTestId('edit-channel-save').click();
  await expect(page.getByText(`${name} was updated.`)).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toHaveCount(0);

  if (!MOCK_RUN) await page.reload();
  const again = await openEdit(page, name);
  await expect(again.getByRole('combobox', { name: 'Who can join' })).toContainText(to);
});
