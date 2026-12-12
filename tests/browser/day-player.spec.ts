// FEAR-75: a player's day screen on phones and desktop: revealing their
// character, and the table title with no stray "0" beside it (FEAR-55).
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';

for (const [label, viewport] of [
  ['phone', PHONE],
  ['small phone', SMALL_PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('a player reveals and hides their character', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'discovery');
      await viewAs(page, 'Player 3');
      await expect(
        page.getByRole('heading', { name: 'Find a quiet conversation.' }),
      ).toBeVisible();

      // The character stays hidden until the player asks for it.
      const reveal = page.getByRole('button', { name: 'Reveal my character' });
      const team = page.getByText(/^\w+ team$/);
      await expect(reveal).toBeVisible();
      await expect(team).toHaveCount(0);

      await reveal.click();
      const hide = page.getByRole('button', { name: 'Hide character' });
      await expect(hide).toBeVisible();
      await expect(team).toBeVisible();
      await expectWithinWidth(team);
      await expectNoSidewaysScroll(page);

      await hide.click();
      await expect(reveal).toBeVisible();
      await expect(team).toHaveCount(0);
    });
  });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    // FEAR-55: enable when it merges. With no timer running (Sandbox tables
    // have none) the clock box is skipped, but `game.remaining` of 0 renders
    // a bare "0" beside the table title (app/table/page/screen.tsx).
    test.fixme('the day header shows no stray "0"', async ({ page }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveText('Nominations · Day 1');
      // The title row holds the heading and, only while a timer runs, the
      // clock; nothing else.
      const row = page.locator('.table-title');
      await expect(row).toHaveText('Nominations · Day 1');
      await viewAs(page, 'Player 3');
      await expect(row).toHaveText('Nominations · Day 1');
    });
  });
