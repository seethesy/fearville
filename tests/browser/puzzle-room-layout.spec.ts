// FEAR-50: the Puzzle Room player puts the puzzle first on phones and keeps
// Undo, Reset and Hint above the fixed bottom navigation.
import { expect, test } from '@playwright/test';
import { box, DESKTOP, openPuzzle, PHONE, type PuzzlePattern } from './puzzles';

const PATTERNS: PuzzlePattern[] = ['board', 'lab', 'grid', 'ritual'];

test.describe('phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  for (const pattern of PATTERNS)
    test(`${pattern}: tools sit above the bottom navigation on the first screen`, async ({
      page,
    }) => {
      await openPuzzle(page, pattern);
      const nav = await box(page.locator('.hub-nav'));
      for (const name of ['Undo', 'Reset puzzle', 'Reveal a hint']) {
        const tool = await box(page.getByRole('button', { name, exact: true }));
        expect(tool.top, name).toBeGreaterThanOrEqual(0);
        expect(tool.bottom, name).toBeLessThanOrEqual(nav.top);
      }
      await page.getByRole('button', { name: 'Reveal a hint' }).click();
      await expect(page.locator('.puzzle-hint')).toBeVisible();
      // Scrolled further down, the toolbar still clears the navigation.
      await page.mouse.wheel(0, 400);
      await expect
        .poll(async () => {
          const tools = await box(page.locator('.puzzle-tools'));
          return tools.bottom <= nav.top && tools.top >= 0;
        })
        .toBe(true);
    });

  test('the board and the first shelf are fully visible after Start', async ({
    page,
  }) => {
    await openPuzzle(page, 'board');
    const board = await box(page.locator('.escape-frame'));
    const tools = await box(page.locator('.puzzle-tools'));
    expect(board.top).toBeGreaterThanOrEqual(0);
    expect(board.bottom).toBeLessThanOrEqual(tools.top);
    // Collapsed rules leave at most about 160px above the board.
    await page.reload();
    await openPuzzle(page, 'board');
    await expect(
      page.getByRole('button', { name: 'How to play' }),
    ).toHaveAttribute('aria-expanded', 'false');
    const heading = await box(page.locator('.puzzle-play-heading'));
    const surface = await box(page.locator('.escape-frame'));
    expect(surface.top - heading.top).toBeLessThanOrEqual(170);

    await openPuzzle(page, 'lab');
    const vial = await box(page.locator('.vial').first());
    const labTools = await box(page.locator('.puzzle-tools'));
    expect(vial.top).toBeGreaterThanOrEqual(0);
    expect(vial.bottom).toBeLessThanOrEqual(labTools.top);
  });

  test('rules collapse after the first view and the metrics stay labelled', async ({
    page,
  }) => {
    await openPuzzle(page, 'grid');
    const toggle = page.getByRole('button', { name: 'How to play' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(
      page.getByText(/Use every character and activity/),
    ).toBeVisible();
    await page.reload();
    await openPuzzle(page, 'grid');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(
      page.getByText(/Use every character and activity/),
    ).toBeHidden();
    await toggle.click();
    await expect(
      page.getByText(/Use every character and activity/),
    ).toBeVisible();
    for (const term of ['Changes', 'Checks', 'Hints', 'Placed'])
      await expect(
        page.getByRole('term').filter({ hasText: term }),
      ).toBeVisible();
    const metrics = await box(page.locator('.puzzle-metrics'));
    expect(metrics.height).toBeLessThan(60);
  });

  test('Copy replay link copies the replay URL', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPuzzle(page, 'board');
    await page.getByRole('button', { name: 'Copy replay link' }).click();
    await expect(page.getByText(/Replay link copied/)).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(page.url());
    expect(new URL(copied).searchParams.get('seed')).toBe('browser-1');
  });
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP, reducedMotion: 'reduce' });

  test('heading, seed line and rules show as before', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPuzzle(page, 'board');
    await expect(
      page.getByText('Seed browser-1 · Edition', { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'How to play' }),
    ).toBeHidden();
    await expect(
      page.getByText(/Clear a path for the red carriage/),
    ).toBeVisible();
    const copy = page.getByRole('button', { name: 'Copy replay link' });
    await expect(copy).toContainText('Copy replay link');
    await copy.click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      page.url(),
    );
    // The toolbar is not sticky on desktop: it follows the board.
    const board = await box(page.locator('.escape-frame'));
    const tools = await box(page.locator('.puzzle-tools'));
    expect(tools.top).toBeGreaterThan(board.bottom);
  });
});
