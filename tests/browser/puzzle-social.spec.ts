import { test, expect, type Page } from '@playwright/test';
import { openPuzzle, solvePuzzle, ownRateLimit } from './puzzles';
import { skipTutorials } from './support';

test('challenge selection is announced and the inbox offers play', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  expect(
    (
      await page.request.post('/api/staging', { data: { action: 'demo' } })
    ).ok(),
  ).toBe(true);
  await page.route('**/api/social', (route) =>
    route.fulfill({ json: { friends: [{ id: 'friend', name: 'Raven' }] } }),
  );
  // The demo account may already have a paused attempt from another spec.
  const seed = crypto.randomUUID();
  await openPuzzle(page, 'board', seed);
  await solvePuzzle(page, 'board', seed);
  await page.getByRole('button', { name: 'Challenge', exact: true }).click();
  const friend = page.getByRole('button', { name: 'Raven' });
  await friend.click();
  await expect(friend).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Send', exact: true }),
  ).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.route('**/api/puzzles/attempts', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        challenges: [
          {
            id: 'challenge',
            incoming: true,
            name: 'Raven',
            level: 2,
            pattern: 'board',
            target: 12345,
            result: null,
            available: true,
          },
        ],
      },
    });
  });
  await page.goto('/puzzles');
  await expect(
    page.getByRole('button', { name: 'Open challenge' }),
  ).toBeVisible();
  await expect(page.getByText('Raven · Beat 12,345')).toBeVisible();
});

const LONG = 'Bartholomew Featherstonehaugh-Wolverhampton';
/** What the server answers for this many players, the viewer at one place. */
const standings = (count: number, mine?: number) => {
  const rows = Array.from({ length: count }, (_, i) => ({
    name: ['Raven', LONG, 'Crow'][i] ?? 'Player ' + (i + 1),
    avatar: null,
    place: i + 1,
    value: 1234567 - i * 1000,
    mine: Number(i + 1 === mine),
  }));
  return { rows, own: rows.find((row) => row.mine), more: false };
};
const pressed = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true, pressed: true });
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [320, 390, 1280])
  test(
    'the Leaderboard shows any number of players at ' + width,
    async ({ page }) => {
      await skipTutorials(page);
      await page.setViewportSize({ width, height: 844 });
      let answer: object = standings(30, 25);
      await page.route('**/api/puzzles/attempts?ranks*', (route) =>
        route.fulfill({ json: answer }),
      );
      // The name this tab had before still opens it.
      await page.goto('/puzzles?tab=ranks');
      await expect(pressed(page, 'Leaderboard')).toBeVisible();
      await expect(page.getByRole('combobox')).toHaveCount(0);

      const steps = page.locator('.board-podium li');
      // Heard as first, second, third; seen as second, first, third.
      await expect(steps).toContainText(['Raven', LONG, 'Crow']);
      const [first, second, third] = await Promise.all(
        [0, 1, 2].map((n) => steps.nth(n).locator('.board-step').boundingBox()),
      );
      expect(second!.x).toBeLessThan(first!.x);
      expect(first!.x).toBeLessThan(third!.x);
      expect(first!.y).toBeLessThan(second!.y);
      expect(second!.y).toBeLessThan(third!.y);
      await expect(page.locator('.board-list li')).toHaveCount(27);

      // The viewer's row stays above the bottom bar until the list reaches it.
      const own = page.locator('.board-own');
      await expect(own).toBeInViewport({ ratio: 1 });
      await expect(own).toContainText('25');
      await expect(own).toContainText('You');
      if (width < 800) {
        const [row, bar] = await Promise.all([
          own.boundingBox(),
          page.locator('.shell-nav').boundingBox(),
        ]);
        expect(Math.round(row!.y + row!.height)).toBeLessThanOrEqual(
          Math.round(bar!.y),
        );
      }
      expect(await fits(page)).toBe(true);
      await page.locator('.board-list li[data-mine]').evaluate((row) => {
        row.scrollIntoView({ block: 'center' });
      });
      await expect(own).toBeHidden();

      for (const count of [2, 1, 0]) {
        answer = standings(count, count);
        await page.reload();
        await page.getByRole('button', { name: 'Leaderboard' }).click();
        await expect(page.locator('.board-podium li[data-empty]')).toHaveCount(
          3 - count,
        );
        await expect(page.locator('.board-list')).toHaveCount(0);
        expect(await fits(page)).toBe(true);
      }
      await expect(page.locator('.board-note')).toBeVisible();
    },
  );

test('the Leaderboard is chosen by keyboard and remembered', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const asked: URLSearchParams[] = [];
  await page.route('**/api/puzzles/attempts?ranks*', (route) => {
    asked.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: standings(4, 2) });
  });
  const last = () => {
    const query = asked.at(-1);
    return ['players', 'pattern', 'metric', 'level'].map((k) => query?.get(k));
  };
  await page.goto('/puzzles?tab=leaderboard');
  await expect(pressed(page, 'Friends')).toBeVisible();
  await expect(pressed(page, 'Highscore')).toBeVisible();
  await expect.poll(last).toEqual(['friends', 'board', 'best', '0']);
  for (const name of ['Global', 'Alchemist’s Laboratory', 'Total']) {
    await page.getByRole('button', { name, exact: true }).press('Enter');
    await expect(pressed(page, name)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Next level' }).press('Enter');
  await expect.poll(last).toEqual(['everyone', 'lab', 'total', '1']);
  await page.getByRole('button', { name: 'Previous level' }).press('Enter');
  await page.getByRole('button', { name: 'Previous level' }).press('Enter');
  await expect.poll(last).toEqual(['everyone', 'lab', 'total', '10']);
  // Any level is two presses away.
  await page
    .getByRole('button', { name: 'Level 10', exact: true })
    .first()
    .press('Enter');
  await page
    .getByRole('button', { name: 'Level 6', exact: true })
    .press('Enter');
  await expect.poll(last).toEqual(['everyone', 'lab', 'total', '6']);

  await page.goto('/rules');
  asked.length = 0;
  await page.goto('/puzzles?tab=leaderboard');
  await expect(pressed(page, 'Global')).toBeVisible();
  await expect(pressed(page, 'Alchemist’s Laboratory')).toBeVisible();
  await expect(pressed(page, 'Total')).toBeVisible();
  await expect.poll(last).toEqual(['everyone', 'lab', 'total', '6']);
});

test('the Leaderboard says when it is offline and when the player is unlisted', async ({
  page,
}) => {
  await skipTutorials(page);
  let offline = true;
  await page.route('**/api/puzzles/attempts?ranks*', (route) =>
    offline
      ? route.abort()
      : route.fulfill({ json: { ...standings(3), hidden: true } }),
  );
  await page.goto('/puzzles?tab=leaderboard');
  const board = page.getByRole('region', { name: 'Leaderboard' });
  await expect(board.getByRole('alert')).toContainText('Check your connection');
  offline = false;
  await board.getByRole('button', { name: 'Try again' }).click();
  await expect(board.locator('.board-podium')).toContainText('Raven');
  await expect(board).toContainText('You are not on this list.');
  await expect(board.locator('.board-own')).toHaveCount(0);
});

test('an account without scored friends reads that none has a score', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.route('**/api/puzzles/attempts*', async (route) => {
    const ranks = route.request().url().includes('?ranks');
    if (ranks) return route.fulfill({ json: standings(0) });
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), signedIn: true },
    });
  });
  await page.goto('/puzzles?tab=leaderboard');
  await expect(page.getByText('No friends have a score yet.')).toBeVisible();
});
