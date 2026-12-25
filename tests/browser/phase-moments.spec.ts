// Nightfall and dawn title cards: when the table enters night or dawn is
// announced, every device shows a card naming the moment for about 2.5 s,
// then the phase's screen. A tap skips it on that device only. Nothing a
// player must act on is lost under it. It plays once per change per
// device: never after a reload, and never under Reduce motion. Other phase
// changes show no card.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  motionOn,
  nightTaskPlayer,
  openFixture,
  passTime,
  skipTutorials,
  viewAs,
} from './support';

// This spec checks the animations, so it starts with them switched on.
test.beforeEach(async ({ page, context }) => {
  await motionOn(context);
  await controlTime(page);
});

const card = (page: Page) => page.getByTestId('title-card');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const step = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** The day card's step forward, pressed once its card is past. */
async function press(page: Page, name: string) {
  await step(page, name).click();
}

/** A second device at the same Sandbox table, seeing it as `seat`. */
async function playerDevice(owner: Page, seat: string) {
  // A new tab of the same browser: its own sessionStorage, so its own
  // record of the moments it has played.
  const page = await owner.context().newPage();
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.goto('/table');
  await viewAs(page, seat);
  return page;
}

/** The day ends with no nomination: Nominations, then the night. */
async function startNight(page: Page) {
  await press(page, 'Close nominations');
  await expect(heading(page)).toHaveText('Execution review');
  await press(page, 'Start the night');
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('starting a night shows the nightfall card on the Storyteller’s and a player’s device, a tap skips it on one device only, and a reload does not replay it', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      await expect(heading(page)).toHaveText('Nominations');
      const player = await playerDevice(page, 'Player 3');

      await startNight(page);
      for (const device of [page, player]) {
        await expect(card(device)).toBeVisible();
        await expect(card(device)).toHaveText(/Night falls\s*Night 2/);
      }
      // A tap removes it at once on that device; the other keeps playing.
      await card(page).click();
      await expect(card(page)).toHaveCount(0);
      await expect(card(player)).toBeVisible();
      await expect(heading(page)).toHaveText('Night 2');
      // About 2.5 s, then the night's screen.
      await passTime(player, 2_500);
      await expect(card(player)).toHaveCount(0);
      await expect(heading(player)).toHaveText('Night 2');

      // Reloading during the night shows the night without the card.
      await player.reload();
      await expect(heading(player)).toHaveText('Night 2');
      await passTime(player, 3_000);
      await expect(card(player)).toHaveCount(0);
      await player.close();
    });

    test('a night choice requested under the card is on screen and usable when it ends', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Learn which seat the Judge holds in this deal, then deal it again.
      await openFixture(page, 'nomination');
      await startNight(page);
      await card(page).click();
      const judge = await nightTaskPlayer(page, 'Judge');

      await openFixture(page, 'nomination');
      await expect(heading(page)).toHaveText('Nominations');
      const player = await playerDevice(page, judge);
      await startNight(page);
      await expect(card(player)).toBeVisible();
      await passTime(player, 2_500);
      await expect(card(player)).toHaveCount(0);
      const tonight = player.getByRole('region', { name: 'Tonight' });
      // The Judge compares two players.
      const choose = tonight.getByRole('group', { name: 'Choose 2 players' });
      await expect(choose).toBeVisible();
      const option = choose
        .locator('[role="checkbox"]:not([aria-disabled="true"])')
        .first();
      await option.click();
      await expect(option).toHaveAttribute('aria-checked', 'true');
      await player.close();
    });

    test('Discussion to Nominations shows no title card', async ({ page }) => {
      await skipTutorials(page);
      await openFixture(page, 'discussion');
      await expect(heading(page)).toHaveText('Discussion');
      await press(page, 'Open nominations');
      await expect(heading(page)).toHaveText('Nominations');
      await passTime(page, 3_000);
      await expect(card(page)).toHaveCount(0);
    });

    test('under Reduce motion a night starts with no card', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      await expect(heading(page)).toHaveText('Nominations');
      await startNight(page);
      await expect(heading(page)).toHaveText('Night 2');
      await passTime(page, 3_000);
      await expect(card(page)).toHaveCount(0);
    });
  });
