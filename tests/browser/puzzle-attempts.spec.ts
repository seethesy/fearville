// A puzzle's clock, its pause screen, and leaving a puzzle and coming back:
// the page's side of an attempt, against the real server.
import { expect, test, type Page } from '@playwright/test';
import { d1 } from '../local-d1.ts';
import {
  box,
  caseClues,
  casePiece,
  caseSlot,
  DESKTOP,
  expectPlaying,
  freeEscapeBlock,
  metric,
  openPuzzle,
  ownRateLimit,
  PHONE,
  playButton,
  pressSlide,
  readEscape,
  resetPuzzle,
  solvePuzzle,
} from './puzzles';
import {
  controlTime,
  expectNoSidewaysScroll,
  passTime,
  skipTutorials,
} from './support';

const paused = (page: Page) => page.getByRole('heading', { name: 'Paused' });
const pause = (page: Page) => page.getByRole('button', { name: /^Pause/ });
const resume = (page: Page) => page.getByRole('button', { name: 'Resume' });
const time = (page: Page) => page.locator('.puzzle-cover-time');
const goOn = (page: Page) => page.getByRole('button', { name: /^Continue at/ });

/** The attempt at this seed, as the server keeps it. */
const kept = (seed: string) =>
  d1(
    `SELECT id,moves,steps,active,since,solved,notes FROM puzzle_attempts WHERE seed='${seed}' ORDER BY created DESC LIMIT 1`,
  )[0].results[0] as {
    id: string;
    moves: number;
    steps: string;
    active: number;
    since: number | null;
    solved: number | null;
    notes: string;
  };
const newSeed = () => `attempt-${Math.random().toString(36).slice(2)}`;
/** Make one move that does not end the puzzle; the block's place after it. */
async function move(page: Page) {
  const board = await readEscape(page);
  const { block, to } = freeEscapeBlock(board);
  await pressSlide(page, board.blocks, { block: block.id, ...to });
  return `${block.id} ${to.x},${to.y}`;
}
/** Say that the page went out of sight, or came back. */
const seen = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      value,
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

for (const [name, viewport] of [
  ['phone', PHONE],
  ['small phone', { width: 320, height: 640 }],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport, reducedMotion: 'reduce' });

    test('the pause screen takes the puzzle off the page and stops the clock', async ({
      page,
    }) => {
      const seed = newSeed();
      await controlTime(page);
      // A case of five places, so the Doctor and the Garden are in it.
      await openPuzzle(page, 'grid', seed, 6);
      const garden = { kind: 'suspect', place: 1 } as const;
      await casePiece(page, 'Doctor').click();
      await caseSlot(page, garden, 'empty').click();
      await expect(pause(page)).toHaveText(/0:0[1-9]/);
      const area = await box(pause(page));
      expect(area.height).toBeGreaterThanOrEqual(44);
      await pause(page).click();

      await expect(paused(page)).toBeFocused();
      await expect(page.locator('.puzzle-player')).toHaveCount(0);
      const main = page.getByRole('main');
      await expect(main).not.toContainText(/Doctor|Garden|clue/i);
      await expect(main.getByRole('slider')).toHaveCount(2);
      await expectNoSidewaysScroll(page);
      await expect.poll(() => kept(seed).since).toBeNull();
      const { active } = kept(seed);
      // The server may acknowledge Pause across a seconds boundary.
      const shown = '0:' + String(Math.floor(active / 1000)).padStart(2, '0');
      await expect(time(page)).toHaveText(shown);
      await passTime(page, 60_000);
      await expect(time(page)).toHaveText(shown);

      await resume(page).click();
      await expect(paused(page)).toHaveCount(0);
      await expect(pause(page)).toBeFocused();
      await expect(caseSlot(page, garden, 'Doctor')).toBeVisible();
      await expect.poll(() => kept(seed).since).not.toBeNull();
      expect(kept(seed).active).toBe(active);
    });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE, reducedMotion: 'reduce' });

  test('volumes and mutes on the pause screen are the settings’ own', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openPuzzle(page, 'board', newSeed());
    await pause(page).click();
    await page.getByRole('slider', { name: 'Music volume' }).fill('15');
    await page.getByRole('button', { name: 'Mute sound effects' }).click();
    await page.getByRole('button', { name: 'Save and leave' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(
      settings.getByRole('slider', { name: 'Music volume' }),
    ).toHaveValue('15');
    await expect(
      settings.getByRole('button', { name: 'Unmute sound effects' }),
    ).toBeVisible();
  });

  test('a minute in another app adds nothing, and coming back shows the pause screen', async ({
    page,
  }) => {
    const seed = newSeed();
    await controlTime(page);
    await openPuzzle(page, 'board', seed);
    await move(page);
    await seen(page, 'hidden');
    // The server's clock stops, with the move that was still on its way.
    await expect.poll(() => kept(seed).since).toBeNull();
    const { moves, active } = kept(seed);
    expect(moves).toBe(1);
    await passTime(page, 60_000);
    await seen(page, 'visible');
    await expect(paused(page)).toBeVisible();
    await expect(time(page)).toHaveText(
      `0:${String(Math.floor(active / 1000)).padStart(2, '0')}`,
    );
    await resume(page).click();
    await expect(metric(page, 'Moves')).toHaveText('1');
  });

  test('Undo counts as a move and Reset keeps the count and the time', async ({
    page,
  }) => {
    const seed = newSeed();
    await openPuzzle(page, 'board', seed);
    const start = (await readEscape(page)).blocks;
    await move(page);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(metric(page, 'Moves')).toHaveText('2');
    expect((await readEscape(page)).blocks).toEqual(start);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await move(page);
    await expect(pause(page)).toHaveText(/0:0[1-9]/);
    const reset = page.getByRole('button', { name: 'Reset', exact: true });
    await expect(reset).toHaveText('');
    // The clock runs on behind the question, and Cancel changes nothing.
    const { blocks } = await readEscape(page);
    await reset.click();
    const clock = page.locator('.puzzle-clock .figure');
    const shown = await clock.textContent();
    await expect(clock).not.toHaveText(shown!);
    await page.getByRole('button', { name: 'Cancel' }).click();
    // While the question fades out it still has a Reset button of its own.
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(reset).toBeFocused();
    expect((await readEscape(page)).blocks).toEqual(blocks);
    await resetPuzzle(page);
    expect((await readEscape(page)).blocks).toEqual(start);
    await expect(reset).toBeDisabled();
    await expect(metric(page, 'Moves')).toHaveText('3');
    await expect(pause(page)).not.toHaveText(/0:00/);
    await expect.poll(() => kept(seed).moves).toBe(3);
  });

  test('a solve made without a connection says so and gets through later', async ({
    page,
  }) => {
    const seed = newSeed();
    await openPuzzle(page, 'board', seed);
    const attempts = '**/api/puzzles/attempts';
    // Only the attempt's own requests fail: the solution comes over the same.
    await page.route(attempts, (route) => route.abort());
    await solvePuzzle(page, 'board', seed);
    const solved = page.getByRole('region', { name: 'Solved' });
    await expect(solved).toContainText('Your result is not in yet');
    const next = solved.getByRole('button', { name: 'New Puzzle' });
    await expect(next).toBeDisabled();
    await page.unroute(attempts);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(next).toBeEnabled();
    await expect(solved).not.toContainText('not in yet');
    // A free puzzle has a score alone; stars belong to the campaign.
    await expect(solved.getByText(/^Score \d+$/)).toBeAttached();
    await expect(solved).not.toContainText(/star/i);
    expect(kept(seed).solved).not.toBeNull();
  });

  for (const [way, leave] of [
    [
      'Save and leave',
      async (page: Page) => {
        await pause(page).click();
        await page.getByRole('button', { name: 'Save and leave' }).click();
      },
    ],
    [
      'the back arrow',
      (page: Page) =>
        page.getByRole('button', { name: 'Back to Puzzle Room' }).click(),
    ],
    ['the browser’s Back', (page: Page) => page.goBack()],
    [
      'closing the page',
      async (page: Page) => {
        await page.goto('about:blank');
        await page.goto('/puzzles');
      },
    ],
  ] as const)
    test(`${way} keeps the puzzle, and Continue brings it back`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await ownRateLimit(page);
      await page.goto('/puzzles');
      await page.getByRole('slider', { name: 'Difficulty Level' }).fill('3');
      await playButton(page).click();
      await expectPlaying(page, 'board');
      const seed = new URL(page.url()).searchParams.get('seed')!;
      const [id, to] = (await move(page)).split(' ');
      await expect(pause(page)).toHaveText(/0:0[1-9]/);
      await leave(page);

      await expect(goOn(page)).toBeVisible();
      const { active, since } = kept(seed);
      expect(since).toBeNull();
      const label = (await goOn(page).textContent())!;
      expect(label).toMatch(/Continue at 0:0[1-9]/);
      // Another level is chosen meanwhile: the puzzle keeps its own.
      await page.getByRole('slider', { name: 'Difficulty Level' }).fill('5');
      await goOn(page).click();
      await expect(paused(page)).toBeVisible();
      await expect(time(page)).toHaveText(label.replace('Continue at ', ''));
      expect(kept(seed).active).toBe(active);
      await resume(page).click();
      await expect(page.locator('.puzzle-level')).toHaveText('Level 3');
      await expect(metric(page, 'Moves')).toHaveText('1');
      await expect(
        page.locator(`.escape-board [data-glide="${id}"]`),
      ).toHaveAttribute('data-glide-at', to);
      // Undo reaches back past the moment of leaving.
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(metric(page, 'Moves')).toHaveText('2');
      await expect(
        page.locator(`.escape-board [data-glide="${id}"]`),
      ).not.toHaveAttribute('data-glide-at', to);
    });

  test('a reload in the middle comes back to the puzzle, crossed-out clues too', async ({
    page,
  }) => {
    const seed = newSeed();
    await openPuzzle(page, 'grid', seed);
    // The clue moves to the bottom of the list as it is crossed out.
    const clue = page.locator('.case-clue[aria-pressed="true"]');
    await caseClues(page).first().click();
    await expect(clue).toHaveCount(1);
    const text = await clue.innerText();
    await expect.poll(() => kept(seed).notes).toMatch(/marked":\["/);
    await page.reload();
    await expect(paused(page)).toBeVisible();
    await resume(page).click();
    await expect(clue).toHaveText(text);
  });

  test('a new puzzle replaces the one left only when it is left too', async ({
    page,
  }) => {
    await skipTutorials(page);
    const first = newSeed();
    await openPuzzle(page, 'board', first);
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await expect(goOn(page)).toBeVisible();
    // Play starts another one, which is solved.
    await playButton(page).click();
    await expectPlaying(page, 'board');
    const second = new URL(page.url()).searchParams.get('seed')!;
    await solvePuzzle(page, 'board', second);
    await page
      .getByRole('button', { name: 'Puzzle Room', exact: true })
      .click();
    await goOn(page).click();
    await expect(paused(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`seed=${first}&`));
    await page.getByRole('button', { name: 'Save and leave' }).click();
    await playButton(page).click();
    await expectPlaying(page, 'board');
    const third = new URL(page.url()).searchParams.get('seed')!;
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await goOn(page).click();
    await expect(paused(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`seed=${third}&`));
    expect(kept(first)).toBeUndefined();
  });

  test('opened on a second page, the puzzle goes on there and the first says so', async ({
    page,
    context,
  }) => {
    const seed = newSeed();
    await openPuzzle(page, 'board', seed);
    await move(page);
    await expect.poll(() => kept(seed).moves).toBe(1);
    const other = await context.newPage();
    await other.goto(page.url());
    await resume(other).click();
    await expect(metric(other, 'Moves')).toHaveText('1');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(
      page.getByRole('heading', { name: 'Open somewhere else' }),
    ).toBeFocused();
    await expect(page.locator('.puzzle-player')).toHaveCount(0);
    expect(kept(seed).moves).toBe(1);
    await page.getByRole('button', { name: 'Play it here' }).click();
    await resume(page).click();
    await expect(metric(page, 'Moves')).toHaveText('1');
  });

  for (const pattern of ['grid', 'lab'] as const)
    test(`${pattern}: a puzzle solved on a second page shows as solved on the first`, async ({
      page,
      context,
    }) => {
      const seed = newSeed();
      await openPuzzle(page, pattern, seed);
      const other = await context.newPage();
      await skipTutorials(other);
      await other.goto(page.url());
      await resume(other).click();
      await solvePuzzle(other, pattern, seed);
      await expect(other.getByRole('region', { name: 'Solved' })).toBeVisible();

      await pause(page).click();
      await page.getByRole('button', { name: 'Play it here' }).click();
      const solved = page.getByRole('region', { name: 'Solved' });
      await expect(solved).toBeVisible();
      await expect(
        solved.getByRole('button', { name: 'New Puzzle' }),
      ).toBeEnabled();
    });

  test('opened in a tab that is out of sight, a puzzle waits on its pause screen', async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
      }),
    );
    const seed = newSeed();
    await page.goto(`/puzzles?pattern=board&level=2&seed=${seed}`);
    await expect(paused(page)).toBeVisible();
    await expect.poll(() => kept(seed).since).toBeNull();
  });

  test('a move made without a connection before leaving is sent once it is back', async ({
    page,
  }) => {
    const seed = newSeed();
    await openPuzzle(page, 'board', seed, 4);
    const attempts = '**/api/puzzles/attempts';
    await page.route(attempts, (route) => route.abort());
    await move(page);
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await expect(playButton(page)).toBeVisible();
    expect(kept(seed).moves).toBe(0);
    await page.unroute(attempts);
    await expect.poll(() => kept(seed).moves).toBe(1);
    await expect.poll(() => kept(seed).since).toBeNull();
  });
});
