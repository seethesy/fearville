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

for (const width of [320, 390, 1280])
  test('ranks keyboard filters at ' + width, async ({ page }) => {
    await skipTutorials(page);
    await page.setViewportSize({ width, height: 820 });
    await page.route('**/api/puzzles/attempts?ranks*', (route) =>
      route.fulfill({
        json: {
          rows: ['Raven', 'Owl', 'Crow', 'Wren'].map((name, i) => ({
            name,
            place: i + 1,
            value: 123456 - i,
            mine: i === 1,
          })),
          more: false,
        },
      }),
    );
    await page.goto('/puzzles');
    await page.getByRole('button', { name: 'Ranks', exact: true }).click();
    await expect(page.locator('.rank-podium .rank-player')).toHaveCount(3);
    await expect(page.locator('.rank-list')).toContainText('Wren');
    await expect(page.getByText('Owl (you)')).toHaveCount(1);
    for (const name of ['Rank by', 'Level', 'Players']) {
      const button = page.getByRole('button', {
        name: new RegExp('^' + name + ':'),
      });
      await button.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'false');
    }
    await page.getByRole('button', { name: 'Next game' }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
