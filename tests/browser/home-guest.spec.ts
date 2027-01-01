// The Play page for a guest, at phone and desktop width: the closed gate, the
// code field and its button, the three squares, two links and Sign in on one
// screen. A code opens the table's popup, where a name takes a seat, and what
// goes wrong is said beside the code field.
import { expect, test, type Page } from '@playwright/test';
import {
  createLobby,
  expectAccessible,
  expectNoSidewaysScroll,
  onPhone,
  takeSeat,
} from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const codeBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Enter A Code' });
const joinButton = (page: Page) =>
  page.getByRole('button', { name: 'Join game' });
const square = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp('^' + name) });
const link = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'More to do' })
    .getByRole('link', { name });
const refusal = (page: Page) =>
  page.getByRole('region', { name: 'Enter A Code' }).getByRole('alert');

/** Where the element ends, measured from the top of the screen. */
async function bottomOf(locator: ReturnType<Page['locator']>) {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => el.getBoundingClientRect().bottom);
}

/** Look up `code` from the closed gate. */
async function enterCode(page: Page, code: string) {
  await codeBox(page).fill(code);
  await joinButton(page).click();
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the whole page fits on one screen, the code first${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await page.goto('/');
      const controls = [
        codeBox(page),
        joinButton(page),
        square(page, 'Host a Table'),
        link(page, 'Puzzle Room'),
        page.getByRole('link', { name: 'Terms' }),
      ];
      let previous = -1;
      for (const control of controls) {
        const bottom = await bottomOf(control);
        expect(bottom).toBeLessThanOrEqual(viewport.height);
        expect(bottom, 'in order').toBeGreaterThan(previous);
        previous = bottom;
      }
      if (label === 'phone') await expectAccessible(page, 'home');
      expect(
        await page.evaluate(
          () => document.scrollingElement!.scrollHeight - innerHeight,
        ),
        'nothing to scroll',
      ).toBeLessThanOrEqual(0);
      await expectNoSidewaysScroll(page);

      // One line on what the game is, and the legal and support pages.
      await expect(
        page.getByText(
          'A social deduction game you play in person, one phone each.',
        ),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Privacy' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Support' })).toBeVisible();

      const brand = page.getByRole('link', { name: 'Fearville', exact: true });
      await expect(brand.locator('img')).toBeVisible();
      await expect(brand.locator('span')).toBeVisible({
        visible: label === 'desktop',
      });

      // Tables of this kind are joined with a code, never offered here.
      const main = page.getByRole('main');
      for (const words of ['Online Play', 'AI Storyteller', 'private table'])
        await expect(main).not.toContainText(words);
      const online = square(page, 'Join Online');
      await expect(online).toBeDisabled();
      await expect(online).toContainText('Not available yet');
    });

    test('Sign in, Host a Table, Sandbox, Puzzle Room and How to play', async ({
      page,
    }) => {
      await page.goto('/');
      const dialog = page.getByRole('dialog', { name: 'Sign in' });

      // Sign in in the header and the two squares open the same sign-in.
      for (const button of [
        page.getByRole('banner').getByRole('button', { name: 'Sign in' }),
        square(page, 'Host a Table'),
        square(page, 'Sandbox'),
      ]) {
        await button.click();
        await expect(dialog).toBeVisible();
        for (const provider of ['Google', 'Apple'])
          await expect(
            dialog.getByRole('button', { name: 'Continue with ' + provider }),
          ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(button).toBeFocused();
      }

      await link(page, 'How to play').click();
      await page.waitForURL((url) => url.pathname === '/rules');
      await page.goBack();
      await link(page, 'Puzzle Room').click();
      await page.waitForURL((url) => url.pathname === '/puzzles');
    });
  });

test('on the smallest phone the code field and its button need no scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/');
  await expect(codeBox(page)).toBeInViewport({ ratio: 1 });
  await expect(joinButton(page)).toBeInViewport({ ratio: 1 });
  await expectNoSidewaysScroll(page);
});

test('a guest joins with a code and a name, and an unknown code is refused beside the field @webkit', async ({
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
    await enterCode(page, '999999');
    await expect(refusal(page)).toHaveText(
      'No open table has that code. Check it and try again.',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if (size === PHONE) await expectAccessible(page, 'join');
    // Typing again takes the refusal away.
    await codeBox(page).fill('99');
    await expect(refusal(page)).toHaveCount(0);
    await expect(joinButton(page)).toBeDisabled();
  }

  // A code that is known shows whose table it is; Go on the code looks it up
  // and Go on the name takes the seat.
  await page.goto('/');
  await codeBox(page).fill(code);
  await codeBox(page).press('Enter');
  const popup = page.getByRole('dialog', { name: 'Home Storyteller’s table' });
  await expect(popup).toContainText('Horrors of Fearville');
  await expect(popup).toContainText(`0 of 10 seated · ${code}`);
  const name = popup.getByRole('textbox', { name: 'Your name at the table' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('');
  await expect(
    popup.getByRole('button', { name: 'Take a seat' }),
  ).toBeDisabled();
  await name.fill('Guest Player');
  await name.press('Enter');
  await page.waitForURL('**/table');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();

  // On the Play page the first frame leads back to the seat.
  const table = page.getByRole('region', { name: 'Your table', exact: true });
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(table).toContainText('Home Storyteller’s table');
    await expect(table).toContainText('Lobby · 1 player');
    await expect(table).toContainText('Horrors of Fearville');
    await expect(table).not.toContainText('You are');
    const back = table.getByRole('button', { name: 'Rejoin' });
    expect(await bottomOf(back)).toBeLessThanOrEqual(size.height);
  }
  await table.getByRole('button', { name: 'Rejoin' }).click();
  await page.waitForURL('**/table');
  await expect(page.getByText('Guest Player').first()).toBeVisible();

  // The same code brings them back to that seat, without a name to type.
  await page.goto('/');
  await enterCode(page, code);
  await page.waitForURL('**/table');
  await expect(page.getByText('Guest Player').first()).toBeVisible();
});

test('a full table and a lost connection say so beside the code field', async ({
  page,
  browser,
}) => {
  const host = await browser.newContext();
  let code: string;
  try {
    code = await createLobby(await host.newPage(), 'Full Storyteller');
  } finally {
    await host.close();
  }
  await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const seat = await browser.newContext();
      const joined = await seat.request.post('/api/session', {
        data: { action: 'join', code, name: `Player ${i + 1}` },
        headers: {
          'cf-connecting-ip': `full-spec-${Math.random().toString(36).slice(2)}`,
        },
      });
      expect(joined.ok(), await joined.text()).toBe(true);
      await seat.close();
    }),
  );
  await ownRateLimit(page);
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await enterCode(page, code);
  await expect(refusal(page)).toContainText('full');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/');

  await page.route('**/api/session/preview*', (route) => route.abort());
  await enterCode(page, '123456');
  await expect(refusal(page)).toHaveText(
    'The connection was lost. Check your internet and try again.',
  );
});

test('an Online Play table is joined by its code, and what an AI Storyteller is shows before the seat', async ({
  page,
  browser,
}) => {
  const host = await browser.newContext();
  let code: string;
  try {
    code = await createLobby(await host.newPage(), 'Online Storyteller', {
      online: true,
    });
  } finally {
    await host.close();
  }
  await ownRateLimit(page);
  await page.setViewportSize(PHONE);

  // Tables the AI Storyteller runs are switched off here, so this one only
  // says that it is one; tests/automatic-table-integration.ts joins a real one.
  await page.route('**/api/session/preview*', async (route) => {
    const response = await route.fetch();
    const table = (await response.json()) as object;
    await route.fulfill({
      response,
      json: {
        ...table,
        notice: { minSeats: 5, seats: 10, online: true, rite: false },
      },
    });
  });
  await page.goto('/');
  await enterCode(page, code);
  const popup = page.getByRole('dialog', {
    name: 'The AI Storyteller runs this table',
  });
  await expect(popup).toContainText('No person is the Storyteller.');
  await expect(popup).toContainText(code);
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await page.unroute('**/api/session/preview*');

  await enterCode(page, code);
  await takeSeat(page, 'Online Guest');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();
});

test('the support page opens without an account and names an address', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await page.getByRole('link', { name: 'Support' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Support' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: /^[^@\s]+@[^@\s]+$/ }),
  ).toHaveAttribute('href', /^mailto:[^@]+@/);
  await expectAccessible(page, 'support');
  await expectNoSidewaysScroll(page);
});
