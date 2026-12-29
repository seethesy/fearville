// Alchemist's Laboratory: the largest board shows whole on a phone's screen
// with the tools, its vials are large enough to tap, a selected vial lifts
// off the shelf, a pour is told to a screen reader, and a vial full of one liquid is
// locked.
import { expect, test } from '@playwright/test';
import { pour, solveLab, vialLocked } from '../../lib/rite/lab.ts';
import type { Vial } from '../../lib/rite/types.ts';
import {
  box,
  DESKTOP,
  expectToldOnly,
  metric,
  nextPour,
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
      const pair = illegalPour(await readShelves(page))!;
      await page.locator('.lab-shelves .vial').nth(pair.from).click();
      await page.locator('.lab-shelves .vial').nth(pair.to).click();
      await expect(page.locator('.puzzle-feedback')).toBeVisible();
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

    test('selection lifts the vial, and a pour is counted and told', async ({
      page,
    }) => {
      if (motion !== 'reduce') await motionOn(page);
      await openPuzzle(page, 'lab', 'browser-1', 6);
      const shelf = page.locator('.lab-shelves .vial');
      if (viewport === PHONE)
        for (const vial of await shelf.all()) {
          const b = await box(vial);
          expect(b.width).toBeGreaterThanOrEqual(44);
          expect(b.height).toBeGreaterThanOrEqual(44);
        }
      const { from, to } = await nextPour(page);
      const source = shelf.nth(from);
      const resting = await box(source);
      await source.click();
      await expect(source).toHaveAttribute('aria-pressed', 'true');
      // Visible on the shelf itself, not only in the text line.
      await expect
        .poll(async () => (await box(source)).top)
        .toBeLessThan(resting.top - 4);

      await shelf.nth(to).click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      // The shelves show the pour; only a screen reader gets it in words.
      await expectToldOnly(
        page,
        new RegExp(`^Poured vial ${from + 1} into vial ${to + 1}\\.`),
      );
      await expect(page.locator('.puzzle-selection')).toHaveText(
        'Choose a vial to begin a pour.',
      );
    });

    test('an impossible pour keeps its message and is not a move', async ({
      page,
    }) => {
      await openPuzzle(page, 'lab', 'browser-1', 6);
      const pair = illegalPour(await readShelves(page));
      expect(pair, 'an illegal pour on the opening shelves').toBeTruthy();
      const shelf = page.locator('.lab-shelves .vial');
      await shelf.nth(pair!.from).click();
      await shelf.nth(pair!.to).click();
      await expect(page.getByText(/That pour is not possible/)).toBeVisible();
      await expect(metric(page, 'Moves')).toHaveText('0');
      const { from, to } = await nextPour(page);
      const before = await readShelves(page);
      await shelf.nth(from).click();
      await shelf.nth(to).click();
      await expect(metric(page, 'Moves')).toHaveText('1');
      await page.getByRole('button', { name: 'Undo' }).click();
      expect(await readShelves(page)).toEqual(before);
    });

    test('a pour that fills a vial locks it: it cannot be picked, and Undo unlocks it', async ({
      page,
    }) => {
      await openPuzzle(page, 'lab', 'browser-1', 2);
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
      await expectToldOnly(
        page,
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
      await expect(metric(page, 'Moves')).toHaveText(String(moves + 2));
    });
  });
