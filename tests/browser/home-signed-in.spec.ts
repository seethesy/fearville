// The signed-in home (Play), at phone and desktop width: a resume banner
// while this device's table is open and not over, then Join a game, then
// Host a game and Practice in the sandbox, then Your tables.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createLobby,
  expectAccessible,
  expectNoSidewaysScroll,
  joinAsGuest,
  openFixture,
  skipTutorials,
} from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

async function signIn(page: Page) {
  await skipTutorials(page);
  await ownRateLimit(page);
  // The synthetic staging demo account signs in without a provider.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}

/**
 * Opens the home and waits until its session read has answered and rendered,
 * so a missing banner means the page decided there is none.
 */
async function loadHome(page: Page, title: string) {
  const session = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/session' &&
      r.request().method() === 'GET',
  );
  await page.goto('/');
  await session;
  await expect(
    page.getByRole('heading', { level: 1, name: title }),
  ).toBeVisible();
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

const openHome = (page: Page) => loadHome(page, 'Play');

const banner = (page: Page) =>
  page.getByRole('region', { name: 'Your table', exact: true });
const codeBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Session code' });
const joinButton = (page: Page) =>
  page.getByRole('button', { name: 'Join game' });
const hostButton = (page: Page) =>
  page.getByRole('button', { name: /^Host a game/ });
const sandboxButton = (page: Page) =>
  page.getByRole('button', { name: /^Practice in the sandbox/ });

/** The element ends above the floating bar on a phone, or the screen's foot. */
async function expectOnFirstScreen(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const bottom = await locator.evaluate(
    (el) => el.getBoundingClientRect().bottom,
  );
  const bar = page.locator('.shell-nav');
  const floor =
    page.viewportSize()!.width <= 800
      ? await bar.evaluate((el) => el.getBoundingClientRect().top)
      : page.viewportSize()!.height;
  expect(bottom).toBeLessThanOrEqual(floor);
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('with a table running, the banner, Join, Host a game and the sandbox fit the first screen', async ({
      page,
    }) => {
      await signIn(page);
      const code = await createLobby(page, 'Banner Storyteller');
      await openHome(page);

      await expect(banner(page)).toContainText('Your table');
      await expect(banner(page)).toContainText(`Lobby · Storyteller · ${code}`);
      for (const control of [
        banner(page).getByRole('link', { name: /^Rejoin lobby/ }),
        codeBox(page),
        joinButton(page),
        hostButton(page),
        sandboxButton(page),
      ])
        await expectOnFirstScreen(page, control);
      await expectNoSidewaysScroll(page);
      if (label === 'phone') await expectAccessible(page, 'play');

      // Modes that cannot be opened yet are not on the page.
      const main = page.getByRole('main');
      for (const word of ['Coming soon', 'Standard', 'Quickplay', 'Rated'])
        await expect(main).not.toContainText(word);

      // The banner opens the table as its Storyteller.
      await banner(page)
        .getByRole('link', { name: /^Rejoin lobby/ })
        .click();
      await page.waitForURL('**/table');
      await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Close lobby for everyone' }),
      ).toBeVisible();
    });

    test('with no table running the page starts at Join a game', async ({
      page,
    }) => {
      await signIn(page);
      await openHome(page);
      await expect(page.locator('.resume-banner')).toHaveCount(0);
      const title = await page
        .getByRole('heading', { level: 1, name: 'Play' })
        .evaluate((el) => el.getBoundingClientRect().bottom);
      const join = await page
        .getByRole('heading', { name: 'Join a game' })
        .evaluate((el) => el.getBoundingClientRect().top);
      // Only the title row's gap lies between the title and Join a game.
      expect(join - title).toBeLessThan(80);
      await expect(
        page.getByRole('heading', { name: 'Your tables' }),
      ).toBeVisible();

      // A code nobody uses is refused beside the form; Go on the code joins.
      await codeBox(page).fill('999999');
      await expect(codeBox(page)).toHaveAttribute('enterkeyhint', 'go');
      await codeBox(page).press('Enter');
      await expect(
        page.getByRole('region', { name: 'Join a game' }).getByRole('alert'),
      ).toHaveText('Session not found.');
    });
  });

test('Host a game and Practice in the sandbox open the table straight away', async ({
  page,
}) => {
  await signIn(page);
  await openHome(page);
  await hostButton(page).click();
  await page.waitForURL('**/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
  await expect(page.locator('.sandbox-toolbar')).toHaveCount(0);

  await page.setViewportSize(PHONE);
  await openHome(page);
  await sandboxButton(page).click();
  await page.waitForURL('**/table');
  await expect(
    page.getByRole('region', { name: 'Sandbox point of view' }),
  ).toBeVisible();
});

test('an ended or closed table never shows in the banner', async ({
  page,
  browser,
}) => {
  await signIn(page);

  // A game in progress shows; once this device's table has ended, it is gone.
  await openFixture(page, 'hms-discovery');
  await openHome(page);
  await expect(
    banner(page).getByRole('link', { name: /^Return to game/ }),
  ).toBeVisible();
  await openFixture(page, 'ended-traveler');
  await openHome(page);
  await expect(page.locator('.resume-banner')).toHaveCount(0);

  // A lobby shows until its Storyteller closes it, for the Storyteller and
  // for a player seated in it.
  const code = await createLobby(page, 'Closing Storyteller');
  const guestContext = await browser.newContext({ viewport: PHONE });
  const guest = await guestContext.newPage();
  await skipTutorials(guest);
  await ownRateLimit(guest);
  await joinAsGuest(guest, code, 'Player 2');
  await loadHome(guest, 'Join a game');
  await expect(
    guest
      .getByRole('region', { name: 'Your table', exact: true })
      .getByRole('link', { name: /^Rejoin lobby/ }),
  ).toBeVisible();
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(
      banner(page).getByRole('link', { name: /^Rejoin lobby/ }),
    ).toBeVisible();
  }
  const closed = await page.request.post('/api/session', {
    data: { action: 'deleteLobby' },
  });
  expect(closed.ok(), await closed.text()).toBe(true);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(
      page.getByRole('heading', { name: 'Join a game' }),
    ).toBeVisible();
    await expect(page.locator('.resume-banner')).toHaveCount(0);
  }

  await loadHome(guest, 'Join a game');
  await expect(guest.locator('.resume-banner')).toHaveCount(0);
  await guestContext.close();
});
