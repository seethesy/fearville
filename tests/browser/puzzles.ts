// Shared steps for the Puzzle Room specs (epic-puzzle-room, FEAR-49..54).
import { expect, type Locator, type Page } from '@playwright/test';

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1440, height: 900 };

export type PuzzlePattern = 'board' | 'lab' | 'grid' | 'ritual';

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

/**
 * Open a Puzzle Room puzzle from its replay URL (the same seed always gives
 * the same puzzle) and wait until FEAR-32 has brought its heading to the top.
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
  await expect(
    page.getByRole('button', { name: 'Reveal a hint' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.puzzle-play-heading')
        .evaluate((el) => Math.round(el.getBoundingClientRect().top)),
    )
    .toBeLessThan(40);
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
