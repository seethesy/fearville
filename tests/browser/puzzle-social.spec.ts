import { test, expect } from '@playwright/test';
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
