// One navigation shell for the hub and the Puzzle Room: a floating bar with
// five labelled destinations on a phone, the same five in a left sidebar on
// a PC, and Help and Settings on every page.
import { expect, test, type Page } from '@playwright/test';
import { skipTutorials } from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1440, height: 900 };
const DESTINATIONS = ['Play', 'Puzzles', 'Social', 'Rules', 'Account'];
const PAGES = [
  { path: '/', current: 'Play' },
  { path: '/puzzles', current: 'Puzzles' },
  { path: '/friends', current: 'Social' },
  { path: '/rules', current: 'Rules' },
  { path: '/account', current: 'Account' },
];

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Main navigation' });

async function signInDemo(page: Page) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}

/** Where the navigation and each of its items sit, and how they are laid out. */
async function readNav(page: Page) {
  return nav(page).evaluate((bar) => {
    const round = (box: DOMRect) => ({
      left: Math.round(box.left),
      top: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
    });
    return {
      position: getComputedStyle(bar).position,
      box: round(bar.getBoundingClientRect()),
      items: [...bar.querySelectorAll('a')].map((item) => {
        const label = item.querySelector('.shell-label')!;
        const icon = item.querySelector('svg')!;
        return {
          name: (item.textContent ?? '').trim(),
          current: item.getAttribute('aria-current'),
          box: round(item.getBoundingClientRect()),
          labelHeight: Math.round(label.getBoundingClientRect().height),
          labelSize: parseFloat(getComputedStyle(label).fontSize),
          iconAbove:
            icon.getBoundingClientRect().bottom <=
            label.getBoundingClientRect().top + 1,
        };
      }),
    };
  });
}

/** The same five destinations, one marked current, and no second navigation. */
async function expectDestinations(page: Page, current: string, where: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(nav(page).getByRole('link')).toHaveText(DESTINATIONS);
  await expect(
    nav(page).locator('[aria-current="page"]'),
    `${where}: current destination`,
  ).toHaveText([current]);
  // The shell's navigation is the only one around the page's content (the
  // rulebook keeps its jump list inside the page).
  await expect(
    page.locator('nav:not(main nav)'),
    `${where}: one navigation`,
  ).toHaveCount(1);
  await expect(page.locator('.hub-header, .hub-nav')).toHaveCount(0);
}

async function expectHelpAndSettings(page: Page, where: string) {
  for (const [button, dialog] of [
    ['Help', 'Help & tutorials'],
    ['Settings', 'Settings'],
  ]) {
    const control = page.getByRole('button', {
      name: new RegExp(`^${button}`),
    });
    await expect(control, `${where}: ${button}`).toBeVisible();
    const box = (await control.boundingBox())!;
    expect(box.width, `${where}: ${button} width`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${where}: ${button} height`).toBeGreaterThanOrEqual(44);
    await control.click();
    const opened = page.getByRole('dialog', { name: dialog });
    await expect(opened, `${where}: ${dialog}`).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opened).toBeHidden();
  }
}

test('On a phone every hub page and the Puzzle Room share one floating bar', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await signInDemo(page);
  await page.setViewportSize(PHONE);
  let first: Awaited<ReturnType<typeof readNav>> | undefined;
  for (const { path, current } of PAGES) {
    await page.goto(path);
    await expectDestinations(page, current, path);
    const bar = await readNav(page);
    // A floating bar: fixed above the bottom edge, inside the side margins.
    expect(bar.position, `${path}: bar position`).toBe('fixed');
    expect(bar.box.left, `${path}: bar left`).toBeGreaterThanOrEqual(8);
    expect(bar.box.left + bar.box.width).toBeLessThanOrEqual(PHONE.width - 8);
    expect(bar.box.top + bar.box.height).toBeLessThan(PHONE.height);
    expect(bar.box.top).toBeGreaterThan(PHONE.height - 120);
    for (const item of bar.items) {
      // Every destination shows its icon above a readable label.
      expect(item.labelHeight, `${path}: ${item.name} label`).toBeGreaterThan(
        0,
      );
      expect(
        item.labelSize,
        `${path}: ${item.name} size`,
      ).toBeGreaterThanOrEqual(12);
      expect(item.iconAbove, `${path}: ${item.name} icon`).toBe(true);
      expect(
        item.box.width,
        `${path}: ${item.name} width`,
      ).toBeGreaterThanOrEqual(44);
      expect(item.box.height).toBeGreaterThanOrEqual(44);
      expect(item.box.top, `${path}: one row`).toBe(bar.items[0].box.top);
    }
    // The same bar on every page.
    first ??= bar;
    expect(bar.box, `${path}: same bar`).toEqual(first.box);
    expect(
      bar.items.map((item) => item.box),
      `${path}: same items`,
    ).toEqual(first.items.map((item) => item.box));
    await expectHelpAndSettings(page, path);

    // The page's last control scrolls clear of the bar.
    const clear = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const barTop = document
        .querySelector('.shell-nav')!
        .getBoundingClientRect().top;
      const controls = [
        ...document.querySelectorAll(
          '.shell-body :is(a, button, input, select, textarea)',
        ),
      ].filter((el) => el.getBoundingClientRect().height > 0);
      const lowest = Math.max(
        ...controls.map((el) => el.getBoundingClientRect().bottom),
      );
      return { barTop, lowest, count: controls.length };
    });
    expect(clear.count, `${path}: controls`).toBeGreaterThan(0);
    expect(clear.lowest, `${path}: last control`).toBeLessThanOrEqual(
      clear.barTop,
    );
  }

  // Puzzles opens the Puzzle Room from another page.
  await page.goto('/rules');
  await nav(page).getByRole('link', { name: 'Puzzles' }).click();
  await expect(page).toHaveURL(/\/puzzles$/);
  await expectDestinations(page, 'Puzzles', 'after tapping Puzzles');
});

test('On a PC every hub page and the Puzzle Room share one sidebar', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await signInDemo(page);
  await page.setViewportSize(WIDE);
  let first: Awaited<ReturnType<typeof readNav>> | undefined;
  for (const { path, current } of PAGES) {
    await page.goto(path);
    await expectDestinations(page, current, path);
    const bar = await readNav(page);
    // A left sidebar: the items stack, each with its label beside its icon.
    expect(
      bar.box.left + bar.box.width,
      `${path}: sidebar`,
    ).toBeLessThanOrEqual(240);
    for (const [i, item] of bar.items.entries()) {
      expect(item.labelHeight, `${path}: ${item.name} label`).toBeGreaterThan(
        0,
      );
      expect(item.iconAbove, `${path}: ${item.name} icon`).toBe(false);
      expect(item.box.height).toBeGreaterThanOrEqual(44);
      if (i)
        expect(item.box.top, `${path}: stacked`).toBeGreaterThan(
          bar.items[i - 1].box.top,
        );
    }
    first ??= bar;
    expect(bar.box, `${path}: same sidebar`).toEqual(first.box);
    // The mark sits above the destinations; Help, Settings and the player
    // sit below them.
    const side = page.locator('.shell-side');
    const mark = (await side
      .getByRole('link', { name: 'Fearville home' })
      .boundingBox())!;
    expect(mark.y).toBeLessThan(bar.box.top);
    const help = (await side
      .getByRole('button', { name: /^Help/ })
      .boundingBox())!;
    const settings = (await side
      .getByRole('button', { name: 'Settings' })
      .boundingBox())!;
    const player = (await side.locator('.shell-user').boundingBox())!;
    expect(help.y).toBeGreaterThan(bar.box.top + bar.box.height);
    expect(settings.y).toBeGreaterThan(help.y);
    expect(player.y).toBeGreaterThan(settings.y);
    await expect(side.locator('.shell-user')).toContainText('@');
    await expectHelpAndSettings(page, path);
  }

  // The keyboard moves through the destinations in order.
  await page.goto('/');
  await nav(page).getByRole('link', { name: 'Play' }).focus();
  for (const name of DESTINATIONS.slice(1)) {
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('link', { name })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/account$/);
  await expectDestinations(page, 'Account', 'after Enter on Account');
});

test('A guest sees the same five destinations and no player in the sidebar', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const size of [PHONE, WIDE]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await expectDestinations(page, 'Rules', `guest at ${size.width}`);
    await expect(page.locator('.shell-user')).toHaveCount(0);
    await expectHelpAndSettings(page, `guest at ${size.width}`);
  }
});

test('A puzzle in play has the whole phone; a PC keeps the sidebar', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await page.setViewportSize(PHONE);
  await page.goto('/puzzles?pattern=board&difficulty=easy&seed=browser-1');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();
  // The one exception to the floating bar: Back leaves the puzzle instead.
  await expect(nav(page)).toBeHidden();
  await expect(page.locator('nav:not(main nav)')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
  await expectDestinations(page, 'Puzzles', 'back from a puzzle');
  await expect(nav(page)).toBeVisible();

  await page.setViewportSize(WIDE);
  await page.goto('/puzzles?pattern=board&difficulty=easy&seed=browser-1');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();
  await expect(nav(page)).toBeVisible();
  await expect(
    nav(page).locator('[aria-current="page"]'),
    'a puzzle in play is in Puzzles',
  ).toHaveText(['Puzzles']);
});
