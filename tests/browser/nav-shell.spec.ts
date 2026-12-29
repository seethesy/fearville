// One navigation shell for the hub and the Puzzle Room: a bar of five icons
// on a phone, the same five with their words in a left sidebar on a PC, and
// Help and Settings on every page.
import { expect, test, type Page } from '@playwright/test';
import { skipTutorials } from './support';
import { ownRateLimit } from './puzzles';

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1440, height: 900 };
const DESTINATIONS = ['Play', 'Puzzles', 'Social', 'Rules', 'Profile'];
const PAGES = [
  { path: '/', current: 'Play' },
  { path: '/puzzles', current: 'Puzzles' },
  { path: '/friends', current: 'Social' },
  { path: '/rules', current: 'Rules' },
  { path: '/account', current: 'Profile' },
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
          name: (label.textContent ?? '').trim(),
          current: item.getAttribute('aria-current'),
          box: round(item.getBoundingClientRect()),
          labelShown: getComputedStyle(label).clipPath === 'none',
          labelHeight: Math.round(label.getBoundingClientRect().height),
          iconScale: new DOMMatrix(getComputedStyle(icon).transform).a,
          iconColor: getComputedStyle(icon).color,
        };
      }),
    };
  });
}

/** The same five destinations, one marked current, and no second navigation. */
async function expectDestinations(page: Page, current: string, where: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const brand = page.getByRole('link', { name: 'Fearville', exact: true });
  await expect(brand).toHaveAttribute('href', '/');
  await expect(brand.locator('img')).toBeVisible();
  await expect(brand.locator('span')).toBeVisible({
    visible: page.viewportSize()!.width > 800,
  });
  // By spoken name: a phone shows the icons alone.
  await expect(nav(page).getByRole('link')).toHaveCount(DESTINATIONS.length);
  for (const [i, name] of DESTINATIONS.entries())
    await expect(
      nav(page).getByRole('link').nth(i),
      `${where}: ${name}`,
    ).toHaveAccessibleName(new RegExp(`^${name}( \\d+ waiting)?$`));
  const marked = nav(page).locator('[aria-current="page"]');
  await expect(marked, `${where}: current destination`).toHaveCount(1);
  await expect(marked).toHaveAccessibleName(
    new RegExp(`^${current}( \\d+ waiting)?$`),
  );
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

test('On a phone every hub page and the Puzzle Room share one bar of icons', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await signInDemo(page);
  await page.setViewportSize(PHONE);
  let brandBox;
  let first: Awaited<ReturnType<typeof readNav>> | undefined;
  for (const { path, current } of PAGES) {
    await page.goto(path);
    await expectDestinations(page, current, path);
    for (const width of [375, PHONE.width]) {
      await page.setViewportSize({ ...PHONE, width });
      const brand = page.locator('.hub-brand');
      await expect(brand.locator('span')).toBeHidden();
      const box = await brand.locator('img').boundingBox();
      expect(box).toMatchObject({ width: 36, height: 36 });
      brandBox ??= box;
      expect(box, `${path} at ${width}: same logo placement`).toEqual(brandBox);
    }
    const bar = await readNav(page);
    // The bar lies along the bottom edge, from side to side.
    expect(bar.position, `${path}: bar position`).toBe('fixed');
    expect(bar.box.left, `${path}: bar left`).toBe(0);
    expect(bar.box.width, `${path}: bar width`).toBe(PHONE.width);
    expect(bar.box.top + bar.box.height).toBe(PHONE.height);
    expect(bar.box.top).toBeGreaterThan(PHONE.height - 80);
    const resting = bar.items.find((item) => !item.current)!;
    for (const item of bar.items) {
      // Icons alone; the current one is lit.
      expect(item.labelShown, `${path}: ${item.name} label`).toBe(false);
      if (item.current)
        expect(item.iconColor, `${path}: lit`).not.toBe(resting.iconColor);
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

  // The narrowest phone keeps every target.
  await page.setViewportSize({ width: 320, height: 600 });
  for (const item of (await readNav(page)).items) {
    expect(item.box.width, `320: ${item.name}`).toBeGreaterThanOrEqual(44);
    expect(item.box.height, `320: ${item.name}`).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize(PHONE);

  // Puzzles opens the Puzzle Room from another page.
  await page.goto('/rules');
  await nav(page).getByRole('link', { name: 'Puzzles' }).click();
  await expect(page).toHaveURL(/\/puzzles$/);
  await expectDestinations(page, 'Puzzles', 'after tapping Puzzles');
});

test('The current icon grows, and is only lit under Reduce motion', async ({
  page,
}) => {
  // The suite starts with animations off.
  await page.addInitScript(() => localStorage.removeItem('fearville-motion'));
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await page.goto('/rules');
  const sizes = async () =>
    (await readNav(page)).items.map((item) => item.iconScale.toFixed(2));
  await expect.poll(sizes).toEqual(['1.00', '1.00', '1.00', '1.12', '1.00']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(sizes).toEqual(['1.00', '1.00', '1.00', '1.00', '1.00']);
  const { items } = await readNav(page);
  expect(items[3].iconColor).not.toBe(items[0].iconColor);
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
    // A left sidebar: the items stack, each with its word beside its icon.
    expect(
      bar.box.left + bar.box.width,
      `${path}: sidebar`,
    ).toBeLessThanOrEqual(240);
    for (const [i, item] of bar.items.entries()) {
      expect(item.labelHeight, `${path}: ${item.name} label`).toBeGreaterThan(
        0,
      );
      expect(item.labelShown, `${path}: ${item.name} label`).toBe(true);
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
      .getByRole('link', { name: 'Fearville', exact: true })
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
  await expectDestinations(page, 'Profile', 'after Enter on Profile');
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
  await page.goto('/puzzles?pattern=board&level=2&seed=browser-1');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();
  // The one screen without the bar: Back leaves the puzzle instead.
  await expect(nav(page)).toBeHidden();
  await expect(page.locator('nav:not(main nav)')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
  await expectDestinations(page, 'Puzzles', 'back from a puzzle');
  await expect(nav(page)).toBeVisible();

  await page.setViewportSize(WIDE);
  await page.goto('/puzzles?pattern=board&level=2&seed=browser-2');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Escape Fearville' }),
  ).toBeVisible();
  await expect(nav(page)).toBeVisible();
  await expect(
    nav(page).locator('[aria-current="page"]'),
    'a puzzle in play is in Puzzles',
  ).toHaveText(['Puzzles']);
});
