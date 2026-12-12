// FEAR-54: Alchemist's Laboratory vials are large enough to tap on phones,
// a selected vial lifts off the shelf, and a pour marks the receiving vial.
import { expect, test, type Page } from '@playwright/test';
import { box, DESKTOP, metric, openPuzzle, PHONE } from './puzzles';

const COLORS = [
  'green',
  'red',
  'blue',
  'purple',
  'yellow',
  'teal',
  'pink',
  'ink',
  'orange',
  'silver',
];

/** Each vial's layers, bottom first, read from its label (surfaces.tsx). */
async function readShelves(page: Page) {
  const labels = await page
    .locator('.lab-shelves .vial')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''));
  return labels.map((label) => {
    const body = label.split(': ').slice(1).join(': ');
    return body === 'empty'
      ? []
      : body.split(', ').map((layer) => COLORS.indexOf(layer.split(' ')[0]));
  });
}

/** A pour that `pour` (lib/rite/lab.ts) refuses: onto a different top or a full vial. */
function illegalPour(shelves: number[][]) {
  for (const [from, source] of shelves.entries())
    for (const [to, dest] of shelves.entries())
      if (
        from !== to &&
        source.length &&
        dest.length &&
        (dest.length >= 4 || dest.at(-1) !== source.at(-1))
      )
        return { from, to };
  return null;
}

/** The hint names the next legal pour: "Pour vial A into vial B." */
async function hintedPour(page: Page) {
  await page.getByRole('button', { name: 'Reveal a hint' }).click();
  const hint = (await page.locator('.puzzle-hint').textContent()) ?? '';
  const m = /Pour vial (\d+) into vial (\d+)/.exec(hint);
  expect(m, hint).toBeTruthy();
  return { from: Number(m![1]) - 1, to: Number(m![2]) - 1 };
}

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
      // AC2: visible on the shelf itself, not only in the text line.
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
      // AC3: marked for at least 300ms, then cleared.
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
      await expect(metric(page, 'Optimal moves')).not.toHaveText('');
      await page.getByRole('button', { name: 'Undo' }).click();
      expect(await readShelves(page)).toEqual(before);
    });
  });
