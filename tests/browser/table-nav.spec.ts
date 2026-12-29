// The table sits in the shared navigation shell: its tabs fill the sidebar
// on a PC and the bar of icons on a phone, where the Storyteller's later tabs
// open from More. Home, Settings and Help sit together in one style.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FALLBACK_POLL_MS } from '../../lib/game/socket-client.ts';
import {
  createLobby,
  joinAsGuest,
  expectNoSidewaysScroll,
  closeNightPopups,
  controlTime,
  openFixture,
  openTab,
  passTime,
  skipTutorials,
  viewAs,
} from './support';

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1440, height: 900 };
const header = (page: Page) => page.locator('header.table-header');
const tabs = (page: Page) =>
  page.getByRole('tablist', { name: 'Game navigation' }).getByRole('tab');
const more = (page: Page) =>
  page.getByRole('button', { name: 'More', exact: true });

/** The words of each tab, without counts or badges: shown in the sidebar and
    spoken on a phone. */
const labels = (page: Page) =>
  tabs(page).evaluateAll((all) =>
    all.map((tab) => tab.querySelector('.shell-label')?.textContent ?? ''),
  );

/** The lucide drawing each item uses. */
const icons = (items: Locator) =>
  items.evaluateAll((all) =>
    all.map(
      (item) =>
        [...(item.querySelector('svg')?.classList ?? [])].find(
          (name) => name.startsWith('lucide-') && name !== 'lucide-icon',
        ) ?? '',
    ),
  );

/** What an item looks like: the properties the hub and the table share. */
const look = (item: Locator) =>
  item.evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      color: style.color,
      background: style.backgroundColor,
      border: style.borderTopColor,
      radius: style.borderTopLeftRadius,
      size: style.fontSize,
      weight: style.fontWeight,
      direction: style.flexDirection,
      height: Math.round(box.height),
    };
  });

/** The navigation container: where it sits and how it is drawn. */
const barLook = (page: Page) =>
  page.locator('.shell-nav').evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      position: style.position,
      background: style.backgroundColor,
      border: style.borderTopColor,
      radius: style.borderTopLeftRadius,
      left: Math.round(box.left),
      width: Math.round(box.width),
      height: Math.round(box.height),
      fromBottom: Math.round(innerHeight - box.bottom),
    };
  });

async function expectNoScrollbar(page: Page, where: string) {
  const fit = await page.locator('.shell-side').evaluate((side) => ({
    tall: side.scrollHeight <= side.clientHeight,
    wide: side.scrollWidth <= side.clientWidth,
    list: [...side.querySelectorAll('.shell-nav, .shell-tabs')].every(
      (el) =>
        el.scrollHeight <= el.clientHeight + 1 &&
        el.scrollWidth <= el.clientWidth + 1,
    ),
  }));
  expect(fit, where).toEqual({ tall: true, wide: true, list: true });
}

test('On a PC the Storyteller’s six tabs fill the sidebar above Home, Settings and Help', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFixture(page, 'discussion');
  await expect(tabs(page).first()).toBeVisible();
  expect(await labels(page)).toEqual([
    'Game',
    'Seats',
    'Messages',
    'Session Recap',
    'Rules',
    'Controls',
  ]);
  await expect(more(page)).toHaveCount(0);

  // Every tab has its own drawing, and none is the Settings gear.
  const drawn = await icons(tabs(page));
  expect(new Set(drawn).size, drawn.join(' ')).toBe(6);
  expect(drawn).not.toContain('lucide-settings');
  // Rules is the scroll and Controls the sliders.
  expect(drawn[4]).toBe('lucide-scroll-text');
  expect(drawn[5]).toBe('lucide-sliders-horizontal');

  // Every tab shows without a scrollbar, also in a short window.
  for (const size of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    await page.setViewportSize(size);
    for (const tab of await tabs(page).all())
      await expect(tab).toBeInViewport();
    await expectNoScrollbar(page, `${size.width}×${size.height}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // The head count stays; the connection line shows only while it is down.
  await expect(header(page)).toContainText('12 players · 12 alive');
  await expect(header(page)).not.toContainText('Live updates');
  await expect(header(page)).not.toContainText('Reconnecting');

  // Home above Settings and Help, in one button style.
  const home = header(page).getByRole('link', { name: 'Home', exact: true });
  const settings = header(page).getByRole('button', { name: 'Settings' });
  const help = header(page).getByRole('button', { name: /^Help/ });
  await expect(home).toHaveAttribute('href', '/');
  await expect(home).toHaveText('Home');
  await expect(help).toHaveText('');
  await expect(help).toHaveAttribute('aria-label', /^Help/);
  const [homeBox, settingsBox, helpBox] = [
    (await home.boundingBox())!,
    (await settings.boundingBox())!,
    (await help.boundingBox())!,
  ];
  expect(homeBox.y + homeBox.height).toBeLessThanOrEqual(settingsBox.y);
  expect(settingsBox.y).toBe(helpBox.y);
  expect(helpBox.x).toBeGreaterThan(settingsBox.x);
  expect(Math.round(homeBox.x)).toBe(Math.round(settingsBox.x));
  expect(Math.round(homeBox.x + homeBox.width)).toBe(
    Math.round(helpBox.x + helpBox.width),
  );
  const style = (button: Locator) =>
    button.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.borderTopColor,
        s.borderTopWidth,
        s.borderTopLeftRadius,
        s.backgroundColor,
        s.color,
        Math.round(el.getBoundingClientRect().height),
      ].join(' ');
    });
  expect(await style(settings)).toBe(await style(home));
  expect(await style(help)).toBe(await style(home));

  // Home is no longer a button in the page.
  await expect(page.getByText('Return home')).toHaveCount(0);
  await expect(
    page.locator('main').getByRole('link', { name: 'Home' }),
  ).toHaveCount(0);

  // The keyboard walks the tabs in the order they are shown.
  await tabs(page).first().focus();
  for (const name of ['Seats', 'Messages', 'Session Recap', 'Rules']) {
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tab', { name })).toBeFocused();
  }

  // In the lobby the first tab is Lobby, and closing it still asks first.
  await openFixture(page, 'lobby');
  await expect(tabs(page).first()).toHaveText('Lobby');
  await page.getByRole('button', { name: 'Close lobby for everyone' }).click();
  const confirm = page.getByRole('alertdialog', {
    name: 'Close this lobby for everyone?',
  });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeHidden();
  await expect(tabs(page).first()).toBeVisible();
});

test('The page of the tab before is gone the moment the next one shows', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'lobby');
  // Every change to the page is read as it lands, before it is painted.
  const most = await page.evaluateHandle(() => {
    const seen = { panels: 0 };
    const read = () => {
      const shown = [
        ...document.querySelectorAll('.game-tabs [role="tabpanel"]'),
      ].filter((panel) => panel.checkVisibility());
      seen.panels = Math.max(seen.panels, shown.length);
    };
    read();
    new MutationObserver(read).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    return seen;
  });
  for (const tab of ['Setup', 'Messages', 'Lobby']) {
    await openTab(page, tab);
    await expect(page.getByRole('tabpanel', { name: tab })).toBeVisible();
  }
  expect(await most.evaluate((seen) => seen.panels)).toBe(1);
});

test('On a phone the Storyteller’s bar holds Game, Seats, Messages and More', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize(PHONE);
  await openFixture(page, 'discussion');
  await expect(more(page)).toBeVisible();
  expect(await labels(page)).toEqual(['Game', 'Seats', 'Messages']);

  // One row of four icons, each named for a screen reader and wide enough to
  // tap.
  const items = page.locator('.shell-nav > * > .shell-item');
  await expect(items).toHaveCount(4);
  for (const [i, name] of ['Game', 'Seats', 'Messages', 'More'].entries())
    await expect(items.nth(i)).toHaveAccessibleName(new RegExp(`^${name}`));
  for (const width of [320, PHONE.width]) {
    await page.setViewportSize({ ...PHONE, width });
    const row = await items.evaluateAll((all) =>
      all.map((item) => {
        const box = item.getBoundingClientRect();
        return {
          top: Math.round(box.top),
          width: box.width,
          height: box.height,
          label: getComputedStyle(item.querySelector('.shell-label')!).clipPath,
        };
      }),
    );
    for (const item of row) {
      expect(item.top).toBe(row[0].top);
      expect(item.width).toBeGreaterThanOrEqual(44);
      expect(item.height).toBeGreaterThanOrEqual(44);
      expect(item.label, 'icons alone').not.toBe('none');
    }
  }
  expect((await barLook(page)).position).toBe('fixed');

  // Home, Settings and Help share the top row. The row scrolls with the
  // page, and a skipped tutorial may still be scrolling it, so every box is
  // read in the same frame.
  await expect(
    header(page).getByRole('link', { name: 'Home', exact: true }),
  ).toBeVisible();
  const { top, title } = await page.evaluate(() => {
    const box = (el: Element | null) => {
      const r = el!.getBoundingClientRect();
      return { y: r.top, width: r.width, height: r.height };
    };
    const side = document.querySelector('header.table-header')!;
    return {
      top: [
        side.querySelector('a.table-home'),
        side.querySelector('button.table-settings'),
        side.querySelector('button.help-button'),
      ].map(box),
      title: box(document.querySelector('main h1')),
    };
  });
  for (const box of top) {
    expect(box.y).toBe(top[0].y);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height).toBeLessThanOrEqual(title.y);
  }
  await expect(header(page)).not.toContainText('Live updates');

  // More lists the other three tabs, top to bottom.
  const list = page.getByRole('menu', { name: 'More sections' });
  await expect(list).toHaveCount(0);
  await more(page).click();
  await expect(list.getByRole('menuitemradio')).toHaveText([
    'Controls',
    'Recap',
    'Rules',
  ]);
  const drawn = [
    ...(await icons(items)),
    ...(await icons(list.getByRole('menuitemradio'))),
  ];
  expect(new Set(drawn).size, drawn.join(' ')).toBe(7);
  expect(drawn).not.toContain('lucide-settings');
  const tops = await list
    .getByRole('menuitemradio')
    .evaluateAll((all) => all.map((item) => item.getBoundingClientRect().top));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  // The keyboard follows the list, and Escape closes it.
  await expect(list.getByRole('menuitemradio').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    list.getByRole('menuitemradio', { name: 'Recap' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  // A tap outside closes it too.
  await more(page).click();
  await expect(list).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(list).toHaveCount(0);

  // A tab chosen from More opens, and More is marked as current.
  await openTab(page, 'Controls');
  await expect(page.getByRole('tabpanel', { name: 'Controls' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Decision history', exact: true }),
  ).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect(more(page)).toHaveAttribute('data-current', 'true');
  await openTab(page, 'Session Recap');
  await expect(
    page.getByRole('tabpanel', { name: 'Session Recap' }),
  ).toBeVisible();
  await openTab(page, 'Game');
  await expect(more(page)).not.toHaveAttribute('data-current', 'true');
});

test('Players have all their tabs in the sidebar on a PC, and three and More on a phone', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFixture(page, 'discussion');
  await viewAs(page, 'Player 1');
  await expect(tabs(page)).toHaveCount(6);
  expect(await labels(page)).toEqual([
    'Game',
    'Notes',
    'Messages',
    'Cosmetic',
    'Session Recap',
    'Rules',
  ]);
  const drawn = await icons(tabs(page));
  expect(new Set(drawn).size, drawn.join(' ')).toBe(6);
  expect(drawn).not.toContain('lucide-settings');

  // On a PC the tabs are in the sidebar: nothing floats over the page.
  for (const size of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const bar = await barLook(page);
    expect(bar.position, `${size.width}: not floating`).not.toBe('fixed');
    expect(bar.left + bar.width).toBeLessThanOrEqual(240);
    await expectNoScrollbar(page, `player at ${size.width}×${size.height}`);
  }

  // On a phone the first three are the bar; More lists the rest.
  await page.setViewportSize(PHONE);
  await expect(tabs(page)).toHaveCount(3);
  expect((await barLook(page)).position).toBe('fixed');
  await more(page).click();
  await expect(
    page
      .getByRole('menu', { name: 'More sections' })
      .getByRole('menuitemradio'),
  ).toHaveText(['Cosmetic', 'Recap', 'Rules']);
  await page.keyboard.press('Escape');
  const tops = await tabs(page).evaluateAll((all) =>
    all.map((tab) => Math.round(tab.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);

  // A player's lobby tabs.
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFixture(page, 'lobby');
  await viewAs(page, 'Player 1');
  await expect(tabs(page)).toHaveCount(4);
  expect(await labels(page)).toEqual([
    'Lobby',
    'Cosmetic',
    'Session Recap',
    'Rules',
  ]);
  expect(new Set(await icons(tabs(page))).size).toBe(4);
  const brand = header(page).getByRole('link', {
    name: 'Fearville',
    exact: true,
  });
  await expect(brand.locator('span')).toBeVisible();
  for (const width of [375, PHONE.width]) {
    await page.setViewportSize({ ...PHONE, width });
    await expect(brand.locator('img')).toBeVisible();
    await expect(brand.locator('span')).toBeHidden();
  }
});

test('The table’s sidebar and bar look like the hub’s', async ({ page }) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  for (const size of [PHONE, WIDE]) {
    await page.setViewportSize(size);
    await page.goto('/');
    const hubNav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(hubNav).toBeVisible();
    const hub = {
      bar: await barLook(page),
      current: await look(hubNav.locator('[aria-current="page"]')),
      other: await look(hubNav.getByRole('link', { name: 'Rules' })),
    };
    await openFixture(page, 'discussion');
    await expect(tabs(page).first()).toBeVisible();
    const table = {
      bar: await barLook(page),
      current: await look(page.getByRole('tab', { selected: true })),
      other: await look(page.getByRole('tab', { name: 'Seats' })),
    };
    const where = `at ${size.width}`;
    expect(table.current, `current item ${where}`).toEqual(hub.current);
    expect(table.other, `other item ${where}`).toEqual(hub.other);
    // The phone's bar is the same box in both. The sidebar's list starts
    // lower at the table (the seat's lines sit above it) and is as tall as
    // its items, so there only its side, width and drawing are compared.
    const same = (bar: typeof table.bar) =>
      size === PHONE ? bar : { ...bar, height: 0, fromBottom: 0 };
    expect(same(table.bar), `navigation ${where}`).toEqual(same(hub.bar));
  }
});

test('A line says Reconnecting only while the table cannot be reached', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await controlTime(page);
  // Without its live socket the table polls every 30 seconds instead.
  await page.routeWebSocket(/\/api\/table\/socket/, (socket) => socket.close());
  await openFixture(page, 'discussion');
  await expect(tabs(page).first()).toBeVisible();
  await expect(header(page)).not.toContainText('Reconnecting');
  await page.route('**/api/game*', (route) => route.abort());
  await passTime(page, FALLBACK_POLL_MS);
  await expect(header(page).getByRole('status')).toHaveText('Reconnecting…');
  await expect(header(page)).not.toContainText('Live updates');
  await expect(page.locator('.loading-view')).toHaveCount(0);
  await page.unroute('**/api/game*');
  await passTime(page, FALLBACK_POLL_MS);
  await expect(header(page).getByRole('status')).toHaveCount(0);
});

async function delayedTable(page: Page, open: () => Promise<unknown>) {
  await skipTutorials(page);
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route('**/api/game*', async (route) => {
    await promise;
    await route.continue();
  });
  const outline = page.locator('.loading-table');
  let markup: string;
  try {
    await open();
    await expect(outline.locator('output')).toHaveText('Loading');
    await expect(outline).toHaveText('Loading');
    await expectNoSidewaysScroll(page);
    markup = await outline.innerHTML();
  } finally {
    resolve();
  }
  await expect(tabs(page).first()).toBeVisible();
  await expect(outline).toHaveCount(0);
  await page.unroute('**/api/game*');
  return markup;
}
test('a slow table gives the same outline to the Storyteller, a player joining by link and a returning player', async ({
  page,
  browser,
}) => {
  await page.setViewportSize(WIDE);
  const code = await createLobby(page, 'Storyteller');
  const host = await delayedTable(page, () => page.goto('/table'));
  const guest = await browser.newPage({ viewport: PHONE });
  try {
    expect(
      await delayedTable(guest, () => joinAsGuest(guest, code, 'Guest')),
    ).toEqual(host);
    expect(await delayedTable(guest, () => guest.reload())).toEqual(host);
  } finally {
    await guest.close();
  }
});
