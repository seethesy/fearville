// Signed-in players open the Puzzle Room from Puzzles in the navigation; the
// Play page has no Puzzle Room link of its own. Guests have a Puzzle Room link
// on their home. At a table without the Night Rite a puzzle opens over the
// page, from the lobby to the end of the game, and nobody leaves the table.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  escapeBlock,
  escapeKey,
  freeEscapeBlock,
  ownRateLimit,
  PHONE,
  readEscape,
} from './puzzles';
import {
  closeNightPopups,
  createLobby,
  expectNoSidewaysScroll,
  joinAsGuest,
  nightTaskPlayer,
  openFixture,
  openSetupStep,
  openTab,
  patchViews,
  refetch,
  skipTutorials,
  viewAs,
} from './support';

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
        page.getByRole('heading', { name: 'Puzzle Room' }),
      ).toBeVisible();
    });
  });

test('signed-out visitors open the Puzzle Room from the guest home', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page
      .getByRole('navigation', { name: 'More to do' })
      .getByRole('link', { name: /^Puzzle Room/ }),
  ).toHaveAttribute('href', '/puzzles');
});

const puzzleButton = (page: Page) =>
  page.getByRole('button', { name: 'Puzzle', exact: true });
const tablePuzzle = (page: Page) =>
  page.getByRole('dialog', { name: 'Puzzle', exact: true });
const game = (page: Page, name: string) =>
  tablePuzzle(page).getByRole('button', { name, exact: true });
const notice = (page: Page, text: string) =>
  tablePuzzle(page).getByRole('status').filter({ hasText: text });

async function openTablePuzzle(page: Page) {
  await puzzleButton(page).click();
  await expect(tablePuzzle(page)).toBeVisible();
}
/** Moves one Escape block a space, and answers where all of them then are. */
async function moveOneBlock(page: Page) {
  const scope = tablePuzzle(page);
  await expect(scope.locator('.escape-board')).toBeVisible();
  const { block, step } = freeEscapeBlock(await readEscape(scope));
  const sent = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/puzzles/attempts') &&
      !!response.request().postData()?.includes('"steps":["'),
  );
  await escapeBlock(scope, block.id).focus();
  await page.keyboard.press(escapeKey(block, step));
  await sent;
  return places(page);
}
const places = async (page: Page) =>
  (await readEscape(tablePuzzle(page))).blocks.map(({ id, x, y }) => [
    id,
    x,
    y,
  ]);

/** The bar's items by name, left to right, each at least 44px both ways. */
async function barItems(page: Page) {
  const items = await page
    .locator('.shell-nav .shell-item')
    .evaluateAll((all) =>
      all.map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        const label = item.querySelector('.shell-label')!.textContent;
        return { label, x, y, width, height };
      }),
    );
  for (const { label, width, height } of items) {
    expect(width, label!).toBeGreaterThanOrEqual(44);
    expect(height, label!).toBeGreaterThanOrEqual(44);
  }
  expect(new Set(items.map(({ y }) => Math.round(y))).size).toBe(1);
  return items.toSorted((a, b) => a.x - b.x).map(({ label }) => label);
}

test.describe('the puzzle at a table', () => {
  test('stands fourth in a phone’s bar for players and the Storyteller', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await page.setViewportSize(PHONE);
    await openFixture(page, 'voting-no-rite');
    const expectBar = async (names: string[]) => {
      for (const width of [320, 375, 390]) {
        await page.setViewportSize({ width, height: 700 });
        expect(await barItems(page), `${width}px`).toEqual(names);
        await expectNoSidewaysScroll(page);
      }
    };
    await expect(puzzleButton(page)).toBeVisible();
    await expectBar(['Game', 'Seats', 'Messages', 'Puzzle', 'More']);
    await viewAs(page, 'Player 2');
    await expectBar(['Game', 'Notes', 'Messages', 'Puzzle', 'More']);
  });

  test('a guest plays one from the lobby on; the Storyteller turning the Night Rite on closes it', async ({
    page,
    browser,
    baseURL,
  }) => {
    await skipTutorials(page);
    const code = await createLobby(page, 'Story Teller');
    const seat = await browser.newContext({ baseURL, viewport: PHONE });
    const guest = await seat.newPage();
    await skipTutorials(guest);
    await ownRateLimit(guest);
    await joinAsGuest(guest, code, 'Guest Player');
    await expect(puzzleButton(guest)).toBeVisible();
    expect(await barItems(guest)).toEqual([
      'Lobby',
      'Cosmetic',
      'Recap',
      'Puzzle',
      'Rules',
    ]);

    // Nothing the puzzle sends names the table, and the table hears nothing.
    const asked: string[] = [];
    guest.on('request', (request) => {
      if (request.method() === 'POST')
        asked.push(`${new URL(request.url()).pathname} ${request.postData()}`);
    });
    const told: string[] = [];
    guest.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => told.push(String(payload))),
    );
    await openTablePuzzle(guest);
    const moved = await moveOneBlock(guest);
    const puzzles = asked.filter((line) => line.startsWith('/api/puzzles/'));
    expect(puzzles.length).toBeGreaterThan(1);
    expect(puzzles.join()).not.toContain(code);
    expect(asked.filter((line) => line.startsWith('/api/game'))).toEqual([]);
    expect(told.filter((frame) => /puzzle|"board"/i.test(frame))).toEqual([]);

    // The board is there again after a reload.
    await guest.reload();
    await openTablePuzzle(guest);
    await expect.poll(() => places(guest)).toEqual(moved);

    await page.goto('/table');
    await openSetupStep(page, 'Night Rite');
    await page.getByRole('switch', { name: /Night Rite/ }).click();
    await expect(tablePuzzle(guest)).toHaveCount(0);
    await expect(puzzleButton(guest)).toHaveCount(0);
    await expect(puzzleButton(page)).toHaveCount(0);
    await seat.close();
  });

  for (const [name, viewport] of [
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ] as const)
    test(`by day each game keeps its board, and closing leads back to the page at ${name} width`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await skipTutorials(page);
      await ownRateLimit(page);
      await openFixture(page, 'voting-no-rite');
      await viewAs(page, 'Player 2');
      await openTab(page, 'Notes');
      await openTablePuzzle(page);
      const puzzle = tablePuzzle(page);
      // No clock of its own, score, pause or concession.
      await expect(puzzle.locator('.puzzle-clock, .score-card')).toHaveCount(0);
      await expect(
        puzzle.getByRole('button', { name: /Pause|Concede|Challenge/ }),
      ).toHaveCount(0);
      const moved = await moveOneBlock(page);

      await game(page, 'Crack the Case').click();
      const clue = puzzle.locator('button.case-clue').first();
      const crossed = puzzle.locator('button.case-clue[aria-pressed="true"]');
      await clue.click();
      await expect(crossed).toHaveCount(1);

      await game(page, 'Escape Fearville').click();
      await expect(puzzle.locator('.escape-board')).toBeVisible();
      expect(await places(page)).toEqual(moved);
      await game(page, 'Crack the Case').click();
      await expect(crossed).toHaveCount(1);
      await expectNoSidewaysScroll(page);

      await puzzle.getByRole('button', { name: 'Close the puzzle' }).click();
      await expect(puzzle).toHaveCount(0);
      await expect(page.getByRole('tab', { name: /^Notes/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(puzzleButton(page)).toBeFocused();
      await expect(page).toHaveURL(/\/table$/);
    });

  test('the vote and the end of the game each say so over the open puzzle', async ({
    page,
  }) => {
    let phase = 'discussion';
    await patchViews(page, (view) => {
      view.deadline = Number(view.serverNow) + 90_000;
      if (phase === 'discussion')
        Object.assign(view, { phase, phaseLabel: 'Discussion', active: null });
      if (phase === 'ended') Object.assign(view, { phase, active: null });
    });
    await page.setViewportSize(PHONE);
    await skipTutorials(page);
    await ownRateLimit(page);
    await openFixture(page, 'voting-no-rite');
    await viewAs(page, 'Player 2');
    await openTab(page, 'Notes');
    await openTablePuzzle(page);
    const top = tablePuzzle(page).locator('.table-puzzle-top');
    await expect(top).toContainText('Discussion');
    await expect(top.getByRole('timer')).toBeVisible();
    await expect(notice(page, 'open')).toHaveCount(0);

    phase = 'voting';
    await refetch(page);
    const vote = notice(page, 'The vote on ');
    await expect(vote).toBeVisible({ timeout: 2000 });
    await expect(top).toContainText('Execute ');
    phase = 'ended';
    await refetch(page);
    await expect(notice(page, 'The game is over.')).toBeVisible();
    phase = 'voting';
    await refetch(page);
    await vote.getByRole('button', { name: 'Go to vote' }).click();
    await expect(tablePuzzle(page)).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Game' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a night choice says so over the open puzzle, which leads to Tonight', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await skipTutorials(page);
    await closeNightPopups(page);
    await ownRateLimit(page);
    await openFixture(page, 'night-2-no-rite');
    const monster = await nightTaskPlayer(page, 'Monster');
    await viewAs(page, monster);
    await openTablePuzzle(page);
    await expect(tablePuzzle(page).locator('.table-puzzle-top')).toContainText(
      'Night 2',
    );
    // The notice closes nothing by itself: the puzzle goes on under it.
    const waiting = notice(page, 'Your night choice is waiting.');
    await expect(waiting).toBeVisible();
    await moveOneBlock(page);
    await waiting.getByRole('button', { name: 'Go to Tonight' }).click();
    await expect(tablePuzzle(page)).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Tonight' })).toBeFocused();
  });
});
