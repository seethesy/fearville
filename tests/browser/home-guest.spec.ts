// The guest home, at phone and desktop width: one screen with the join form
// first (code, name, Join), then Host a game, Puzzle Room and How to play.
import { expect, test, type Page } from '@playwright/test';
import {
  createLobby,
  expectAccessible,
  expectNoSidewaysScroll,
  onPhone,
} from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const codeBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Session code' });
const nameBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Lobby name' });
const joinButton = (page: Page) =>
  page.getByRole('button', { name: 'Join game' });
const ways = (page: Page) => page.getByRole('region', { name: 'More ways in' });
const row = (page: Page, name: string) =>
  ways(page).getByRole(name === 'Host a game' ? 'button' : 'link', {
    name: new RegExp('^' + name),
  });
const ROWS = ['Host a game', 'Puzzle Room', 'How to play'];

/** Where the element ends, measured from the top of the screen. */
async function bottomOf(page: Page, locator: ReturnType<Page['locator']>) {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => el.getBoundingClientRect().bottom);
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the whole guest home fits on one screen, join first${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await page.goto('/');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Join a game' }),
      ).toBeVisible();
      if (label === 'phone') await expectAccessible(page, 'home');

      // The code field, the name field, Join and the three rows, in that
      // order, all above the bottom of the screen.
      const controls = [
        codeBox(page),
        nameBox(page),
        joinButton(page),
        ...ROWS.map((name) => row(page, name)),
      ];
      let previous = -1;
      for (const control of controls) {
        const bottom = await bottomOf(page, control);
        expect(bottom).toBeLessThanOrEqual(viewport.height);
        expect(bottom, 'in order').toBeGreaterThan(previous);
        previous = bottom;
      }
      expect(
        await page.evaluate(
          () => document.scrollingElement!.scrollHeight - innerHeight,
        ),
        'nothing to scroll',
      ).toBeLessThanOrEqual(0);
      await expectNoSidewaysScroll(page);

      // No introduction, rules or script sections, and no links to them.
      for (const heading of [
        'What is Fearville?',
        'The rules of the town.',
        'Choose a script.',
      ])
        await expect(page.getByRole('heading', { name: heading })).toHaveCount(
          0,
        );
      await expect(
        page.locator(
          'a[href*="#about"], a[href*="#rules"], a[href*="#scripts"], a[href*="#play"], a[href*="#signin"]',
        ),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Continue as guest' }),
      ).toHaveCount(0);

      // The code field is one tap away, and Go on it moves on to the name.
      await codeBox(page).click();
      await expect(codeBox(page)).toBeFocused();
      await expect(codeBox(page)).toHaveAttribute('enterkeyhint', 'next');
      await expect(nameBox(page)).toHaveAttribute('enterkeyhint', 'go');
      await codeBox(page).fill('482913');
      await page.keyboard.press('Enter');
      await expect(nameBox(page)).toBeFocused();
    });

    test('Sign in, Host a game, Puzzle Room and How to play', async ({
      page,
    }) => {
      await page.goto('/');
      const dialog = page.getByRole('dialog', { name: 'Sign in' });

      // Sign in in the header and Host a game open the same sign-in.
      await page
        .getByRole('banner')
        .getByRole('button', { name: 'Sign in' })
        .click();
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('button', { name: 'Continue with Google' }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await row(page, 'Host a game').click();
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('button', { name: 'Continue with Apple' }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(row(page, 'Host a game')).toBeFocused();

      await row(page, 'How to play').click();
      await page.waitForURL((url) => url.pathname === '/rules');
      await page.goBack();
      await row(page, 'Puzzle Room').click();
      await page.waitForURL((url) => url.pathname === '/puzzles');
    });
  });

test('a guest joins with a code and a name, and an unknown code is refused beside the form @webkit', async ({
  page,
  browser,
}) => {
  // The Storyteller's lobby, from its own browser.
  const host = await browser.newContext();
  let code: string;
  try {
    code = await createLobby(await host.newPage(), 'Home Storyteller');
  } finally {
    await host.close();
  }
  await ownRateLimit(page);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await codeBox(page).fill('999999');
    await nameBox(page).fill('Guest Player');
    await joinButton(page).click();
    const panel = page.locator('.entry-panel');
    await expect(panel.getByRole('alert')).toHaveText('Session not found.');
    if (size === PHONE) await expectAccessible(page, 'join');
  }

  // A valid code and name join the table; Go on the name submits.
  await page.goto('/');
  await codeBox(page).fill(code);
  await nameBox(page).fill('Guest Player');
  await nameBox(page).press('Enter');
  await page.waitForURL('**/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();

  // Back home, the resume banner names the table and returns the guest to
  // their seat.
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/');
    const banner = page.getByRole('region', {
      name: 'Your table',
      exact: true,
    });
    await expect(banner).toContainText('’s table');
    await expect(banner).toContainText(`Lobby · Player · ${code}`);
    const back = banner.getByRole('link', { name: /^Rejoin lobby/ });
    await expect(back).toBeVisible();
    expect(await bottomOf(page, back)).toBeLessThanOrEqual(size.height);
  }
  await page.getByRole('link', { name: /^Rejoin lobby/ }).click();
  await page.waitForURL('**/table');
  await expect(page.getByText('Guest Player').first()).toBeVisible();
});
