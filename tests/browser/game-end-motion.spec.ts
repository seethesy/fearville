// The game-end popup's entrance, with animations on, at phone and desktop
// width: the winner line first, then the players one after another, then
// the buttons, in about two seconds at twelve players and within three at
// twenty. A tap finishes it, a reload shows the finished popup, and Reduce
// motion shows it finished with nothing moving.
// `voting-no-rite`: Day 1 voting; the Storyteller then ends the game.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  motionOn,
  openFixture,
  openSizedFixture,
  passTime,
  skipTutorials,
} from './support';

/** The game-end popup, named by its verdict. */
const gameEnd = (page: Page) => page.getByRole('dialog', { name: / Wins$/ });
const entering = (page: Page) => page.locator('.game-end-entrance');

/** Opens a live game with animations on: the suite switches them off. */
async function openGame(page: Page, seats?: number) {
  await motionOn(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  const progress = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/tutorials',
  );
  if (seats) await openSizedFixture(page, 'voting-no-rite', { seats });
  else await openFixture(page, 'voting-no-rite');
  await expect(page.getByRole('region', { name: 'Live votes' })).toBeVisible();
  // A table tour opens once tutorial progress loads. Let it open and be
  // skipped now: skipping it later could outlast the two-second entrance.
  // Once the page has an answer to the same question asked after the
  // table's, the table has its own; the tour, if there is one, is open two
  // frames later.
  await progress;
  const tour = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Skip', exact: true }) });
  await page.evaluate(async () => {
    await (await fetch('/api/tutorials', { cache: 'no-store' })).json();
    await new Promise((drawn) =>
      requestAnimationFrame(() => requestAnimationFrame(drawn)),
    );
  });
  await expect(tour).toHaveCount(0);
}

/** The Storyteller ends the game with Good as the winner. */
async function endGame(page: Page) {
  const now = (await (await page.request.get('/api/game')).json()) as {
    version: number;
  };
  const response = await page.request.post('/api/game', {
    data: { action: 'end', winner: 'good', version: now.version },
    headers: {
      'cf-connecting-ip': `game-end-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

type Entrance = {
  /** Page time the entrance started and ended. */
  start: number;
  end: number;
  /** When each part starts to arrive, in ms from the popup's opening. */
  verdict: number;
  first: number;
  last: number;
  buttons: number;
};

/**
 * Records the entrance in the page itself and in the page's own time, so a
 * slow test runner cannot stretch or shrink the times it reads.
 */
async function watchEntrance(page: Page) {
  await controlTime(page);
  await page.addInitScript(() => {
    const w = window as unknown as { entrance?: Partial<Entrance> };
    const ms = (el: Element | null | undefined, name: string) =>
      parseFloat(
        el ? getComputedStyle(el).getPropertyValue(name) || 'NaN' : 'NaN',
      );
    new MutationObserver(() => {
      const popup = document.querySelector('.game-end-entrance');
      if (popup && !w.entrance) {
        const players = popup.querySelectorAll('.mvp-candidate');
        w.entrance = {
          start: performance.now(),
          verdict: ms(popup, '--game-end-header'),
          first: ms(players[0], '--game-end-at'),
          last: ms(players[players.length - 1], '--game-end-at'),
          buttons: ms(popup, '--game-end-buttons'),
        };
      } else if (!popup && w.entrance && !w.entrance.end)
        w.entrance.end = performance.now();
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  });
}

async function entrance(page: Page) {
  await expect(entering(page)).toBeVisible();
  await passTime(page, 3_100);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { entrance?: Entrance }).entrance?.end,
      ),
    )
    .toBeGreaterThan(0);
  return page.evaluate(
    () => (window as unknown as { entrance: Entrance }).entrance,
  );
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the winner line comes first, then the players, then the buttons, in about two seconds', async ({
      page,
    }) => {
      await watchEntrance(page);
      await openGame(page);
      await endGame(page);
      const d = await entrance(page);
      expect(d.verdict).toBeLessThan(d.first);
      expect(d.last).toBeGreaterThan(d.first);
      expect(d.buttons).toBeGreaterThan(d.last);
      const took = d.end - d.start;
      expect(took).toBeGreaterThan(1_500);
      expect(took).toBeLessThan(2_600);
      await expect(gameEnd(page)).toContainText('Good Wins');
      await expect(
        gameEnd(page).getByRole('button', { name: 'Return to lobby' }),
      ).toBeEnabled();
    });

    test('a tap finishes the entrance at once and the MVP vote works as before', async ({
      page,
    }) => {
      await openGame(page);
      await endGame(page);
      await expect(entering(page)).toBeVisible();
      // A tap on a player that has not arrived only finishes the entrance.
      const mvp = gameEnd(page).getByRole('button', { name: /^Player 2 / });
      await mvp.click({ force: true });
      await expect(entering(page)).toHaveCount(0);
      await expect(mvp).toHaveAttribute('aria-pressed', 'false');
      await expect(gameEnd(page)).toContainText('3 of 3 votes remaining.');
      await mvp.click();
      await expect(mvp).toHaveAttribute('aria-pressed', 'true');
      await expect(gameEnd(page)).toContainText('2 of 3 votes remaining.');
    });

    test('a reload at game end shows the finished popup', async ({ page }) => {
      await openGame(page);
      await endGame(page);
      await expect(entering(page)).toBeVisible();
      await page.reload();
      await expect(gameEnd(page)).toContainText('Good Wins');
      await expect(entering(page)).toHaveCount(0);
    });

    test('Reduce motion shows the finished popup with nothing moving', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openGame(page);
      await endGame(page);
      await expect(gameEnd(page)).toContainText('Good Wins');
      await expect(entering(page)).toHaveCount(0);
      const running = await gameEnd(page).evaluate(
        (popup) =>
          popup.getAnimations({ subtree: true }).filter(
            (a) =>
              a.playState === 'running' &&
              // The entrance's own animations; the dialog's open fade is
              // the dialog component's, not this moment's.
              (a as CSSAnimation).animationName?.startsWith('game-end-'),
          ).length,
      );
      expect(running).toBe(0);
    });
  });

test.describe('twenty seats', () => {
  test.use({ viewport: PHONE });

  test('the entrance finishes within three seconds', async ({ page }) => {
    await watchEntrance(page);
    await openGame(page, 20);
    await endGame(page);
    const d = await entrance(page);
    expect(d.end - d.start).toBeLessThan(3_100);
  });
});
