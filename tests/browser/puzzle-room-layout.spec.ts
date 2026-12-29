// The Puzzle Room's playing screen puts the puzzle first on phones: its own
// top row, the counts and the clock in one row, the board, and Undo and Reset as
// a row on the bottom edge.
import { expect, test } from '@playwright/test';
import {
  box,
  DESKTOP,
  freeEscapeBlock,
  nextPour,
  openPuzzle,
  PHONE,
  pressSlide,
  readEscape,
  resetPuzzle,
} from './puzzles';
import { withSwitches } from './support';

withSwitches({ 'rite.ritual': 'on' });

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  for (const pattern of ['board', 'lab'] as const)
    test(`${pattern}: Undo and Reset stand on the bottom edge, a notice above them`, async ({
      page,
    }) => {
      await openPuzzle(page, pattern);
      const tool = (name: string) =>
        page.getByRole('button', { name, exact: true });
      for (const width of [375, PHONE.width]) {
        await page.setViewportSize({ ...PHONE, width });
        const row = await box(page.locator('.puzzle-tools'));
        const undo = await box(tool('Undo'));
        const reset = await box(tool('Reset'));
        for (const side of [undo, reset]) {
          expect(side.top).toBeGreaterThanOrEqual(PHONE.height / 2);
          expect(side.bottom).toBeLessThanOrEqual(PHONE.height);
          expect(side.width).toBeGreaterThanOrEqual(44);
          expect(side.height).toBe(side.width);
        }
        expect(reset.width).toBe(undo.width);
        // At the two ends of the row.
        expect(undo.left - row.left).toBeLessThan(5);
        expect(row.right - reset.right).toBeLessThan(5);
      }
      const notice = page.locator('.puzzle-feedback');
      const move = async () => {
        if (pattern === 'lab') {
          const { from, to } = await nextPour(page);
          await page.locator('.lab-shelves .vial').nth(from).click();
          await page.locator('.lab-shelves .vial').nth(to).click();
        } else {
          const { blocks, ...board } = await readEscape(page);
          const { block, to } = freeEscapeBlock({ blocks, ...board });
          await pressSlide(page, blocks, { block: block.id, ...to });
        }
        await expect(tool('Undo')).toBeEnabled();
      };
      await move();
      await resetPuzzle(page);
      await expect(notice).toHaveCount(0);
      await move();
      await tool('Undo').click();
      await expect(notice).toHaveText('Last move undone.');
      const tools = await box(page.locator('.puzzle-tools'));
      expect((await box(notice)).bottom).toBeLessThanOrEqual(tools.top);
    });

  test('the metrics form one labelled row', async ({ page }) => {
    for (const [pattern, terms] of [
      ['ritual', ['Checks']],
      ['board', ['Moves']],
    ] as const) {
      await openPuzzle(page, pattern);
      await expect(
        page.locator('.puzzle-metrics').getByRole('term'),
      ).toHaveText([...terms]);
      const clock = await box(page.getByRole('button', { name: /^Pause/ }));
      expect(clock.height).toBeGreaterThanOrEqual(44);
      expect(clock.width).toBeGreaterThanOrEqual(44);
      expect((clock.left + clock.right) / 2).toBeCloseTo(PHONE.width / 2, 0);
      const metrics = await box(page.locator('.puzzle-metrics'));
      expect(metrics.height).toBeLessThan(50);
    }
    // A case has only the clock, in the top row, and shows its checks on the
    // button that checks.
    await openPuzzle(page, 'grid');
    await expect(page.locator('.puzzle-metrics').getByRole('term')).toHaveCount(
      0,
    );
    const clock = await box(page.getByRole('button', { name: /^Pause/ }));
    expect(clock.height).toBeGreaterThanOrEqual(44);
    expect(clock.bottom).toBeLessThanOrEqual(
      (await box(page.locator('.case-street'))).top,
    );
  });
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('wide boards keep the full width with the counts and the clock above them', async ({
    page,
  }) => {
    for (const pattern of ['lab', 'grid', 'ritual'] as const) {
      await openPuzzle(page, pattern);
      await expect(
        page.getByRole('region', { name: 'How to play' }),
      ).toBeVisible();
      const counts = await box(page.locator('.puzzle-metrics'));
      const board = await box(page.locator('.puzzle-board'));
      expect(counts.bottom, pattern).toBeLessThanOrEqual(board.top);
      expect(counts.bottom, pattern).toBeLessThan(DESKTOP.height / 2);
    }
    // The laboratory keeps its landscape shelves, whole on the first screen.
    await openPuzzle(page, 'lab', 'browser-1', 6);
    const shelves = await box(page.locator('.lab-shelves'));
    expect(shelves.width).toBeGreaterThan(shelves.height);
    expect(shelves.bottom).toBeLessThanOrEqual(DESKTOP.height);
  });
});

for (const width of [320, 390, 1280])
  test('solved card fits at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const { solvePuzzle } = await import('./puzzles');
    await openPuzzle(page, 'board', 'browser-1');
    await solvePuzzle(page, 'board', 'browser-1');
    const card = page.locator('.puzzle-solved');
    await expect(card.locator('.score-total')).toBeVisible();
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    for (const button of await card.getByRole('button').all())
      await button.click({ trial: true });
  });
