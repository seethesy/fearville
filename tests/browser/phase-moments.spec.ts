// Nightfall and sunrise: when the table enters night (2.4 s) or dawn is
// announced (3.2 s), the page clears on every device, the scene turns, and
// the night's or the day's name lands and flies to the page's title. A tap
// or a key skips it on that device only. Nothing a player must act on is
// lost under it. It plays once per change per device: never after a reload,
// and never under Reduce motion. Other phase changes put up a sign instead.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  motionOn,
  nightTaskPlayer,
  openFixture,
  openTab,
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
  await press(page, 'End the day');
  await expect(heading(page)).toHaveText('End of the day');
  await press(page, 'No execution');
  await press(page, 'Start night 2');
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('starting a night shows the nightfall on the Storyteller’s and a player’s device, a tap skips it on one device only, and a reload does not replay it', async ({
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
      // After 2.4 s, the night's screen.
      await passTime(player, 2_500);
      await expect(card(player)).toHaveCount(0);
      await expect(heading(player)).toHaveText('Night 2');

      // Reloading during the night shows the night as it stands.
      await player.reload();
      await expect(heading(player)).toHaveText('Night 2');
      await passTime(player, 3_000);
      await expect(card(player)).toHaveCount(0);
      await player.close();
    });

    test('a night choice requested under the nightfall is on screen and usable when it ends', async ({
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

    test('Discussion to Nominations does not turn the sky', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'discussion');
      await expect(heading(page)).toHaveText('Discussion');
      await press(page, 'Open nominations');
      await expect(heading(page)).toHaveText('Nominations');
      await passTime(page, 3_000);
      await expect(card(page)).toHaveCount(0);
    });

    test('under Reduce motion a night starts at once', async ({ page }) => {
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

    test('nightfall clears the page and moves only the scene, and a key leaves the title in its place', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      await startNight(page);
      await expect(card(page)).toBeVisible();
      const shown = (selector: string) =>
        page
          .locator(selector)
          .first()
          .evaluate((el) => Number(getComputedStyle(el).opacity));
      await passTime(page, 1_500);
      expect(await shown('.table-shell > :not(.scene)')).toBe(0);
      await expect(page.locator('.scene')).toHaveAttribute(
        'data-place',
        'night',
      );
      // Tab is no skip: the page is still out of sight.
      await page.keyboard.press('Tab');
      await expect(card(page)).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(card(page)).toHaveCount(0);
      await expect(heading(page)).toHaveText('Night 2');
      expect(await shown('.table-shell > :not(.scene)')).toBe(1);
      expect(await shown('.phase-band h1')).toBe(1);
      expect(await sceneMoves(page)).toEqual([]);
    });
  });

/** The scene's parts that a change of sky still moves. */
const sceneMoves = (page: Page) =>
  page.locator('.table-shell > .scene').evaluate((scene) =>
    scene
      .getAnimations({ subtree: true })
      // Its slow loops and the moon's own way are CSS.
      .filter((a) => !('animationName' in a || 'transitionProperty' in a))
      .filter((a) => a.effect?.getTiming().fill === 'both')
      .map((a) => (a.effect as KeyframeEffect).target?.className),
  );

test('on the Notes page the whole scene shows, and the page is back where it was', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'nomination');
  const player = await playerDevice(page, 'Player 3');
  await openTab(player, 'Notes');
  await player.evaluate(() => window.scrollTo(0, 120));
  const scene = player.locator('.table-shell > .scene');
  const height = async () => (await scene.boundingBox())!.height;
  const strip = await height();
  await startNight(page);
  await expect(card(player)).toBeVisible();
  await passTime(player, 1_000);
  await expect.poll(height).toBeGreaterThan(strip * 2);
  expect((await scene.boundingBox())!.y).toBe(0);
  await passTime(player, 1_500);
  await expect(card(player)).toHaveCount(0);
  await expect.poll(height).toBe(strip);
  expect(await player.evaluate(() => window.scrollY)).toBe(120);
  await expect(heading(player)).toHaveText('Notes');
  await player.close();
});
