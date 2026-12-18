// Shared steps for the Puzzle Room specs.
import { expect, type Locator, type Page } from '@playwright/test';

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1440, height: 900 };

export type PuzzlePattern = 'board' | 'lab' | 'grid' | 'ritual';

/** Each puzzle's name: its card on the choosing screen and its `h1` in play. */
export const PUZZLE_NAMES: Record<PuzzlePattern, string> = {
  board: 'Escape Fearville',
  grid: 'The Sphinx’s Riddles',
  ritual: 'Ritual of Divination',
  lab: 'Alchemist’s Laboratory',
};

/**
 * `/api/puzzles` allows 20 generations a minute per client address
 * (`limited` reads `cf-connecting-ip`, which only Cloudflare sets in
 * production). The specs open far more puzzles than that, so each page
 * presents its own address to the local test server.
 */
export async function ownRateLimit(page: Page) {
  await page.context().setExtraHTTPHeaders({
    'cf-connecting-ip': `puzzle-spec-${Math.random().toString(36).slice(2)}`,
  });
}

/** The playing screen's heading and tools, once its puzzle has loaded. */
export async function expectPlaying(page: Page, pattern: PuzzlePattern) {
  await expect(
    page.getByRole('heading', { level: 1, name: PUZZLE_NAMES[pattern] }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toBeVisible();
}

/**
 * Open a Puzzle Room puzzle from its replay URL (the same seed always gives
 * the same puzzle): the playing screen opens on it.
 */
export async function openPuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed = 'browser-1',
  difficulty = 'easy',
) {
  await ownRateLimit(page);
  await page.goto(
    `/puzzles?pattern=${pattern}&difficulty=${difficulty}&seed=${seed}`,
  );
  await expectPlaying(page, pattern);
}

/** Tap a puzzle's card on the choosing screen; its playing screen opens. */
export async function startFromCard(page: Page, pattern: PuzzlePattern) {
  await page
    .getByRole('button', { name: new RegExp('^' + PUZZLE_NAMES[pattern]) })
    .click();
  await expectPlaying(page, pattern);
}

/** The element's box in viewport coordinates. */
export async function box(locator: Locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      width: r.width,
      height: r.height,
    };
  });
}

/** The metric value shown next to a label in the player's metrics row. */
export function metric(page: Page, label: string) {
  return page
    .locator('.puzzle-metrics > div')
    .filter({
      has: page.getByRole('term').filter({ hasText: new RegExp(`^${label}$`) }),
    })
    .getByRole('definition');
}
