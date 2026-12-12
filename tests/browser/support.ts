// Shared steps for the browser smoke suite (FEAR-7).
import { expect, test, type Locator, type Page } from '@playwright/test';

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

/** FEAR-77: phone and desktop sizes for the hub and Puzzle Room checks. */
export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 800 };

/** The page itself never scrolls sideways at the current width. */
export async function expectNoSidewaysScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.scrollingElement!;
        return root.scrollWidth - root.clientWidth;
      }),
    )
    .toBeLessThanOrEqual(0);
}

/** The element's box lies inside the viewport's width. */
export async function expectWithinWidth(locator: Locator) {
  const width = locator.page().viewportSize()!.width;
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  expect(box.x, 'starts left of the screen').toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, 'ends right of the screen').toBeLessThanOrEqual(
    width + 1,
  );
}

/**
 * FEAR-74: sign this browser in as the staging demo account and create an
 * ordinary lobby, which live players can join (fixture tables are Sandbox
 * tables and refuse them). Lobby creation is limited to 5 a minute per
 * client; if a test earlier in the shard used them up, wait for the next
 * minute once. Returns the lobby code.
 */
export async function createLobby(page: Page, name: string) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  for (let attempt = 0; ; attempt++) {
    const created = await page.request.post('/api/session', {
      data: { action: 'create', name },
    });
    if (created.status() === 429 && attempt === 0) {
      const wait = 61_000 - (Date.now() % 60_000);
      test.info().setTimeout(test.info().timeout + wait);
      await page.waitForTimeout(wait);
      continue;
    }
    expect(created.ok(), await created.text()).toBe(true);
    return ((await created.json()) as { code: string }).code;
  }
}

/**
 * FEAR-74: join a lobby as a guest (no account) with its code and a name.
 * On a phone the join form shows once "Continue as guest" is chosen.
 */
export async function joinAsGuest(page: Page, code: string, name: string) {
  await page.goto('/?join=' + code);
  const nameBox = page.getByRole('textbox', { name: 'Lobby name' });
  const guest = page.getByRole('button', { name: 'Continue as guest' });
  await expect(nameBox.or(guest).first()).toBeVisible();
  if (!(await nameBox.isVisible())) await guest.click();
  await nameBox.fill(name);
  await expect(page.getByRole('textbox', { name: 'Session code' })).toHaveValue(
    code,
  );
  await page.getByRole('button', { name: 'Join game' }).click();
  await page.waitForURL('**/table');
}

/**
 * FEAR-74: like {@link openFixture}, with the table's seat count and script
 * (docs/staging.md), for example a 9-seat Standard lobby.
 */
export async function openSizedFixture(
  page: Page,
  fixture: string,
  options: {
    seats?: number;
    script?: 'horrors' | 'horrorsPlus' | 'holyMoonStars';
  },
) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture, ...options },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
}

/**
 * FEAR-74: the element takes taps over at least 44 px of height, a
 * comfortable target. Taps are hit-tested 22 px above and below its centre,
 * so a target enlarged by a pseudo-element (the seat chart's Claim buttons,
 * FEAR-26) counts as well as the element's own box.
 */
export async function expectTapHeight(locator: Locator) {
  await expect(locator).toBeVisible();
  const hits = await locator.evaluate((el) => {
    // Centred, so a fixed header or tab bar never covers it.
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return [-21.5, 0, 21.5].map((dy) => {
      const hit = document.elementFromPoint(x, y + dy);
      return !!hit && (hit === el || el.contains(hit));
    });
  });
  expect(hits, 'taps 22 px above, at and below the centre').toEqual([
    true,
    true,
    true,
  ]);
}
