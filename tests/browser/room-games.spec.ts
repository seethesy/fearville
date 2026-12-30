// Lost Souls and Seal of Warding as a player meets them: chosen in the Puzzle
// Room, opened from a link, scored by accuracy, and their campaigns.
import { expect, test, type Page } from '@playwright/test';
import { SEAL_STAGES } from '../../lib/puzzles/seal/stages.ts';
import { SOULS_STAGES } from '../../lib/puzzles/souls/stages.ts';
import { box, levelSlider, ownRateLimit, PHONE, playButton } from './puzzles';
import { expectNoSidewaysScroll, skipTutorials, withSwitches } from './support';

test.use({ viewport: PHONE, reducedMotion: 'reduce' });
withSwitches({ 'puzzle.souls': 'on', 'puzzle.seal': 'on' });

/** A square of Lost Souls or a stone of Seal of Warding, "x:y". */
const square = (page: Page, game: 'souls' | 'seal', at: string) => {
  const board = page.locator('.puzzle-board');
  if (game === 'seal') return board.locator(`[data-cell="${at}"]`);
  const [column, row] = at.split(':').map((n) => Number(n) + 1);
  return board.getByRole('button', {
    name: new RegExp(`, column ${column}, row ${row}$`),
  });
};
/** One path or one ward, drawn without lifting the finger. */
async function drawThrough(
  page: Page,
  game: 'souls' | 'seal',
  cells: readonly string[],
) {
  await cells.reduce(async (before, at, i) => {
    await before;
    const { left, top, width, height } = await box(square(page, game, at));
    await page.mouse.move(left + width / 2, top + height / 2, { steps: 4 });
    if (!i) await page.mouse.down();
  }, Promise.resolve());
  await page.mouse.up();
}
const GAMES = [
  [
    'souls',
    'Lost Souls',
    'Incorrect Paths',
    'The souls are at rest',
    SOULS_STAGES,
  ],
  [
    'seal',
    'Seal of Warding',
    'Incorrect Wards',
    'The barrier holds',
    SEAL_STAGES,
  ],
] as const;

for (const [game, name, mistakes, ending, stages] of GAMES) {
  test(`${name}: its first campaign level is solved without a mistake and opens the second`, async ({
    page,
  }) => {
    await skipTutorials(page);
    await ownRateLimit(page);
    await page.goto(`/puzzles?campaign=${game}&stage=2`);
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await page.goto(`/puzzles?campaign=${game}&stage=1`);
    await expect(page.locator('.puzzle-level')).toHaveText('Level 1');
    await expectNoSidewaysScroll(page);
    for (const part of stages[0].answer) await drawThrough(page, game, part);
    const solved = page.getByRole('region', { name: ending });
    await expect(solved).toBeVisible();
    await expect(solved.getByText(`${mistakes} · 0`)).toBeVisible();
    await expect(solved.getByText('50,000', { exact: true })).toBeVisible();
    await expect(solved.getByText(/^Score \d+, 3 of 3 stars$/)).toBeAttached();
    await solved.getByRole('button', { name: 'Next level' }).click();
    await expect(page.locator('.puzzle-level')).toHaveText('Level 2');
  });

  test(`${name}: chosen in the Puzzle Room, it plays its four levels and keeps the rest locked`, async ({
    page,
  }) => {
    await skipTutorials(page);
    await ownRateLimit(page);
    await page.goto('/puzzles');
    await page.getByRole('button', { name }).click();
    const slider = levelSlider(page);
    await slider.focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveValue('4');
    await playButton(page).click();
    await expect(page.locator('.puzzle-level')).toHaveText('Level 4');
    await expect(page.locator('.puzzle-board button').first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.goto(`/puzzles?pattern=${game}&level=5&seed=browser-1`);
    await expect(page.locator('.puzzle-unopened')).toContainText('no level 5');
  });
}
