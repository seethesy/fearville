import { test, expect, type Page } from '@playwright/test';
import { box, openPuzzle, ownRateLimit, PHONE, solvePuzzle } from './puzzles';
import { skipTutorials } from './support';

const NAMES = 'Raven Marlowe Wren Silas Odette Barnaby Isolde Juniper'.split(
  ' ',
);
const friendsNamed = (names: string[]) =>
  names.map((name) => ({ id: name.toLowerCase(), name, handle: null }));

/** A signed-in player with a solved Escape board and these friends. */
async function solvedWithFriends(page: Page, names: string[]) {
  await skipTutorials(page);
  await ownRateLimit(page);
  expect(
    (
      await page.request.post('/api/staging', { data: { action: 'demo' } })
    ).ok(),
  ).toBe(true);
  await page.route('**/api/social', (route) =>
    route.fulfill({ json: { friends: friendsNamed(names) } }),
  );
  // The demo account may already have a paused attempt from another spec.
  const seed = crypto.randomUUID();
  await openPuzzle(page, 'board', seed);
  await solvePuzzle(page, 'board', seed);
}
const challengeButton = (page: Page) =>
  page.getByRole('button', { name: 'Challenge', exact: true });
const duel = (page: Page) =>
  page.getByRole('dialog', { name: 'Challenge friends' });

test('a challenge goes out in two taps, once, and says so on the card', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await solvedWithFriends(page, NAMES);
  // Wren was challenged on this board before.
  await page.route('**/api/puzzles/attempts?challenged=*', (route) =>
    route.fulfill({ json: { challenged: ['wren'] } }),
  );
  const sends: string[][] = [];
  let lost = true;
  await page.route('**/api/puzzles/attempts', async (route) => {
    const body = route.request().postDataJSON() as {
      action?: string;
      friends: string[];
    } | null;
    if (body?.action !== 'send') return route.fallback();
    sends.push(body.friends);
    if (lost) return route.abort('connectionfailed');
    return route.fulfill({ json: { ok: true } });
  });

  await challengeButton(page).click();
  const card = duel(page);
  await expect(card.locator('.duel-stake')).toContainText(
    'Escape Fearville · Level 2',
  );
  await expect(card.getByRole('button', { name: /^Wren/ })).toBeDisabled();
  await expect(card.getByRole('button', { name: /^Wren/ })).toContainText(
    'Challenged',
  );
  const send = card.getByRole('button', { name: 'Send challenge' });
  await expect(send).toBeDisabled();
  const juniper = card.getByRole('button', { name: 'Juniper' });
  await juniper.click();
  await expect(juniper).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('.duel-faces')).toContainText('Juniper');
  await expect(card.locator('output')).toHaveText('Juniper chosen');

  // The answer is lost: the card says so and keeps the friend.
  await send.click();
  await expect(card.getByRole('alert')).toContainText('Not sent to Juniper.');
  await expect(send).toBeEnabled();
  lost = false;
  await send.click();
  await expect(card.locator('output')).toHaveText('Challenge sent to Juniper');
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(card.getByRole('button', { name: /^Juniper/ })).toBeDisabled();
  await expect(
    card.getByRole('button', { name: 'Challenge sent' }),
  ).toBeFocused();
  // A second tap sends nothing; the next friend can be picked.
  await page.keyboard.press('Enter');
  await card.getByRole('button', { name: 'Raven' }).click();
  await card.getByRole('button', { name: 'Send challenge' }).click();
  await expect(card.locator('output')).toHaveText('Challenge sent to Raven');
  expect(sends).toEqual([['juniper'], ['juniper'], ['raven']]);

  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(challengeButton(page)).toBeFocused();
});

test('the challenge card works by keyboard and finds one friend among many', async ({
  page,
}) => {
  const many = Array.from({ length: 30 }, (_, i) => `Friend ${i + 1}`);
  await solvedWithFriends(page, [...many, 'Juniper']);
  await challengeButton(page).focus();
  await page.keyboard.press('Enter');
  const card = duel(page);
  const send = card.getByRole('button', { name: 'Send challenge' });
  const find = card.getByRole('searchbox', { name: 'Find a friend by name' });
  await expect(find).toBeVisible();
  for (const [width, height] of [
    [375, 667],
    [320, 568],
    [667, 375],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(send).toBeInViewport({ ratio: 1 });
    // Only the inside scrolls, to the last friend, and nothing goes sideways.
    const last = card.getByRole('button', { name: 'Juniper' });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(send).toBeInViewport({ ratio: 1 });
    const area = await box(card);
    expect(area.top).toBeGreaterThanOrEqual(0);
    expect(area.bottom).toBeLessThanOrEqual(height);
    expect(
      await card
        .locator('.duel-body')
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBe(0);
  }
  await find.focus();
  await page.keyboard.type('juni');
  await expect(card.locator('.duel-friends button')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(card.locator('output')).toHaveText('Juniper chosen');
  await page.keyboard.press('Tab');
  await expect(send).toBeFocused();
  await find.fill('nobody at all');
  await expect(card.locator('.duel-friends')).toContainText(
    'No friend by that name.',
  );
});

test('without friends the challenge card shows where to add one', async ({
  page,
}) => {
  await solvedWithFriends(page, []);
  await challengeButton(page).click();
  await expect(
    duel(page).getByRole('link', { name: 'Add a friend' }),
  ).toHaveAttribute('href', '/friends');
});

test('the inbox offers play', async ({ page }) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  expect(
    (
      await page.request.post('/api/staging', { data: { action: 'demo' } })
    ).ok(),
  ).toBe(true);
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
