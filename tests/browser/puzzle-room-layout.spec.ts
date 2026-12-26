// The Puzzle Room's playing screen puts the puzzle first on phones: its own
// top row, compact metrics, the board, and Undo, Reset and Hint as a row on
// the bottom edge that stays there while a long puzzle scrolls.
import { expect, test } from '@playwright/test';
import { box, DESKTOP, openPuzzle, PHONE, type PuzzlePattern } from './puzzles';
import { withSwitches } from './support';

withSwitches({ 'rite.ritual': 'on' });

const PATTERNS: PuzzlePattern[] = ['board', 'lab', 'grid', 'ritual'];

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  for (const pattern of PATTERNS)
    test(`${pattern}: the tools stay on the bottom edge while the page scrolls`, async ({
      page,
    }) => {
      await openPuzzle(page, pattern);
      for (const name of ['Undo', 'Reset', 'Hint']) {
        const tool = await box(page.getByRole('button', { name, exact: true }));
        expect(tool.top, name).toBeGreaterThanOrEqual(PHONE.height / 2);
        expect(tool.bottom, name).toBeLessThanOrEqual(PHONE.height);
      }
      await page.getByRole('button', { name: 'Hint', exact: true }).click();
      const hint = page.locator('.puzzle-hint');
      await expect(hint).toBeVisible();
      // The hint shows above the tools, not under them.
      const tools = await box(page.locator('.puzzle-tools'));
      expect((await box(hint)).bottom).toBeLessThanOrEqual(tools.top);
      // Scrolled further down, the toolbar stays on screen. The Sphinx's
      // clues and the Ritual's sections run past the first screen.
      const scrolls = await page.evaluate(
        () => document.scrollingElement!.scrollHeight > window.innerHeight + 1,
      );
      if (pattern === 'grid' || pattern === 'ritual')
        expect(scrolls).toBe(true);
      await page.mouse.wheel(0, 400);
      if (scrolls)
        await expect
          .poll(() => page.evaluate(() => window.scrollY))
          .toBeGreaterThan(0);
      await expect
        .poll(async () => {
          const now = await box(page.locator('.puzzle-tools'));
          return now.bottom <= PHONE.height && now.top >= 0;
        })
        .toBe(true);
    });

  test('the metrics form one labelled row', async ({ page }) => {
    await openPuzzle(page, 'grid');
    for (const term of ['Changes', 'Checks', 'Hints', 'Placed'])
      await expect(
        page.getByRole('term').filter({ hasText: term }),
      ).toBeVisible();
    const metrics = await box(page.locator('.puzzle-metrics'));
    expect(metrics.height).toBeLessThan(40);
    await openPuzzle(page, 'board');
    for (const term of ['Moves', 'Best possible', 'Hints'])
      await expect(
        page.getByRole('term').filter({ hasText: term }),
      ).toBeVisible();
  });
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('wide boards keep the full width with the tools above them', async ({
    page,
  }) => {
    for (const pattern of ['lab', 'grid', 'ritual'] as const) {
      await openPuzzle(page, pattern);
      await expect(
        page.getByRole('region', { name: 'How to play' }),
      ).toBeVisible();
      const tools = await box(page.locator('.puzzle-tools'));
      const board = await box(page.locator('.puzzle-board'));
      expect(tools.bottom, pattern).toBeLessThanOrEqual(board.top);
      expect(tools.bottom, pattern).toBeLessThan(DESKTOP.height / 2);
    }
    // The laboratory keeps its landscape shelves, whole on the first screen.
    await openPuzzle(page, 'lab', 'browser-1', 'hard');
    const shelves = await box(page.locator('.lab-shelves'));
    expect(shelves.width).toBeGreaterThan(shelves.height);
    expect(shelves.bottom).toBeLessThanOrEqual(DESKTOP.height);
  });
});
