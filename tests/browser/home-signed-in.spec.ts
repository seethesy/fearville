// The signed-in Play page, at phone and desktop width: this device's table
// first while it is open and not over, then the code field, then Host a Table,
// Join Online and Sandbox, then the account's other open tables.
import { expect, test, type Page } from '@playwright/test';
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
 * Opens the page and waits until its session read has answered and rendered,
 * so a missing table means the page decided there is none.
 */
async function openHome(page: Page) {
  const session = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/session' &&
      r.request().method() === 'GET',
  );
  await page.goto('/');
  await session;
  await expect(codeBox(page)).toBeVisible();
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

const table = (page: Page) =>
  page.getByRole('region', { name: 'Your table', exact: true });
const rejoin = (page: Page) =>
  table(page).getByRole('button', { name: 'Rejoin' });
const codeBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Enter A Code' });
const joinButton = (page: Page) =>
  page.getByRole('button', { name: 'Join game' });
const hostButton = (page: Page) =>
  page.getByRole('button', { name: 'Host a Table' });
const sandboxButton = (page: Page) =>
  page.getByRole('button', { name: 'Sandbox' });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('with a table open, the way back, the code and the squares fit the first screen', async ({
      page,
    }) => {
      await signIn(page);
      await createLobby(page, 'Frame Storyteller');
      await openHome(page);

      await expect(table(page)).toContainText('Your table');
      await expect(table(page)).toContainText('Lobby · 0 players');
      await expect(table(page)).toContainText('Horrors of Fearville');
      await expect(table(page)).toContainText('You are the Storyteller');
      const bar = page.locator('.shell-nav');
      const floor =
        label === 'phone'
          ? await bar.evaluate((el) => el.getBoundingClientRect().top)
          : viewport.height;
      let previous = -1;
      for (const control of [
        rejoin(page),
        codeBox(page),
        joinButton(page),
        sandboxButton(page),
      ]) {
        const bottom = await control.evaluate(
          (el) => el.getBoundingClientRect().bottom,
        );
        expect(bottom).toBeLessThanOrEqual(floor);
        expect(bottom, 'in order').toBeGreaterThan(previous);
        previous = bottom;
      }
      await expectNoSidewaysScroll(page);
      if (label === 'phone') await expectAccessible(page, 'play');

      // One gold button: Rejoin, until a whole code is in.
      const gold = page.getByRole('main').locator('.primary:enabled');
      await expect(gold).toHaveText(['Rejoin']);
      await codeBox(page).fill('123456');
      await expect(gold).toHaveText(['Join game']);
      await codeBox(page).fill('');

      // Ways to play that the page does not offer.
      const main = page.getByRole('main');
      for (const words of ['Online Play', 'AI Storyteller', 'private table'])
        await expect(main).not.toContainText(words);
      await expect(
        page.getByRole('button', { name: /^Join Online/ }),
      ).toBeDisabled();

      await rejoin(page).click();
      await page.waitForURL('**/table');
      await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Close lobby for everyone' }),
      ).toBeVisible();
    });

    test('with no table open the page starts at the code', async ({ page }) => {
      await signIn(page);
      await openHome(page);
      await expect(table(page)).toHaveCount(0);

      // A code nobody uses is refused beside the field; Go looks it up.
      await codeBox(page).fill('999999');
      await expect(codeBox(page)).toHaveAttribute('enterkeyhint', 'go');
      await codeBox(page).press('Enter');
      await expect(
        page.getByRole('region', { name: 'Enter A Code' }).getByRole('alert'),
      ).toHaveText('No open table has that code. Check it and try again.');
    });
  });

test('on the smallest phone the code field and its button need no scrolling, with a table to rejoin above them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await signIn(page);
  await createLobby(page, 'Small Storyteller');
  await openHome(page);
  await expect(rejoin(page)).toBeInViewport({ ratio: 1 });
  const bar = await page
    .locator('.shell-nav')
    .evaluate((el) => el.getBoundingClientRect().top);
  for (const control of [codeBox(page), joinButton(page)])
    expect(
      await control.evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(bar);
  await expectNoSidewaysScroll(page);
});

test('Host a Table opens a lobby on the chosen script and shows its code, and Sandbox says what it is first', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await signIn(page);
  await openHome(page);
  await hostButton(page).click();
  const popup = page.getByRole('dialog');
  const signs = popup.getByRole('radiogroup', { name: 'Script' });
  await signs.getByRole('radio', { name: 'Divine Celestials' }).click();
  await popup.getByRole('button', { name: 'Open the table' }).click();
  await expect(
    popup.getByRole('heading', { name: 'Your table is open' }),
  ).toBeVisible();
  const code = (await popup.getByText(/^Code( \d){6}$/).textContent())!
    .replace('Code', '')
    .replaceAll(' ', '');
  expect(code).toMatch(/^\d{6}$/);
  await expect(popup.getByRole('button', { name: 'Share' })).toBeVisible();

  // Closed here, the table is still theirs, on the script they chose.
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await expect(table(page)).toContainText('Divine Celestials');
  await expect(table(page)).toContainText('Lobby · 0 players');

  // Another one, and straight in.
  await hostButton(page).click();
  await signs.getByRole('radio', { name: 'Divine Celestials' }).click();
  await popup.getByRole('button', { name: 'Open the table' }).click();
  await popup.getByRole('button', { name: 'Go in' }).click();
  await page.waitForURL('**/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
  await expect(page.locator('.sandbox-toolbar')).toHaveCount(0);
  const game = await (await page.request.get('/api/session')).json();
  expect(game).toMatchObject({
    phase: 'lobby',
    host: true,
    scriptName: 'Divine Celestials',
  });

  // The first table is among the account's others.
  await openHome(page);
  const others = page.getByRole('region', { name: 'Your other tables' });
  await others.getByRole('button', { name: 'Rejoin ' + code }).click();
  await page.waitForURL('**/table');
  expect(
    (await (await page.request.get('/api/session')).json()) as object,
  ).toMatchObject({ code });

  await openHome(page);
  await sandboxButton(page).click();
  await expect(popup).toContainText('Nothing here is saved');
  await popup.getByRole('button', { name: 'Open the sandbox' }).click();
  await page.waitForURL('**/table');
  await expect(
    page.getByRole('region', { name: 'Sandbox point of view' }),
  ).toBeVisible();
});

test('an invite link opens the table’s popup with the name filled in', async ({
  page,
  browser,
}) => {
  const host = await browser.newContext();
  let code: string;
  try {
    code = await createLobby(await host.newPage(), 'Link Storyteller');
  } finally {
    await host.close();
  }
  await page.setViewportSize(PHONE);
  await signIn(page);
  // The demo account is both people here: look at the table as a stranger.
  await page.route('**/api/session/preview*', async (route) => {
    const response = await route.fetch();
    const { seated: _, ...stranger } = (await response.json()) as {
      seated?: boolean;
    };
    await route.fulfill({ response, json: stranger });
  });
  await page.goto('/?join=' + code);
  const popup = page.getByRole('dialog', { name: 'Link Storyteller’s table' });
  await expect(popup).toContainText(code);
  await expect(
    popup.getByRole('textbox', { name: 'Your name at the table' }),
  ).not.toHaveValue('');
  await expect(
    popup.getByRole('button', { name: 'Take a seat' }),
  ).toBeEnabled();
  // Closed, the link is used up.
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('the way back says how the night stands, and when the person is an observer', async ({
  page,
}) => {
  await signIn(page);
  await openFixture(page, 'rite-board');
  await openHome(page);
  await expect(table(page)).toContainText('Night 2 · 12 players');
  await expect(table(page)).toContainText('You are the Storyteller');

  await page.route('**/api/session', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const seat = (await response.json()) as object;
    await route.fulfill({
      response,
      json: { ...seat, host: false, observer: true },
    });
  });
  await openHome(page);
  await expect(table(page)).toContainText('’s table');
  await expect(table(page)).toContainText('You are an observer');
  await rejoin(page).click();
  await page.waitForURL('**/table');
});

test('an ended or closed table is never the way back', async ({
  page,
  browser,
}) => {
  await signIn(page);

  // A game in progress shows; once this device's table has ended, it is gone.
  await openFixture(page, 'hms-discovery');
  await openHome(page);
  await expect(rejoin(page)).toBeVisible();
  await openFixture(page, 'ended-traveler');
  await openHome(page);
  await expect(table(page)).toHaveCount(0);

  // A lobby shows until its Storyteller closes it, for the Storyteller and
  // for a player seated in it.
  const code = await createLobby(page, 'Closing Storyteller');
  const guestContext = await browser.newContext({ viewport: PHONE });
  const guest = await guestContext.newPage();
  await skipTutorials(guest);
  await ownRateLimit(guest);
  await joinAsGuest(guest, code, 'Player 2');
  await openHome(guest);
  await expect(rejoin(guest)).toBeVisible();
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(rejoin(page)).toBeVisible();
  }
  const closed = await page.request.post('/api/session', {
    data: { action: 'deleteLobby' },
  });
  expect(closed.ok(), await closed.text()).toBe(true);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(table(page)).toHaveCount(0);
  }
  await openHome(guest);
  await expect(table(guest)).toHaveCount(0);
  await guestContext.close();
});
