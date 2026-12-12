// Shared steps for the browser smoke suite (FEAR-7).
import { expect, type Page } from '@playwright/test';

/**
 * Tutorial popups appear on a first visit and cover the table. Skip each one
 * whenever it would block an action.
 */
export async function skipTutorials(page: Page) {
  const tutorial = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Skip', exact: true }) });
  await page.addLocatorHandler(tutorial, async (dialog) => {
    await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
  });
}

/**
 * Private night popups (a role's glimpse, introduction or night choice) open
 * over the table when the Sandbox Storyteller views a seat. Close them.
 */
export async function closeNightPopups(page: Page) {
  const popup = page.getByRole('dialog', {
    name: /^(The Gargoyle’s glimpse|Your team introduction|Your night choice)$/,
  });
  await page.addLocatorHandler(popup, async () => {
    await page.keyboard.press('Escape');
  });
}

/**
 * Reset a named staging fixture (lib/staging/fixtures.ts) through
 * `/api/staging`, which also signs this browser in as its Storyteller, then
 * open the table. Callers wait for the element they need, never for network
 * idle: the table keeps a socket open and polls.
 */
export async function openFixture(page: Page, fixture: string) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
}
