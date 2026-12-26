// Escape Fearville's ending (components/rite/escape-ending.tsx): once the
// block that cleared the way has landed, the board's centre glows, the harp
// starts and the carriage runs off the screen while three ripples light the
// frame step by step; then the result shows over a frame that stays lit.
import { expect, test, type Page } from '@playwright/test';
import { ENDING, ESCAPE_LANDING } from '../../lib/rite/escape-ending.ts';
import type { StandalonePuzzle } from '../../lib/rite/puzzle.ts';
import type { Block, BoardSize } from '../../lib/rite/types.ts';
import { box, DESKTOP, metric, openPuzzle, PHONE } from './puzzles';
import { controlTime, expectNoSidewaysScroll, motionOn } from './support';

/** The harp's last chime, from its start. */
const LAST_CHIME = 910;

/** Serve a board that one press of Arrow Down on block `a` solves. */
async function oneMoveLeft(page: Page, size: BoardSize) {
  const row = size === 7 ? 3 : 2;
  const blocks: Block[] = [
    {
      id: 'key',
      kind: 'carriage',
      x: 0,
      y: row,
      len: 2,
      horiz: true,
      key: true,
    },
    { id: 'a', kind: 'wood', x: size - 1, y: row, len: 2, horiz: false },
    { id: 'b', kind: 'crates', x: 1, y: 0, len: 2, horiz: true },
  ];
  await page.route('**/api/puzzles', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    const reply = (await response.json()) as { puzzle: StandalonePuzzle };
    reply.puzzle.board = { ...reply.puzzle.board!, blocks, size, par: 1 };
    await route.fulfill({ response, json: reply });
  });
}

/** Open the board with its time stopped: only `at` moves it from here. */
async function open(page: Page, size: BoardSize = 6) {
  await controlTime(page);
  await motionOn(page);
  await oneMoveLeft(page, size);
  await openPuzzle(page, 'board');
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
}
const frame = (page: Page) => page.locator('.escape-frame');
const result = (page: Page) => page.getByRole('region', { name: 'Solved' });
/** Make the solving move and let its block land: the scene starts. */
async function solve(page: Page) {
  await page.locator('.escape-board [data-glide="a"]').press('ArrowDown');
  await expect(frame(page)).toHaveAttribute('data-ending', 'landing');
  await page.clock.runFor(ESCAPE_LANDING);
  await expect(frame(page)).toHaveAttribute('data-ending', 'playing');
}
/** Show the scene exactly `ms` after it started, `before` being the last. */
async function at(page: Page, ms: number, before = 0) {
  if (ms > before) await page.clock.runFor(ms - before);
  await page.evaluate((now) => {
    for (const animation of document.getAnimations()) {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      if (!target?.closest('.escape-ending, .escape-frame')) continue;
      animation.pause();
      animation.currentTime = now;
    }
  }, ms);
}
/** How bright the frame looks in the middle of its left side, 0 to 255. */
async function brightness(page: Page) {
  const area = await box(frame(page));
  const picture = await page.screenshot({
    clip: {
      x: area.left + area.width * 0.031 - 5,
      y: area.top + area.height * 0.7,
      width: 10,
      height: 30,
    },
  });
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4)
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    return sum / (data.length / 4);
  }, picture.toString('base64'));
}
/** The result shows over the lit frame, and nothing is left of the scene. */
async function expectResult(page: Page) {
  await expect(result(page)).toBeVisible();
  await expect(
    result(page).getByRole('heading', { name: 'Solved' }),
  ).toBeFocused();
  await expect(frame(page)).toHaveAttribute('data-ending', 'lit');
  await expect(page.locator('.escape-ending')).toHaveCount(0);
  await expect(page.locator('.puzzle-tools')).toHaveCount(0);
  await expect(page.locator('.escape-board [data-key]')).toBeHidden();
  for (const layer of ['haze', 'all'])
    await expect(
      page.locator(`.escape-light [data-layer="${layer}"]`),
    ).toHaveCSS('opacity', '1');
}

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    test.use({
      viewport,
      hasTouch: name === 'phone',
      reducedMotion: 'no-preference',
    });

    test('the frame’s light grows with each ripple, the result follows, and the light stays until the board is played again', async ({
      page,
    }) => {
      await open(page);
      const dark = await brightness(page);
      await solve(page);
      await expect(result(page)).toHaveCount(0);
      await expect(page.locator('.puzzle-tools')).toHaveAttribute('inert', '');
      const before = await box(frame(page));
      await at(page, 0);
      const parts = await page.evaluate(() => {
        const layer = document.querySelector('.escape-ending')!;
        const moved = document
          .getAnimations()
          .map((a) => a.effect as KeyframeEffect)
          .filter((e) => e.target?.closest('.escape-ending, .escape-frame'))
          .flatMap((e) => e.getKeyframes().flatMap((f) => Object.keys(f)));
        return {
          keys: [...new Set(moved)].sort(),
          pointer: getComputedStyle(layer).pointerEvents,
          hidden: layer.getAttribute('aria-hidden'),
        };
      });
      // Only position, scale, rotation and opacity move, and no tap is taken.
      expect(parts).toEqual({
        keys: [
          'composite',
          'computedOffset',
          'easing',
          'offset',
          'opacity',
          'transform',
        ],
        pointer: 'none',
        hidden: 'true',
      });
      const light = [dark];
      let last = 0;
      for (const n of [0, 1, 2]) {
        const now = ENDING.glow + ENDING.hit + n * ENDING.gap + 60;
        await at(page, now, last);
        last = now;
        light.push(await brightness(page));
        expect(light[n + 1], `after ripple ${n + 1}`).toBeGreaterThan(
          light[n] + 8,
        );
      }
      await expectNoSidewaysScroll(page);
      await at(page, ENDING.total - 1, last);
      await expect(result(page)).toHaveCount(0);
      expect(await box(frame(page))).toEqual(before);
      await page.clock.runFor(1);
      await expectResult(page);
      expect(ENDING.total).toBeLessThanOrEqual(1800);

      // Still at full strength ten seconds later, and nothing plays again.
      await page.clock.runFor(10_000);
      await expect(page.locator('.escape-ending')).toHaveCount(0);
      expect(await brightness(page)).toBeGreaterThan(light[3] - 4);

      // Playing again puts the light out; the next solve has its own ending.
      await result(page).getByRole('button', { name: 'Play again' }).click();
      await expect(page.locator('.escape-light')).toHaveCount(0);
      await expect(page.locator('.escape-board [data-key]')).toBeVisible();
      await expect(metric(page, 'Moves')).toHaveText('0');
      await solve(page);
      await page.clock.runFor(ENDING.total);
      await expectResult(page);
    });

    for (const size of [5, 6, 7] as const)
      test(`the carriage is off the screen when the last chime starts, on a ${size} by ${size} board`, async ({
        page,
      }) => {
        await open(page, size);
        await solve(page);
        const carriage = page.locator('.escape-ending-carriage');
        const own = await box(page.locator('.escape-board [data-key]'));
        await at(page, ENDING.glow);
        expect((await box(carriage)).left).toBeCloseTo(own.left, 0);
        await at(page, ENDING.glow + 600, ENDING.glow);
        const half = await box(carriage);
        expect(half.left).toBeGreaterThan(own.left + own.width);
        expect(half.top).toBeCloseTo(own.top, 0);
        await at(page, ENDING.glow + LAST_CHIME, ENDING.glow + 600);
        expect((await box(carriage)).left).toBeGreaterThanOrEqual(
          viewport.width,
        );
        await expectNoSidewaysScroll(page);
      });
  });

test.describe('skipping', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  test('a tap goes straight to the result and presses nothing that appears under it', async ({
    page,
  }) => {
    await open(page);
    await solve(page);
    await at(page, 300);
    const address = page.url();
    // Where the result's Next puzzle will stand.
    await page.clock.runFor(ENDING.total);
    const next = result(page).getByRole('button', { name: 'Next puzzle' });
    const spot = await box(next);
    await result(page).getByRole('button', { name: 'Play again' }).click();
    await page.evaluate(() => scrollTo(0, 0));

    await solve(page);
    await at(page, 300);
    await page.touchscreen.tap(
      (spot.left + spot.right) / 2,
      (spot.top + spot.bottom) / 2,
    );
    await expectResult(page);
    await page.clock.runFor(2_000);
    await expectResult(page);
    expect(page.url()).toBe(address);
    // The result's own buttons take the next tap.
    await result(page).getByRole('button', { name: 'Play again' }).tap();
    await expect(result(page)).toHaveCount(0);
  });

  test('a key goes straight to the result', async ({ page }) => {
    await open(page);
    await solve(page);
    await at(page, 300);
    await page.keyboard.press('Enter');
    await expectResult(page);
  });
});

test.describe('under Reduce motion', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'reduce' });

  test('the result shows at once with the frame lit', async ({ page }) => {
    await open(page);
    await page.locator('.escape-board [data-glide="a"]').press('ArrowDown');
    await expectResult(page);
    await expect(page.locator('.escape-board [data-glide="b"]')).toHaveCSS(
      'opacity',
      '0.6',
    );
  });
});
