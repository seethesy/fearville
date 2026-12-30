// Advanced Rules: one tap from Rules, on the public pages and inside a table's
// Rules tab, with a card for each role that a link opens.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  closeNightPopups,
  createLobby,
  emptySeat,
  expectAccessible,
  expectNoSidewaysScroll,
  joinAsGuest,
  onPhone,
  openSizedFixture,
  openTab,
  skipTutorials,
} from './support';

const HORRORS = 'Horrors of Fearville';
const CELESTIALS = 'Divine Celestials';
const sign = (page: Page, name: string) => page.getByRole('radio', { name });
const title = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const card = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
/** Opens every card of the page, whatever it covers. */
const openCards = (page: Page) =>
  page
    .locator('.rules-card :is(h2, h3) > button[aria-expanded="false"]')
    .evaluateAll((buttons) =>
      buttons.forEach((button) => (button as HTMLElement).click()),
    );

test(`Advanced Rules: one tap from Rules without an account, under its own title, and back${onPhone(true)}`, async ({
  page,
}) => {
  await skipTutorials(page);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await sign(page, HORRORS).click();
    await expect(page.getByText('Read to new players')).toHaveCount(0);
    // The row, or on a PC the section list beside it.
    await page
      .locator(size === PHONE ? '.rules-row' : '.rules-index-links')
      .getByRole('link', { name: 'Advanced Rules' })
      .click();
    await expect(page).toHaveURL(/\/rules\/advanced$/);
    await expect(page).toHaveTitle('Advanced Rules · Fearville');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Advanced Rules' }),
    ).toBeVisible();

    await card(page, 'Read to new players').click();
    const intro = page.getByRole('region', { name: 'Read to new players' });
    await expect(intro).toContainText('Welcome to Fearville.');
    await card(page, 'Shared rulings').click();
    await expect(page.locator('#ruling-visits')).toBeVisible();
    await sign(page, CELESTIALS).click();
    await expect(intro).toContainText('Welcome to Divine Celestials.');
    await sign(page, HORRORS).click();
    await expectNoSidewaysScroll(page);

    await page.getByRole('main').getByRole('link', { name: 'Rules' }).click();
    await expect(page).toHaveURL(/\/rules$/);
    await expect(page).toHaveTitle('Fearville');
    await expect(card(page, 'How to Play')).toBeVisible();
  }
});

test('Advanced Rules: a link opens one card, and an earlier link still leads there', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  for (const [path, script, name] of [
    ['/rules/advanced#role-bodydouble', HORRORS, 'Body Double Plus'],
    ['/rules/advanced#dc-curse-vengeful', CELESTIALS, 'Vengeful'],
    // These paragraphs had their own card on Rules.
    ['/rules#read-holyMoonStars', CELESTIALS, 'Read to new players'],
    ['/rules#read-horrors', HORRORS, 'Read to new players'],
    ['/rules/advanced#role-wukong', CELESTIALS, 'Wukong Plus'],
  ]) {
    await page.goto('about:blank');
    await page.goto(path);
    await expect(page).toHaveURL(
      new RegExp(`/rules/advanced#${path.split('#')[1]}$`),
    );
    await expect(sign(page, script)).toBeChecked();
    const opened = card(page, name);
    await expect(opened).toHaveAttribute('aria-expanded', 'true');
    await expect(opened).toBeInViewport();
    // The other cards stay closed.
    await expect(
      page.locator('.rules-entry button[aria-expanded="true"]'),
    ).toHaveCount(name === 'Read to new players' ? 0 : 1);
  }
  // Every role of either script says how it works and has rulings.
  const roles = page.locator('.rules-entry[id^="role-"]');
  for (const script of [HORRORS, CELESTIALS]) {
    await sign(page, script).click();
    await expect(roles).toHaveCount(30);
    await openCards(page);
    await expect(
      roles.getByRole('heading', { name: 'How it works' }),
    ).toHaveCount(30);
    await expectAccessible(page, 'advanced rules');
    for (const rulings of await roles.locator('.rulings').all())
      expect(await rulings.getByRole('listitem').count()).toBeGreaterThan(0);
  }
});

test('Advanced Rules: with every card open, twice the text size never scrolls sideways', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(SMALL_PHONE);
  await page.goto('/rules/advanced');
  for (const script of [HORRORS, CELESTIALS]) {
    await sign(page, script).click();
    await openCards(page);
    await expect(
      page.locator('.rules-card :is(h2, h3) > button[aria-expanded="false"]'),
    ).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    const larger = await page.addStyleTag({
      content: 'html { font-size: 200% } body { font-size: 1rem }',
    });
    await expectNoSidewaysScroll(page);
    await larger.evaluate((style) => (style as HTMLElement).remove());
  }
});

test('Advanced Rules opens in a table’s Rules tab, which stays live and has its way back', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  const code = await createLobby(page, 'Morgan');
  const guests: Page[] = [];
  for (const name of ['Alex', 'Riley']) {
    const context = await browser.newContext({ viewport: PHONE });
    const guest = await context.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, name);
    guests.push(guest);
  }
  const [player, other] = guests;
  await emptySeat(player, 1).click();
  // The page and its live connection must be the same ones afterwards.
  let sockets = 0;
  player.on('websocket', () => sockets++);
  await player.evaluate(() => {
    (window as { samePage?: boolean }).samePage = true;
  });
  await openTab(player, 'Rules');
  await player.getByRole('button', { name: 'Advanced Rules' }).click();
  await expect(title(player, 'Advanced Rules')).toBeFocused();
  await expect(player).toHaveURL(/\/table$/);
  await card(player, 'Shared rulings').click();
  await expect(player.locator('#ruling-fear')).toBeVisible();
  await expectNoSidewaysScroll(player);

  // Somebody else sits down while the rules are open.
  await emptySeat(other, 2).click();
  await player
    .locator('.advanced-head')
    .getByRole('button', { name: 'Rules' })
    .click();
  await expect(
    player.getByRole('button', { name: 'Advanced Rules' }),
  ).toBeFocused();
  await openTab(player, 'Lobby');
  await expect(
    player.getByRole('button', { name: /^Seat 2, Riley/ }),
  ).toBeVisible();
  expect(
    await player.evaluate(() => (window as { samePage?: boolean }).samePage),
  ).toBe(true);
  expect(sockets).toBe(0);
  for (const guest of guests) await guest.context().close();
});

test('Advanced Rules at a Standard table neither shows nor finds a Plus role', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize(PHONE);
  for (const { script, plus, names, sought } of [
    {
      script: 'horrors',
      plus: 'horrorsPlus',
      names: /Tracker|Mayor|Body Double|Guardian|Voodoo|Exorcist|Plus/,
      sought: 'Body Double',
    },
    {
      script: 'holyMoonStars',
      plus: 'celestialsPlus',
      names:
        /Prophet|Quasar|Gravedigger|Star-crossed|Amaterasu|Red Tulip|Aurora|Isis|Wukong|Necromancer|Dying Star|Dreameater/,
      sought: 'Wukong',
    },
  ] as const) {
    await openSizedFixture(page, 'discussion', { script, seats: 9 });
    await openTab(page, 'Rules');
    await card(page, 'Advanced Rules').click();
    await expect(title(page, 'Advanced Rules')).toBeVisible();
    const roles = page.locator('.rules-entry[id^="role-"]');
    await expect(roles).toHaveCount(18);
    await openCards(page);
    await expect(page.locator('.rules-reference')).not.toContainText(names);
    const search = page
      .getByRole('searchbox', { name: 'Search the rules' })
      .filter({ visible: true });
    await search.fill(sought);
    await expect(
      page.getByText(`No matches for “${sought}”.`).filter({ visible: true }),
    ).toBeVisible();
    // A Plus table has them all.
    await openSizedFixture(page, 'discussion', { script: plus, seats: 12 });
    await openTab(page, 'Rules');
    await card(page, 'Advanced Rules').click();
    await expect(roles).toHaveCount(30);
  }
});
