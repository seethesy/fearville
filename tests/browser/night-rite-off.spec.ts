// With the Night Rite off a table shows nothing of it: no vigil, board,
// column, Controls row or Ready to start? row for the Storyteller and nothing
// for players. The Storyteller's Game tab keeps one Puzzle Room row, and the
// Puzzle Room leads back to the table. The Night Rite step's switch turns it
// on again without a reload, and each vigil is named after its puzzle.
import { expect, test, type Page } from '@playwright/test';
import {
  closeNightPopups,
  expectNoSidewaysScroll,
  openFixture,
  openSetupStep,
  openTab,
  skipTutorials,
  viewAs,
  withSwitches,
} from './support';

withSwitches({ 'rite.ritual': 'on' });

const SIZES = [
  { name: 'phone', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
];
// Night Rite text, a vigil or a puzzle board; never the Vigilante's name.
const RITE =
  /Night Rite|\bvigils?\b|Keep the candles|Night vigil setup|Escape Fearville|Sphinx’s Riddles|Ritual of Divination|Alchemist’s Laboratory/i;

/** The table's own content (the tab panels), without the shell. */
const content = (page: Page) => page.locator('main');

async function expectNoRite(page: Page) {
  await expect(content(page)).not.toContainText(RITE);
  await expect(page.locator('.night-rite')).toHaveCount(0);
}

for (const { name, viewport } of SIZES)
  test.describe(name, () => {
    test.use({ viewport });

    test('with the Night Rite off only the Puzzle Room row shows, and it leads back', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      for (const fixture of ['night-2-no-rite', 'voting-no-rite']) {
        await openFixture(page, fixture);
        await expect(
          page.getByRole('link', { name: 'Puzzle Room' }),
        ).toBeVisible();
        await expectNoRite(page);
      }
      // A player's screens show nothing of it either.
      await viewAs(page, 'Player 2');
      await expectNoRite(page);
      await expect(page.getByRole('link', { name: 'Puzzle Room' })).toHaveCount(
        0,
      );
      await viewAs(page, 'Storyteller');

      // Seats: no Vigil column or vigil; Controls: no Night Rite row.
      await openTab(page, 'Seats');
      await expect(
        page.getByRole('columnheader', { name: 'Vigil' }),
      ).toHaveCount(0);
      await expectNoRite(page);
      await openTab(page, 'Controls');
      await expect(
        page.getByRole('button', { name: 'Script setup', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Night Rite', exact: true }),
      ).toHaveCount(0);
      // The Puzzle Room row opens the Puzzle Room; Back to the table returns.
      await openTab(page, 'Game');
      const row = page.getByRole('link', { name: 'Puzzle Room' });
      await expect(row).toHaveAttribute('href', '/puzzles?from=table');
      await expectNoSidewaysScroll(page);
      await row.click();
      await expect(page).toHaveURL(/\/puzzles\?from=table$/);
      const back = page.getByRole('link', { name: 'Back to the table' });
      await expect(back).toBeVisible();
      await back.click();
      await expect(page).toHaveURL(/\/table$/);
      await expect(
        page.getByRole('link', { name: 'Puzzle Room' }),
      ).toBeVisible();

      // The game's end shows no Night Rite either.
      await openFixture(page, 'ended-no-rite');
      await expect(content(page)).toContainText(/win/i);
      await expectNoRite(page);
    });

    test('the Night Rite step switches it off and on without a reload; vigils take their puzzle’s names', async ({
      page,
    }) => {
      await skipTutorials(page);
      // Twelve seats, the Night Rite on with all four puzzles.
      await openFixture(page, 'lobby');
      await openSetupStep(page, 'Night Rite');
      const rite = page.getByRole('region', {
        name: 'Night Rite',
        exact: true,
      });
      const toggle = rite.getByRole('switch', { name: /Night Rite/ });
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      // Each seat's vigil options are the puzzles' short names.
      const seat = rite.getByRole('radiogroup', {
        name: 'Player 1’s vigil',
        exact: true,
      });
      for (const short of ['Escape', 'Riddles', 'Ritual', 'Alchemy'])
        await expect(seat.getByRole('radio', { name: short })).not.toHaveCount(
          0,
        );
      await expect(
        rite.getByRole('radiogroup', { name: /vigil’s puzzle$/ }).first(),
      ).toBeVisible();

      // Off: the settings go, the step is not marked, and the Lobby's
      // Ready to start? and Controls lose their Night Rite rows.
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await expect(
        rite.getByRole('button', { name: 'Save Rite setup' }),
      ).toHaveCount(0);
      await expect(
        rite.getByRole('button', { name: 'Shuffle vigils' }),
      ).toHaveCount(0);
      await expect(
        page
          .getByRole('navigation', { name: 'Setup steps' })
          .getByRole('button', { name: /^Night Rite, done/ }),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
      await openTab(page, 'Lobby');
      const ready = page.locator('.lobby-ready');
      await expect(ready).toBeVisible();
      await expect(ready).not.toContainText(/Night Rite|vigil/i);
      await openTab(page, 'Controls');
      await expect(
        page.getByRole('button', { name: 'Night Rite', exact: true }),
      ).toHaveCount(0);

      // On again: everything comes back without a reload.
      await openSetupStep(page, 'Night Rite');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      await expect(
        rite.getByRole('button', { name: 'Shuffle vigils' }),
      ).toBeVisible();
      await openTab(page, 'Lobby');
      await expect(ready).toContainText('Everyone in a vigil');
      await expect(ready).toContainText(/Night Rite\s*On · /);
      for (const short of ['Escape', 'Riddles', 'Ritual', 'Alchemy'])
        await expect(ready).toContainText(short);
      await openTab(page, 'Controls');
      await expect(
        page.getByRole('button', { name: 'Night Rite', exact: true }),
      ).toContainText('On');
    });
  });
