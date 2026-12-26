// The History page of the account: finished games and what one opens, the
// ratings still waiting, and the saved lobbies. It reads the staging demo
// account's own games: three played, two of them still to rate, and one run.
import { expect, test, type Page } from '@playwright/test';
import { ownRateLimit } from './puzzles';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  createLobby,
  expectAccessible,
  expectNoSidewaysScroll,
  expectTapHeight,
  skipTutorials,
} from './support';

const rows = (page: Page) => page.locator('.game-row');
const openHistory = async (page: Page) => {
  await page.goto('/account?tab=history');
  await expect(rows(page).first()).toBeVisible();
};
/** The same games again and again, enough for more than one page. */
const many = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `game-${from + i}`,
    code: '482913',
    hostName: 'Hollow Host',
    ended: 1_800_000_000_000 - (from + i) * 86_400_000,
    started: 1_800_000_000_000 - (from + i) * 86_400_000 - 3_000_000,
    players: 9,
    winner: 'evil',
    reason: 'Reason',
    script: 'horrors',
    ranked: 1,
    role: 'judge',
    roleName: `Judge ${from + i}`,
    team: 'good',
    won: 0,
    storyteller: false,
    xp: 100,
    mvpVotes: 0,
    eloDelta: -9,
    ratingBefore: 1000,
    averageOpponentElo: 1000,
    averageTeamElo: 1000,
  }));

test.beforeEach(async ({ page }) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
});

test('each game says how it ended in a word, and the stars go once it is rated', async ({
  page,
}) => {
  await openHistory(page);
  for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    const row = (role: string) =>
      rows(page).filter({
        has: page.locator('strong').getByText(role, { exact: true }),
      });
    await expect(row('Watchman')).toContainText('Won');
    await expect(row('Basilisk')).toContainText('Lost');
    await expect(row('Storyteller')).toContainText('Ran');
    await expect(row('Watchman')).toContainText('Horrors of Fearville');
    await expectTapHeight(row('Watchman').getByRole('button').first());
    await expectNoSidewaysScroll(page);
  }
  await expectAccessible(page, 'history');

  // The rated game and the one this player ran do not ask. The answer is kept here, so
  // the shared demo account keeps its games to rate.
  const rated: unknown[] = [];
  await page.route('**/api/social', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    rated.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  const asking = page.getByRole('group', { name: 'Storyteller rating' });
  await expect(asking).toHaveCount(2);
  await asking.first().locator('label').first().click();
  await page.getByRole('button', { name: 'Submit rating' }).click();
  await expect(asking).toHaveCount(1);
  await expect(page.getByText('Rating saved.')).toBeVisible();
  expect(rated).toMatchObject([{ action: 'rate', stars: 5 }]);
});

test('the whole history loads, and a recap gives back the place in it', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.route('**/api/social', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as object;
    await route.fulfill({ response, json: { ...body, recent: many(0, 20) } });
  });
  await page.route('**/api/social/history?*', (route) => {
    const offset = Number(
      new URL(route.request().url()).searchParams.get('offset'),
    );
    return route.fulfill({
      json: {
        games: many(offset, offset === 20 ? 20 : 3),
        nextOffset: offset === 20 ? 40 : null,
      },
    });
  });
  await page.route('**/api/social/recap?*', (route) =>
    route.fulfill({
      json: { me: 'p1', host: false, recaps: [] },
    }),
  );
  await openHistory(page);
  const older = page.getByRole('button', { name: 'Load older games' });
  await older.click();
  await expect(rows(page)).toHaveCount(40);
  await older.click();
  await expect(rows(page)).toHaveCount(43);
  await expect(older).toHaveCount(0);

  const row = rows(page).filter({ hasText: 'Judge 31' }).getByRole('button');
  await row.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  await row.click();
  const sheet = page.getByRole('dialog', { name: 'Judge 31' });
  await expect(sheet).toContainText('Evil won · Reason');
  await expect(sheet).toContainText('Hollow Host’s table · 482913 · 50 min');
  await expect(sheet).toContainText('−9 Elo (started at 1000)');
  await expect(sheet.getByText('Session Recap')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await expect(rows(page)).toHaveCount(43);
});

test('a saved lobby says whose it is and opens it', async ({ page }) => {
  const code = await createLobby(page, 'Hollow Host');
  await page.setViewportSize(SMALL_PHONE);
  await openHistory(page);
  const saved = page.getByRole('region', { name: 'Saved lobbies' });
  const lobby = saved.locator('.other-table').filter({ hasText: code });
  await expect(lobby).toContainText('Your table');
  await expect(lobby).toContainText('Lobby · 0 players · Horrors of Fearville');
  await expectNoSidewaysScroll(page);
  await lobby.getByRole('button', { name: `Rejoin ${code}` }).click();
  await page.waitForURL(/\/table$/);
});

test('a saved lobby of another Storyteller shows the code alone', async ({
  page,
}) => {
  await page.route('**/api/accounts', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const seat = {
      id: 'seat-1',
      code: '482913',
      player: 'p1',
      host: 0,
      phase: 'night',
      hostName: 'Hollow Host',
      script: 'horrors',
      players: 9,
    };
    await route.fulfill({
      response,
      json: { ...(await response.json()), seats: [seat] },
    });
  });
  await openHistory(page);
  const lobby = page
    .getByRole('region', { name: 'Saved lobbies' })
    .locator('.other-table');
  await expect(lobby).toContainText('Hollow Host’s table');
  await expect(lobby.getByText('482913', { exact: true })).toBeVisible();
});
