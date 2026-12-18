// Signed-in players open the Puzzle Room from Puzzles in the navigation; the
// Play page has no Puzzle Room link of its own. Guests have a Puzzle Room row
// on their home.
import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, PHONE } from './puzzles';
import { skipTutorials } from './support';

async function signIn(page: Page) {
  await skipTutorials(page);
  // The synthetic staging demo account signs in without a provider.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Play' }),
  ).toBeVisible();
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport });

    test('Puzzles in the navigation opens /puzzles', async ({ page }) => {
      await signIn(page);
      await expect(
        page.getByRole('main').getByRole('link', { name: /Puzzle Room/ }),
      ).toHaveCount(0);
      const link = page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: 'Puzzles' });
      await expect(link).toHaveAttribute('href', '/puzzles');

      await link.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL('**/puzzles');
      await expect(
        page.getByRole('heading', { name: 'The Puzzle Room' }),
      ).toBeVisible();
    });
  });

test('signed-out visitors open the Puzzle Room from the guest home', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page
      .getByRole('region', { name: 'More ways in' })
      .getByRole('link', { name: /^Puzzle Room/ }),
  ).toHaveAttribute('href', '/puzzles');
});
