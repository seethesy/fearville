import { test, expect } from '@playwright/test';
import { openPuzzle, solvePuzzle } from './puzzles';
import { skipTutorials } from './support';

test('challenge selection is announced and the inbox offers play', async ({
  page,
}) => {
  await skipTutorials(page);
  expect(
    (
      await page.request.post('/api/staging', { data: { action: 'demo' } })
    ).ok(),
  ).toBe(true);
  await page.route('**/api/social', (route) =>
    route.fulfill({ json: { friends: [{ id: 'friend', name: 'Raven' }] } }),
  );
  await openPuzzle(page, 'board');
  await solvePuzzle(page, 'board');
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
