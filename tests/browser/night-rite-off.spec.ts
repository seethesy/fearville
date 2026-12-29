// With the Night Rite off a table shows nothing of it: no vigil, board,
// column, Controls row or Ready to start? row for the Storyteller and nothing
// for players. The navigation has a puzzle to play beside the game
// (puzzle-room-entry.spec.ts), which a table with the Night Rite has not. The Night Rite step's switch turns it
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
  /Night Rite|\bvigils?\b|Keep the candles|Escape Fearville|Crack the Case|Ritual of Divination|Alchemist’s Laboratory/i;

/** The table's own content (the tab panels), without the shell. */
const content = (page: Page) => page.locator('main');

const puzzleButton = (page: Page) =>
  page.getByRole('button', { name: 'Puzzle', exact: true });

async function expectNoRite(page: Page) {
  await expect(content(page)).not.toContainText(RITE);
  await expect(page.locator('.night-rite')).toHaveCount(0);
}

for (const { name, viewport } of SIZES)
  test.describe(name, () => {
    test.use({ viewport });

    test('with the Night Rite off only the puzzle in the navigation shows', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      for (const fixture of ['night-2-no-rite', 'voting-no-rite']) {
        await openFixture(page, fixture);
        await expect(puzzleButton(page)).toBeVisible();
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
      // The puzzle beside the game stands in the navigation, for everyone.
      await openTab(page, 'Game');
      await expect(page.getByRole('link', { name: 'Puzzle Room' })).toHaveCount(
        0,
      );
      await expect(puzzleButton(page)).toBeVisible();
      await expectNoSidewaysScroll(page);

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
      await expect(puzzleButton(page)).toHaveCount(0);
      // Each vigil goes by its puzzle's name.
      const vigils = rite.locator('.rite-vigil h3');
      await expect(vigils).toHaveCount(4);
      for (const name of [
        'Escape Fearville',
        'Crack the Case',
        'Ritual of Divination',
        'Alchemist’s Laboratory',
      ])
        await expect(vigils.filter({ hasText: name })).not.toHaveCount(0);

      // Off: the settings and the vigils go, the step's lantern burns, and
      // the Lobby and Controls name no Night Rite.
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await expect(
        rite.getByRole('button', { name: /^Night Rite settings/ }),
      ).toHaveCount(0);
      await expect(
        rite.getByRole('button', { name: 'Shuffle vigils' }),
      ).toHaveCount(0);
      await expect(vigils).toHaveCount(0);
      await expect(puzzleButton(page)).toBeVisible();
      await expect(
        page
          .getByRole('navigation', { name: 'Setup steps' })
          .getByRole('button', { name: /^Night Rite, done/ }),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
      await openTab(page, 'Lobby');
      const path = page.getByRole('region', { name: 'Before the first night' });
      await expect(
        path.getByRole('list', { name: 'Left to do' }),
      ).toBeVisible();
      await expect(
        path.getByRole('list', { name: 'Left to do' }),
      ).not.toContainText(/Night Rite|vigil/i);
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
      await expect(vigils).toHaveCount(4);
      await expect(puzzleButton(page)).toHaveCount(0);
      await openTab(page, 'Controls');
      await expect(
        page.getByRole('button', { name: 'Night Rite', exact: true }),
      ).toContainText('On');
    });
  });
