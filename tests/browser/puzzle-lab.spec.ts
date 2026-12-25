// Alchemist's Laboratory: the largest board shows whole on a phone's screen
// with the tools, its vials are large enough to tap,
// a selected vial lifts off the shelf, a pour marks the receiving vial, and a
// vial full of one liquid is locked.
import { expect, test, type Page } from '@playwright/test';
import { pour, solveLab, vialLocked } from '../../lib/rite/lab.ts';
import type { Vial } from '../../lib/rite/types.ts';
import {
  box,
  DESKTOP,
  metric,
  openLabBoard,
  openPuzzle,
  PHONE,
  readShelves,
} from './puzzles';
import { expectNoSidewaysScroll, motionOn } from './support';

/** A pour that `pour` (lib/rite/lab.ts) refuses, from a vial that can be picked. */
function illegalPour(vials: Vial[]) {
  for (const [from, source] of vials.entries())
    for (const [to, dest] of vials.entries())
      if (
        from !== to &&
        source.layers.length &&
        dest.layers.length &&
        !vialLocked(source) &&
        !pour(vials, { from: source.id, to: dest.id })
      )
        return { from, to };
  return null;
}

const layers = (vials: Vial[]) => vials.map((vial) => vial.layers);

/** The hint names the next legal pour: "Pour vial A into vial B." */
async function hintedPour(page: Page) {
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  const hint = (await page.locator('.puzzle-hint').textContent()) ?? '';
  const m = /Pour vial (\d+) into vial (\d+)/.exec(hint);
  expect(m, hint).toBeTruthy();
  return { from: Number(m![1]) - 1, to: Number(m![2]) - 1 };
}

/** Ten liquids of six units in twelve vials, the most a board can hold. */
const LARGEST = [
  ...'jfajcg jfgaii gihedc dhjeei bjcbcj hdfhbf'.split(' '),
  ...'bidaeh daecdh fbeafc ggigab'.split(' '),
  '',
  '',
];

for (const viewport of [PHONE, { width: 320, height: 640 }])
  test.describe(`${viewport.width}px wide`, () => {
    test.use({ viewport, hasTouch: true });

    test('the largest board shows whole with its tools, and every vial has its own target', async ({
      page,
    }) => {
      await openLabBoard(page, LARGEST, 6);
      await expectNoSidewaysScroll(page);
      const tools = await box(page.locator('.puzzle-tools'));
      expect(tools.bottom).toBeLessThanOrEqual(viewport.height);
      const shelves = await box(page.locator('.lab-shelves'));
      expect(shelves.bottom).toBeLessThanOrEqual(tools.top);
      const vials = await Promise.all(
        (await page.locator('.lab-shelves .vial').all()).map(box),
      );
      expect(vials).toHaveLength(12);
      vials.forEach((a, i) => {
        expect(a.width).toBeGreaterThanOrEqual(44);
        expect(a.height).toBeGreaterThanOrEqual(44);
        expect(a.top).toBeGreaterThanOrEqual(shelves.top);
        expect(a.bottom).toBeLessThanOrEqual(shelves.bottom);
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(viewport.width);
        for (const b of vials.slice(i + 1))
          expect(
            a.right <= b.left || a.bottom <= b.top || b.bottom <= a.top,
          ).toBe(true);
      });
      // A notice covers the line under the shelves and moves nothing.
      await page.getByRole('button', { name: 'Hint', exact: true }).click();
      await expect(page.locator('.puzzle-hint')).toContainText(/Pour vial \d+/);
      expect(await box(page.locator('.lab-shelves'))).toEqual(shelves);
    });
  });

for (const [name, viewport, motion] of [
  ['phone', PHONE, 'no-preference'],
  ['phone, reduced motion', PHONE, 'reduce'],
  ['desktop', DESKTOP, 'no-preference'],
] as const)
  test.describe(name, () => {
    test.use({ viewport, hasTouch: viewport === PHONE, reducedMotion: motion });

    test('selection lifts the vial and a pour marks the receiver', async ({
      page,
    }) => {
      if (motion !== 'reduce') await motionOn(page);
      await openPuzzle(page, 'lab', 'browser-1', 'hard');
      const shelf = page.locator('.lab-shelves .vial');
      if (viewport === PHONE)
        for (const vial of await shelf.all()) {
          const b = await box(vial);
          expect(b.width).toBeGreaterThanOrEqual(44);
          expect(b.height).toBeGreaterThanOrEqual(44);
        }
      const { from, to } = await hintedPour(page);
      const source = shelf.nth(from);
      const resting = await box(source);
      await source.click();
      await expect(source).toHaveAttribute('aria-pressed', 'true');
      // Visible on the shelf itself, not only in the text line.
      await expect
        .poll(async () => (await box(source)).top)
        .toBeLessThan(resting.top - 4);

      // Time the mark in the page itself, so a slow runner cannot skew it.
      await page.evaluate(() => {
        const times: number[] = [];
        (window as unknown as { pourTimes: number[] }).pourTimes = times;
        new MutationObserver(() => {
          const shown = !!document.querySelector('.vial-pour');
          if (shown !== (times.length % 2 === 1)) times.push(performance.now());
        }).observe(document.body, { childList: true, subtree: true });
      });
      await shelf.nth(to).click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      const mark = shelf.nth(to).locator('.vial-pour');
      await expect(mark).toHaveCount(1);
      expect(
        await mark.evaluate((el) => getComputedStyle(el).animationName),
      ).toBe(motion === 'reduce' ? 'none' : 'vial-pour');
      // Marked for at least 300ms, then cleared.
      await expect(mark).toHaveCount(0, { timeout: 3000 });
      const times = await page.evaluate(
        () => (window as unknown as { pourTimes: number[] }).pourTimes,
      );
      expect(times).toHaveLength(2);
      expect(times[1] - times[0]).toBeGreaterThanOrEqual(300);
      await expect(
        page.getByText(`Poured vial ${from + 1} into vial ${to + 1}.`),
      ).toBeVisible();
    });

    test('an impossible pour keeps its message and is not a move', async ({
      page,
    }) => {
      await openPuzzle(page, 'lab', 'browser-1', 'hard');
      const pair = illegalPour(await readShelves(page));
      expect(pair, 'an illegal pour on the opening shelves').toBeTruthy();
      const shelf = page.locator('.lab-shelves .vial');
      await shelf.nth(pair!.from).click();
      await shelf.nth(pair!.to).click();
      await expect(page.getByText(/That pour is not possible/)).toBeVisible();
      await expect(metric(page, 'Moves')).toHaveText('0');
      await expect(page.locator('.vial-pour')).toHaveCount(0);
      // Undo, the hint and par still work as before.
      const { from, to } = await hintedPour(page);
      const before = await readShelves(page);
      await shelf.nth(from).click();
      await shelf.nth(to).click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      await expect(metric(page, 'Best possible')).not.toHaveText('');
      await page.getByRole('button', { name: 'Undo' }).click();
      expect(await readShelves(page)).toEqual(before);
    });

    test('a pour that fills a vial locks it: it cannot be picked, and Undo unlocks it', async ({
      page,
    }) => {
      await openPuzzle(page, 'lab', 'browser-1', 'easy');
      const shelf = page.locator('.lab-shelves .vial');
      const status = page.locator('.puzzle-selection');
      // Follow a shortest solution until a pour locks a vial.
      let vials: Vial[] = await readShelves(page);
      let moves = 0;
      let locked = -1;
      for (const step of solveLab(vials)!) {
        const next = pour(vials, step)!;
        locked = next.findIndex(
          (vial, i) => vialLocked(vial) && !vialLocked(vials[i]),
        );
        await page.locator(`[data-vial="${step.from}"]`).click();
        await page.locator(`[data-vial="${step.to}"]`).click();
        await expect(metric(page, 'Moves')).toHaveText(String(++moves));
        if (locked >= 0) break;
        vials = next;
      }
      const vial = shelf.nth(locked);
      await expect(vial).toHaveAccessibleName(/; full and locked$/);
      await expect(status).toHaveText(
        new RegExp(
          `into vial ${locked + 1}\\. Vial ${locked + 1} is full of .+ and locked\\.$`,
        ),
      );

      const refusal = page.getByText(/That vial is full of one liquid/);
      await vial.click();
      await expect(refusal).toBeVisible();
      await expect(vial).toHaveAttribute('aria-pressed', 'false');
      await expect(status).toHaveText('Choose a vial to begin a pour.');

      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(refusal).toHaveCount(0);
      await expect(vial).toHaveAccessibleName(/; room for \d+ (more )?units?$/);
      await expect(status).not.toContainText('locked');
      expect(layers(await readShelves(page))).toEqual(layers(vials));

      const step = solveLab(vials)![0];
      await page.locator(`[data-vial="${step.from}"]`).click();
      await page.locator(`[data-vial="${step.to}"]`).click();
      await expect(vial).toHaveAccessibleName(/; full and locked$/);
      for (const key of ['Enter', 'Space']) {
        await vial.press(key);
        await expect(vial).toBeFocused();
        await expect(vial).toHaveAttribute('aria-pressed', 'false');
        await expect(refusal).toBeVisible();
      }
      await expect(metric(page, 'Moves')).toHaveText(String(moves + 1));
    });
  });
