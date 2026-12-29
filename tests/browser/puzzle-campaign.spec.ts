// The Campaign tab: the map of ten levels, the first solved and the second
// begun, at the smallest phone, a phone and a computer.
import { expect, test, type Page } from '@playwright/test';
import { solveBoard, slide } from '../../lib/rite/board.ts';
import type { Block } from '../../lib/rite/types.ts';
import {
  box,
  DESKTOP,
  escapeBlock,
  metric,
  PHONE,
  pressSlide,
  readEscape,
} from './puzzles';
import { expectNoSidewaysScroll, skipTutorials, withSwitches } from './support';

const campaign = (page: Page) =>
  page.getByRole('button', { name: 'Campaign', exact: true });
const level = (page: Page, number: number, state: string) =>
  page.getByRole('button', { name: `Level ${number}, ${state}`, exact: true });
const levels = (page: Page) => page.locator('.campaign-level');

async function openCampaign(page: Page) {
  await skipTutorials(page);
  await page.goto('/puzzles');
  await campaign(page).click();
  await expect(level(page, 1, 'play')).toBeVisible();
}

for (const [name, viewport] of [
  ['small phone', { width: 320, height: 640 }],
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({ viewport, reducedMotion: 'reduce' });

    test('level 1 is solved, and Next level starts level 2', async ({
      page,
    }) => {
      const sizes = new Map<string, number>();
      page.on('response', async (response) => {
        const { pathname } = new URL(response.url());
        if (pathname.startsWith('/puzzle-room/campaign/'))
          sizes.set(pathname, (await response.body()).length);
      });
      await openCampaign(page);
      await expect(levels(page)).toHaveCount(10);
      for (let i = 2; i <= 10; i++)
        await expect(level(page, i, 'locked')).toBeDisabled();
      // The level to play is on the screen, clear of the bar.
      await expect(level(page, 1, 'play')).toBeInViewport({ ratio: 1 });
      const targets = await Promise.all((await levels(page).all()).map(box));
      targets.forEach((a, i) => {
        expect(a.width).toBeGreaterThanOrEqual(44);
        expect(a.height).toBeGreaterThanOrEqual(44);
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(viewport.width);
        for (const b of targets.slice(i + 1))
          expect(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
          ).toBe(true);
      });
      await expectNoSidewaysScroll(page);
      await expect.poll(() => sizes.size).toBeGreaterThanOrEqual(14);
      const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
      expect(total).toBeLessThanOrEqual(250 * 1024);

      await level(page, 1, 'play').click();
      await expect(page.locator('.puzzle-level')).toHaveText('Level 1');
      await expect(page).toHaveURL(/\?campaign=board&stage=1$/);
      let blocks: Block[] = (await readEscape(page)).blocks;
      const size = 5;
      for (const step of solveBoard(blocks, 200_000, Infinity, size)!) {
        await pressSlide(page, blocks, step);
        blocks = slide(blocks, step, size)!;
      }
      const solved = page.getByRole('region', { name: 'Solved' });
      await expect(solved).toBeVisible();
      await expect(
        solved.getByText(/^Score \d+, [123] of 3 stars$/),
      ).toBeAttached();
      await expect(solved.getByRole('button', { name: 'Share' })).toHaveCount(
        1,
      );
      await solved.getByRole('button', { name: 'Next level' }).click();
      await expect(page.locator('.puzzle-level')).toHaveText('Level 2');
      await expect(metric(page, 'Moves')).toHaveText('0');
      await expect(escapeBlock(page, 'key')).toBeVisible();

      await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
      await expect(campaign(page)).toHaveAttribute('aria-pressed', 'true');
      await expect(level(page, 1, 'solved')).toBeEnabled();
      await expect(
        level(page, 1, 'solved').locator('.star[data-won]').first(),
      ).toBeVisible();
      await expect(level(page, 1, 'solved')).toHaveAccessibleDescription(
        /^[123] of 3 stars$/,
      );
      await expect(level(page, 2, 'play')).toBeFocused();
      await expect(level(page, 3, 'locked')).toBeDisabled();
      // The other game has a campaign of its own, from its first level.
      await page
        .getByRole('button', { name: /^Escape Fearville.*change to/ })
        .click();
      await expect(
        page.getByRole('button', { name: /^Alchemist’s Laboratory.*change/ }),
      ).toBeVisible();
      await expect(level(page, 1, 'play')).toBeVisible();
    });
  });

test('every game with a campaign has its turn on the map, and a case opens from it', async ({
  page,
}) => {
  await openCampaign(page);
  for (const [from, to] of [
    ['Escape Fearville', 'Alchemist’s Laboratory'],
    ['Alchemist’s Laboratory', 'Crack the Case'],
  ])
    await page
      .getByRole('button', { name: new RegExp(`^${from}.*change to ${to}`) })
      .click();
  await expect(levels(page)).toHaveCount(10);
  await level(page, 1, 'play').click();
  await expect(page).toHaveURL(/\?campaign=grid&stage=1$/);
  await expect(page.locator('.case-place[data-place]')).toHaveCount(3);
});

test('a locked level opened by its address is refused', async ({ page }) => {
  await skipTutorials(page);
  await page.goto('/puzzles?campaign=lab&stage=4');
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await expect(page.locator('.puzzle-player')).toHaveCount(0);
});

test.describe('with a game switched off', () => {
  withSwitches({ 'rite.board': 'off', 'rite.grid': 'off' });
  test('only the game that is left has a campaign', async ({ page }) => {
    await openCampaign(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Alchemist’s Laboratory' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /change to/ })).toHaveCount(
      0,
    );
  });
});
