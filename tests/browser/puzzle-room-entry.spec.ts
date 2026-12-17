// Signed-in players open the Puzzle Room from a mode button in the
// Play Fearville card; there is no side-column link.
import { expect, test, type Page } from '@playwright/test';
import { box, DESKTOP, PHONE } from './puzzles';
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
    page.getByRole('heading', { name: 'Choose your game.' }),
  ).toBeVisible();
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport });

    test('the Puzzle Room button sits in the mode stack and opens /puzzles', async ({
      page,
    }) => {
      await signIn(page);
      const stack = page.locator('.mode-stack');
      const link = stack.getByRole('link', { name: /Puzzle Room/ });
      await expect(link).toHaveAttribute('href', '/puzzles');
      await expect(link).toContainText('Solo puzzles, any time');
      await expect(
        page.getByRole('link', { name: /Play the puzzle room/ }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('link', { name: /Brush up on the rules/ }),
      ).toBeVisible();

      // Aligned with the other mode buttons: same left edge and width.
      const custom = await box(stack.getByRole('button', { name: /Custom/ }));
      const puzzle = await box(link);
      expect(Math.abs(puzzle.left - custom.left)).toBeLessThan(1);
      expect(Math.abs(puzzle.width - custom.width)).toBeLessThan(1);
      expect(puzzle.height).toBeLessThan(custom.height + 24);

      await link.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL('**/puzzles');
      await expect(
        page.getByRole('heading', { name: 'The Puzzle Room' }),
      ).toBeVisible();
    });
  });

test('signed-out visitors keep the Puzzle room link on the public home page', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page
      .getByRole('navigation', { name: 'Explore Fearville' })
      .getByRole('link', { name: 'Puzzle room' }),
  ).toHaveAttribute('href', '/puzzles');
});
