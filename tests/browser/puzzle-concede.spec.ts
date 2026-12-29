// Conceding a puzzle: the question on the pause screen, the puzzle solving
// itself in its own pieces, and the card after it, against the real server.
import { expect, test, type Page } from '@playwright/test';
import { LONGEST } from '../../lib/puzzles/playback.ts';
import type { OpenPuzzle } from '../../lib/puzzles/run.ts';
import { CASES } from '../../lib/rite/edition.ts';
import { labSolved, pour, solveLab } from '../../lib/rite/lab.ts';
import type { Vial } from '../../lib/rite/types.ts';
import { d1 } from '../local-d1.ts';
import {
  caseSlot,
  DESKTOP,
  freeEscapeBlock,
  metric,
  openPuzzle,
  ownRateLimit,
  PHONE,
  pressSlide,
  readEscape,
  type PuzzlePattern,
} from './puzzles';
import { expectNoSidewaysScroll, motionOn, skipTutorials } from './support';

const paused = (page: Page) => page.getByRole('heading', { name: 'Paused' });
const pause = (page: Page) => page.getByRole('button', { name: /^Pause/ });
const concede = (page: Page) => page.getByRole('button', { name: 'Concede' });
const question = (page: Page) =>
  page.getByRole('alertdialog', { name: 'Concede this puzzle?' });
const skip = (page: Page) => page.getByRole('button', { name: 'Skip' });
const card = (page: Page) =>
  page.getByRole('region', { name: 'Puzzle conceded' });

const newSeed = () => `concede-${Math.random().toString(36).slice(2)}`;
/** The attempts at this seed, the newest first, as the server keeps them. */
const kept = (seed: string) =>
  d1(
    `SELECT id,moves,active,since,solved,conceded,total,replay FROM puzzle_attempts WHERE seed='${seed}' ORDER BY created DESC`,
  )[0].results as {
    id: string;
    moves: number;
    active: number;
    since: number | null;
    solved: number | null;
    conceded: number | null;
    total: number | null;
    replay: number;
  }[];

/** The puzzle a seed deals, as any browser may see it. */
async function dealt(
  page: Page,
  pattern: PuzzlePattern,
  seed: string,
  level: number,
) {
  const response = await page.request.post('/api/puzzles', {
    data: {
      pattern,
      level,
      seed,
      ...(pattern === 'grid' ? { edition: CASES } : {}),
    },
  });
  return ((await response.json()) as { puzzle: OpenPuzzle }).puzzle;
}
const clickPour = async (page: Page, step: { from: string; to: string }) => {
  await page.locator(`[data-vial="${step.from}"]`).click();
  await page.locator(`[data-vial="${step.to}"]`).click();
};
const openPours = (vials: Vial[]) =>
  vials.flatMap(({ id: from }) =>
    vials.flatMap(({ id: to }) => {
      const after = pour(vials, { from, to });
      return after ? [{ from, to, after }] : [];
    }),
  );
/** Pours that leave the shelves where no way leads on. */
function deadEnd(start: Vial[]) {
  // Every pour is one that leaves the fewest open after it. Walks differ in
  // which of those they take.
  for (let walk = 1; walk < 100; walk++) {
    const made: { from: string; to: string }[] = [];
    let vials = start;
    let pick = walk;
    while (made.length < 16 && !labSolved(vials)) {
      const pours = openPours(vials).map((step) => ({
        ...step,
        left: openPours(step.after).length,
      }));
      if (!pours.length || solveLab(vials) === null) return made;
      const least = Math.min(...pours.map(({ left }) => left));
      const tightest = pours.filter(({ left }) => left === least);
      pick = (pick * 48271) % 2147483647;
      const { from, to, after } = tightest[pick % tightest.length];
      made.push({ from, to });
      vials = after;
    }
  }
  throw Error('no walk met a dead end');
}
/** Plays part of the way, so that the solution starts from there. */
async function playSome(page: Page, pattern: PuzzlePattern, seed: string) {
  const level = 5;
  await openPuzzle(page, pattern, seed, level);
  if (pattern === 'board') {
    // Two slides of one block in a row count as one move.
    let last = '';
    for (const moves of ['1', '2']) {
      const board = await readEscape(page);
      board.blocks.sort((a, b) => +(a.id === last) - +(b.id === last));
      const { block, to } = freeEscapeBlock(board);
      await pressSlide(page, board.blocks, { block: block.id, ...to });
      await expect(metric(page, 'Moves')).toHaveText(moves);
      last = block.id;
    }
  }
  const puzzle = await dealt(page, pattern, seed, level);
  if (puzzle.lab)
    for (const step of solveLab(puzzle.lab.vials)!.slice(0, 2))
      await clickPour(page, step);
  if (puzzle.grid) {
    const [place] = puzzle.grid.scope!.places;
    await page
      .getByRole('group', { name: 'Suspects' })
      .getByRole('button')
      .first()
      .click();
    await caseSlot(page, { kind: 'suspect', place }, 'empty').click();
  }
}
async function giveUp(page: Page) {
  await pause(page).click();
  await concede(page).click();
  await question(page).getByRole('button', { name: 'Concede' }).click();
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport });

    for (const pattern of ['board', 'lab', 'grid'] as const)
      test(`${pattern}: a conceded puzzle solves itself and ends on its card`, async ({
        page,
      }) => {
        await skipTutorials(page);
        await motionOn(page);
        const seed = newSeed();
        await playSome(page, pattern, seed);
        await giveUp(page);
        await expect(skip(page)).toBeFocused();
        const started = Date.now();
        await expect(page.locator('.puzzle-conceded')).toContainText(
          'This is how it is solved',
        );
        await expect(card(page)).toHaveCount(0);
        const [row] = kept(seed);
        expect(row.conceded).not.toBeNull();
        expect([row.solved, row.total, row.since]).toEqual([null, null, null]);

        await expect(card(page)).toBeVisible({ timeout: LONGEST + 2000 });
        expect(Date.now() - started).toBeLessThan(LONGEST + 1500);
        await expect(
          page.getByRole('heading', { name: 'Puzzle conceded' }),
        ).toBeFocused();
        await expect(card(page).getByRole('button')).toHaveText([
          'New Puzzle',
          'Replay',
          'Puzzle Room',
        ]);
        await expectNoSidewaysScroll(page);
        if (pattern === 'board') {
          await expect(page.locator('.escape-piece[data-key]')).toBeHidden();
          await expect(page.locator('.escape-light')).toHaveCount(0);
        }
        if (pattern === 'lab') {
          // Every vial holds one liquid, or none.
          const names = await page
            .locator('[data-vial]')
            .evaluateAll((all) => all.map((v) => v.getAttribute('aria-label')));
          for (const vial of names)
            expect(vial!.match(/ of /g)?.length ?? 0).toBeLessThanOrEqual(2);
        }
        if (pattern === 'grid') {
          await expect(card(page)).toContainText('was the killer');
          await expect(
            page.getByRole('button', { name: /, empty/ }),
          ).toHaveCount(0);
        }

        // The card stays clear of the solved board.
        const overlap = await card(page).evaluate((element) => {
          const a = element.getBoundingClientRect();
          const b = document
            .querySelector('.puzzle-board')!
            .getBoundingClientRect();
          return (
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
          );
        });
        expect(overlap).toBe(false);

        // A reload comes back to the card and the solved board at once.
        await page.reload();
        await expect(card(page)).toBeVisible();
        await expect(skip(page)).toHaveCount(0);
        await expect(pause(page)).toHaveCount(0);
        await expect(
          page.locator('.puzzle-conceded[data-unanswered]'),
        ).toHaveCount(0);
        if (pattern === 'board')
          await expect(page.locator('.escape-piece[data-key]')).toBeHidden();
        await card(page).getByRole('button', { name: 'Puzzle Room' }).click();
        await expect(page.locator('.puzzle-arcade')).toBeVisible();
        await expect(
          page.getByRole('button', { name: /^Continue at/ }),
        ).toHaveCount(0);
      });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('a dead end in the laboratory goes back to the start, then to the end', async ({
    page,
  }) => {
    await skipTutorials(page);
    await motionOn(page);
    const seed = newSeed();
    await openPuzzle(page, 'lab', seed, 6);
    const { lab } = await dealt(page, 'lab', seed, 6);
    for (const step of deadEnd(lab!.vials)) await clickPour(page, step);
    await giveUp(page);
    await expect(page.locator('.puzzle-conceded')).toContainText(
      'Back to the start first',
    );
    await expect(card(page)).toBeVisible({ timeout: LONGEST + 2000 });
    const names = await page
      .locator('[data-vial]')
      .evaluateAll((all) => all.map((v) => v.getAttribute('aria-label')!));
    const liquids = new Set(lab!.vials.flatMap(({ layers }) => layers));
    expect(names.filter((vial) => /locked/i.test(vial))).toHaveLength(
      liquids.size,
    );
  });

  test('Cancel keeps the puzzle paused with its clock and moves', async ({
    page,
  }) => {
    await skipTutorials(page);
    const seed = newSeed();
    await playSome(page, 'board', seed);
    await expect(metric(page, 'Moves')).toHaveText('2');
    await expect(pause(page)).toHaveText(/0:0[1-9]/);
    await pause(page).click();
    await expect.poll(() => kept(seed)[0].since).toBeNull();
    const before = kept(seed);
    // By keyboard, as the rest of it.
    await concede(page).focus();
    await page.keyboard.press('Enter');
    await expect(question(page)).toContainText(
      'You’ll see how it is solved. It counts as conceded.',
    );
    await question(page).getByRole('button', { name: 'Cancel' }).focus();
    await page.keyboard.press('Enter');
    await expect(question(page)).toHaveCount(0);
    await expect(concede(page)).toBeFocused();
    await expect(paused(page)).toBeVisible();
    expect(kept(seed)).toEqual(before);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(metric(page, 'Moves')).toHaveText('2');
  });

  test('Skip shows the solved board at once, by keyboard', async ({ page }) => {
    await skipTutorials(page);
    await motionOn(page);
    const seed = newSeed();
    await openPuzzle(page, 'board', seed, 6);
    await giveUp(page);
    await expect(skip(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card(page)).toBeVisible({ timeout: 1000 });
    await expect(page.locator('.escape-piece[data-key]')).toBeHidden();
    // Replay is the same board, and counts for nothing.
    await card(page).getByRole('button', { name: 'Replay' }).click();
    await expect(pause(page)).toBeVisible();
    await expect.poll(() => kept(seed).length).toBe(2);
    expect(kept(seed)[0].replay).toBe(1);
  });

  test('without a connection Concede says so and the puzzle stays paused', async ({
    page,
  }) => {
    await skipTutorials(page);
    const seed = newSeed();
    await openPuzzle(page, 'board', seed);
    await pause(page).click();
    await expect.poll(() => kept(seed)[0].since).toBeNull();
    const attempts = '**/api/puzzles/attempts';
    await page.route(attempts, (route) => route.abort());
    await concede(page).click();
    const confirm = question(page).getByRole('button', { name: 'Concede' });
    await confirm.click();
    await expect(question(page).getByRole('alert')).toContainText(
      'The puzzle is still paused',
    );
    expect(kept(seed)[0].conceded).toBeNull();
    await page.unroute(attempts);
    await confirm.click();
    await expect(card(page)).toBeVisible();
    expect(kept(seed)[0].conceded).not.toBeNull();
  });

  test('a solution that does not come after a reload can be asked for again', async ({
    page,
  }) => {
    await skipTutorials(page);
    const seed = newSeed();
    await openPuzzle(page, 'board', seed);
    await giveUp(page);
    await expect(card(page)).toBeVisible();
    await page.route('**/api/puzzles/attempts', (route) =>
      route.request().postDataJSON()?.action === 'concede'
        ? route.abort()
        : route.continue(),
    );
    await page.reload();
    await expect(card(page).getByRole('alert')).toContainText(
      'could not be loaded',
    );
    await page.unroute('**/api/puzzles/attempts');
    await card(page).getByRole('button', { name: 'Try again' }).click();
    await expect(card(page).getByRole('alert')).toHaveCount(0);
    await expect(page.locator('.escape-piece[data-key]')).toBeHidden();
  });

  test('with Reduce motion the solved board shows at once', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await skipTutorials(page);
    const seed = newSeed();
    await openPuzzle(page, 'grid', seed, 6);
    await giveUp(page);
    await expect(card(page)).toBeVisible({ timeout: 2000 });
    await expect(
      page.getByRole('heading', { name: 'Puzzle conceded' }),
    ).toBeFocused();
    await expect(page.getByRole('button', { name: /, empty/ })).toHaveCount(0);
  });
});

test('a conceded campaign level keeps the next one closed', async ({
  page,
}) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  await page.goto('/puzzles?campaign=board&stage=1');
  await giveUp(page);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).not.toContainText('Next level');
  await card(page).getByRole('button', { name: 'Puzzle Room' }).click();
  await expect(
    page.getByRole('button', { name: 'Level 2, locked', exact: true }),
  ).toBeDisabled();
});
