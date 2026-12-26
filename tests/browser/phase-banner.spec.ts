// What stands over a table's scene, the same for the Storyteller and players:
// the table code (in the lobby the Storyteller's seated count beside it), the
// day and the head count in one row, then the phase as the page's title with
// nothing under it. Only while a timer runs or is paused, a clock: on a phone
// in the top row, on a PC left of the title. On a phone the top row and the
// title together take at most a fifth of a 390×844 screen. The scene follows
// the phase, and the table's other pages keep it as a strip behind their own
// title, with the way back to the game.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  closesAfterDone,
  controlTime,
  motionOn,
  openTab,
  passTime,
  skipTutorials,
  viewAs,
  withTimer,
} from './support';

const banner = (page: Page) => page.locator('.phase-banner');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const clock = (page: Page) => page.getByRole('timer');
const scene = (page: Page) => page.locator('.scene');
const code = (page: Page) =>
  page.getByRole('button', { name: /^Copy table code [A-Z0-9]{6}$/ });

/**
 * Open a Sandbox fixture from an address of this spec's own, so a walk
 * through every phase stays under the staging limit of 30 opens a minute.
 */
async function open(page: Page, fixture: string) {
  const response = await page.request.post('/api/staging', {
    data: { action: 'open', fixture },
    headers: {
      'cf-connecting-ip': `banner-spec-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto('/table');
  await expect(heading(page)).toBeVisible();
}

/**
 * The banner's bottom edge, in px from the top of the screen, as a real
 * table shows it: without the Sandbox's point-of-view toolbar above it.
 */
async function bannerBottom(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const toolbar = document.querySelector<HTMLElement>('.sandbox-toolbar');
    toolbar?.style.setProperty('display', 'none');
    const bottom = document
      .querySelector('.phase-banner')!
      .getBoundingClientRect().bottom;
    toolbar?.style.removeProperty('display');
    return bottom;
  });
}

// The phase's title, and a player's own where it names the nominee.
const PLAYER_TITLES: Record<string, string> = {
  defense: 'Player 2',
  voting: 'Execute Player 2?',
};
const PHASES = [
  ['lobby', 'Lobby', null, 'square'],
  ['night-1', 'Night 1', null, 'night'],
  ['discovery', 'Discovery', 'Day 1', 'day'],
  ['discussion', 'Discussion', 'Day 1', 'day'],
  ['nomination', 'Nominations', 'Day 1', 'court'],
  ['defense', 'Defense', 'Day 1', 'court'],
  ['voting', 'Voting', 'Day 1', 'court'],
  ['day-review', 'Execution review', 'Day 1', 'court'],
] as const;

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('in every phase the banner is the same for the Storyteller and a player, apart from the nominee in a player’s title, and takes at most a fifth of the screen', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await skipTutorials(page);
    await closeNightPopups(page);
    const limit = PHONE.height * 0.2;
    for (const [fixture, title, day, place] of PHASES) {
      await open(page, fixture);
      await expect(heading(page)).toHaveText(title);
      await expect(scene(page)).toHaveAttribute('data-place', place);
      if (day) await expect(banner(page)).toContainText(day);
      await expect(code(page)).toBeVisible();
      // Sandbox tables run no timers: no clock and nothing in its place.
      await expect(clock(page)).toHaveCount(0);
      // In the lobby the Storyteller's banner adds the seated count, which
      // opens the players list; the rest reads the same for everyone.
      const seated = banner(page).locator('.phase-seated');
      await expect(seated).toHaveCount(fixture === 'lobby' ? 1 : 0);
      const storyteller = (await banner(page).innerText()).replace(
        /\n\d+( of \d+)? seated(?=\n)/,
        '',
      );
      expect(storyteller).not.toMatch(/(^|\s)0(\s|$)/);
      expect(await bannerBottom(page), `${fixture}, Storyteller`).toBeLessThan(
        limit,
      );

      await viewAs(page, 'Player 3');
      const own = PLAYER_TITLES[fixture] ?? title;
      await expect(heading(page)).toHaveText(own);
      await expect(scene(page)).toHaveAttribute('data-place', place);
      await expect(seated).toHaveCount(0);
      const upper = storyteller.toUpperCase();
      await expect
        .poll(async () => (await banner(page).innerText()).toUpperCase())
        .toBe(upper.replace(title.toUpperCase(), own.toUpperCase()));
      expect(await bannerBottom(page), `${fixture}, player`).toBeLessThan(
        limit,
      );
    }
  });
});

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the code, the facts and the headline read in order, and the facts open the script and the role counts', async ({
      page,
    }) => {
      await skipTutorials(page);
      await open(page, 'discussion');
      const chip = code(page);
      const facts = banner(page).locator('summary');
      await expect(facts).toHaveText(/^\d+ alive$/);

      // Keyboard focus moves from the code to the facts, as the eye does.
      // (A tutorial that opens and is skipped in between takes the focus.)
      await expect(async () => {
        await chip.focus();
        await page.keyboard.press('Tab');
        await expect(facts).toBeFocused({ timeout: 1_000 });
      }).toPass();
      const [chipBox, titleBox, factsBox] = await Promise.all([
        chip.boundingBox(),
        heading(page).boundingBox(),
        facts.boundingBox(),
      ]);
      expect(chipBox!.x).toBeLessThan(factsBox!.x);
      expect(chipBox!.y).toBeLessThan(titleBox!.y);
      expect(factsBox!.y).toBeLessThan(titleBox!.y);

      // The role counts open under the facts, at a readable size.
      const setup = banner(page).locator('.phase-setup');
      await expect(setup).toBeHidden();
      await page.keyboard.press('Enter');
      await expect(setup).toBeVisible();
      await expect(setup).toHaveText(
        /^Horrors of Fearville( Plus)? · \d+ players · \d+ alive(Standard|Custom) setup: \d+ Villager/,
      );
      const size = await setup.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      expect(size).toBeGreaterThanOrEqual(12);
    });

    test('a running timer shows the time left in equal-width figures, a paused one a pause mark, and the Storyteller keeps the timer controls', async ({
      page,
    }) => {
      await skipTutorials(page);
      const timer = { deadline: 95, remaining: 95 };
      await withTimer(page, () => timer);
      await open(page, 'discussion');
      await expect(clock(page)).toBeVisible();
      await expect(clock(page)).toHaveText(/^1:3\d$/);
      await expect(clock(page)).toHaveAttribute('aria-label', /^Time left: /);
      await expect(clock(page).locator('.lucide-hourglass')).toBeVisible();
      await expect(clock(page).locator('strong')).toHaveCSS(
        'font-variant-numeric',
        /tabular-nums/,
      );
      // The clock stands above the headline on a phone, else left of it.
      const [clockBox, titleBox] = await Promise.all([
        clock(page).boundingBox(),
        heading(page).boundingBox(),
      ]);
      if (viewport === PHONE)
        expect(clockBox!.y + clockBox!.height).toBeLessThanOrEqual(titleBox!.y);
      else
        expect(clockBox!.x + clockBox!.width).toBeLessThanOrEqual(titleBox!.x);
      await expect(
        page.getByRole('button', { name: 'Pause timer' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Add time' }),
      ).toBeVisible();
      if (viewport === PHONE)
        expect(await bannerBottom(page)).toBeLessThan(PHONE.height * 0.2);

      timer.deadline = 0;
      timer.remaining = 42;
      await page.reload();
      await expect(clock(page)).toHaveText('0:42');
      await expect(clock(page).locator('.lucide-pause')).toBeVisible();
      await expect(clock(page)).toHaveAttribute('aria-label', 'Paused: 0:42');
      // Stop rewriting views before the page closes: a poll still in flight
      // would otherwise read a response that closing the page disposed.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });

test('the table’s other pages keep the scene as a strip behind their title and lead back to the game', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await skipTutorials(page);
  await open(page, 'nomination');
  await expect(scene(page)).not.toHaveAttribute('data-strip');
  const full = (await scene(page).boundingBox())!.height;
  for (const name of [
    'Seats',
    'Messages',
    'Session Recap',
    'Rules',
    'Controls',
  ]) {
    await openTab(page, name);
    await expect(heading(page)).toHaveText(name);
    await expect(scene(page)).toHaveAttribute('data-place', 'court');
    await expect(scene(page)).toHaveAttribute('data-strip');
    expect((await scene(page).boundingBox())!.height).toBeLessThan(full / 2);
    await page
      .getByRole('button', { name: 'Nominations, back to the game' })
      .click();
    await expect(heading(page)).toHaveText('Nominations');
  }
});

test('the Storyteller prepares the game by night while the players wait in the square', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await skipTutorials(page);
  await open(page, 'lobby');
  await openTab(page, 'Setup');
  await expect(scene(page)).toHaveAttribute('data-place', 'night');
  await viewAs(page, 'Player 3');
  await expect(scene(page)).toHaveAttribute('data-place', 'square');
});

// By day a new phase's name drops in on a sign over the title and lifts away
// again within 1.8 s. No tap stops at it, so the new phase's controls work at
// once; the night and dawn turn the sky instead; a reload and Reduce motion
// show the new phase without it.
const sign = (page: Page) => page.getByTestId('phase-sign');

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`${label}, with animations`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page, context }) => {
      await motionOn(context);
      await controlTime(page);
    });

    test('Discussion to Nominations drops the sign in on the Storyteller’s and a player’s device, and a reload shows none', async ({
      page,
    }) => {
      await skipTutorials(page);
      await open(page, 'discussion');
      // A second device: a new tab seeing the table as a player.
      const player = await page.context().newPage();
      await skipTutorials(player);
      await player.goto('/table');
      await viewAs(player, 'Player 3');
      await expect(heading(player)).toHaveText('Discussion');

      await page.getByRole('button', { name: 'Open nominations' }).click();
      // Both devices at once: the page is the new phase's at once.
      await Promise.all(
        [page, player].map(async (device) => {
          await expect(sign(device)).toHaveText('Nominations');
          await expect(heading(device)).toHaveText('Nominations');
        }),
      );
      await passTime(page, 1_800);
      for (const device of [page, player])
        await expect(sign(device)).toHaveCount(0);
      await player.reload();
      await expect(heading(player)).toHaveText('Nominations');
      await expect(sign(player)).toHaveCount(0);
      await player.close();
    });

    test('the old phase’s button is gone once the change starts, and the new phase’s works at once', async ({
      page,
    }) => {
      await skipTutorials(page);
      await open(page, 'discussion');
      const open_ = page.getByRole('button', { name: 'Open nominations' });
      await open_.click();
      await expect(sign(page)).toBeVisible();
      await expect(open_).toHaveCount(0);
      await expect(sign(page)).toHaveCSS('pointer-events', 'none');
      // Pressed while the sign still hangs there.
      await page.getByRole('button', { name: 'Close nominations' }).click();
      await expect(heading(page)).toHaveText('Execution review');
    });

    test('starting a night turns the sky and shows no sign', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await open(page, 'day-review');
      await page.getByRole('button', { name: 'Start the night' }).click();
      const dialog = page.getByRole('dialog', {
        name: 'Resolve death · Player 2',
      });
      await page
        .getByRole('button', { name: 'Resolve death · Player 2' })
        .click();
      await dialog
        .getByRole('button', { name: 'Resolve death · Player 2' })
        .click();
      await closesAfterDone(dialog);
      await page.getByTestId('death-announcement').click();
      await page.getByRole('button', { name: 'Start the night' }).click();
      await expect(page.getByTestId('title-card')).toBeVisible();
      await expect(heading(page)).toHaveText('Night 2');
      await expect(sign(page)).toHaveCount(0);
      await expect(page.locator('.phase-band.is-changing')).toHaveCount(0);
    });

    test('under Reduce motion the phase changes at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await skipTutorials(page);
      await open(page, 'discussion');
      await page.getByRole('button', { name: 'Open nominations' }).click();
      await expect(heading(page)).toHaveText('Nominations');
      await expect(sign(page)).toHaveCount(0);
      expect(
        await heading(page).evaluate((el) => el.getAnimations().length),
      ).toBe(0);
    });
  });
