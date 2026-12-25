// The page a player sees when a page crashes, at phone and desktop width: the
// message, Reload and the way back to Play. The pages are made to throw by
// data no server sends, so nothing in the app exists for these tests.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  breakShell,
  breakTable,
  createLobby,
  expectNoSidewaysScroll,
  expectWithinWidth,
  joinAsGuest,
  skipTutorials,
} from './support';

const title = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Something went wrong.' });
const reload = (page: Page) => page.getByRole('button', { name: 'Reload' });
const back = (page: Page) => page.getByRole('link', { name: 'Back to Play' });
const seat = (page: Page) =>
  page.getByRole('heading', { name: 'Seat 2 · you' });

/** The error page fits the screen and says nothing of the error. */
async function expectErrorPage(page: Page) {
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveText(
    /^Something went wrong\.This page stopped working\. Reload it to carry on\.ReloadBack to Play$/,
  );
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await expectWithinWidth(reload(page));
    await expectWithinWidth(back(page));
    await expectNoSidewaysScroll(page);
  }
}

test('a table that crashes shows the error page, and Reload brings the player back to their seat', async ({
  page,
  browser,
}) => {
  const code = await createLobby(page, 'Crash Storyteller');
  const context = await browser.newContext({ viewport: PHONE });
  try {
    const guest = await context.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Crash Guest');
    await guest.getByRole('button', { name: 'Claim seat 2' }).click();
    await expect(seat(guest)).toBeVisible();

    const mend = await breakTable(guest);
    await guest.reload();
    await expectErrorPage(guest);
    // Inside the hub's shell: the navigation still works.
    await expect(
      guest.getByRole('navigation', { name: 'Main navigation' }),
    ).toBeVisible();

    // Reload, from the keyboard, opens the same address again.
    mend();
    await reload(guest).focus();
    await guest.keyboard.press('Enter');
    await expect(seat(guest)).toBeVisible();
    expect(new URL(guest.url()).pathname).toBe('/table');
  } finally {
    await context.close();
  }
});

test('a crash that takes the navigation with it still shows the message and both ways on', async ({
  page,
}) => {
  await breakShell(page);
  await page.goto('/rules?from=test');
  await expectErrorPage(page);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  // The page keeps Fearville's look: the layout's stylesheet is still there.
  await expect(title(page)).toHaveCSS('font-family', /Metal Mania/);

  await page.unroute('**/api/accounts');
  await reload(page).click();
  await expect(
    page.getByRole('group', { name: 'Rules and scripts' }),
  ).toBeVisible();
  expect(page.url()).toMatch(/\/rules\?from=test$/);

  await breakShell(page);
  await page.reload();
  await expect(title(page)).toBeVisible();
  await page.unroute('**/api/accounts');
  await back(page).focus();
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.pathname === '/');
});
