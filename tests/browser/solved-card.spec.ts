// The Solved card of the Puzzle Room: a page that loads anew during or after an
// ending opens on it, with the same score, one counted solve and its sound at
// the player's volumes; and the card lies clear of the ending's light, as tall
// as what it holds.
import { expect, test, type Page } from '@playwright/test';
import { MOTION } from '../../lib/motion.ts';
import { d1 } from '../local-d1.ts';
import {
  box,
  DESKTOP,
  escapeBlock,
  escapeKey,
  freeEscapeBlock,
  openPuzzle,
  PHONE,
  readEscape,
  solvePuzzle,
} from './puzzles';
import { motionOn, onPhone } from './support';

const ATTEMPTS = '**/api/puzzles/attempts';
const newSeed = () => `solved-${Math.random().toString(36).slice(2)}`;
const card = (page: Page) => page.locator('.puzzle-solved');
const total = (page: Page) => card(page).locator('.score-total');
/** Every attempt at this seed, as the server keeps it. */
const attempts = (seed: string) =>
  d1(`SELECT solved,total FROM puzzle_attempts WHERE seed='${seed}'`)[0]
    .results as { solved: number | null; total: number | null }[];

test.describe('a reload during the ending', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  // What became of the solve before the page went.
  for (const [when, server] of [
    ['once the server has answered', 'answers'],
    ['when the answer was lost on its way', 'is cut off'],
    ['when the server never heard of the solve', 'hears nothing'],
  ] as const)
    test(`opens on the Solved card ${when}`, async ({ page }) => {
      const seed = newSeed();
      await motionOn(page);
      await openPuzzle(page, 'board', seed);
      let gone = false;
      await page.route(ATTEMPTS, async (route) => {
        const body = route.request().postDataJSON() as { action?: string };
        if (gone || server === 'answers' || body?.action !== 'play')
          return route.continue();
        if (server === 'is cut off') await route.fetch();
        return route.abort();
      });
      await solvePuzzle(page, 'board', seed);
      await expect(page.locator('.escape-ending')).toBeAttached();
      if (server === 'answers')
        await expect
          .poll(() => page.evaluate(() => history.state?.puzzleResult))
          .toBeTruthy();
      if (server !== 'hears nothing')
        await expect.poll(() => attempts(seed)[0].solved).not.toBeNull();
      await page.reload({ waitUntil: 'commit' });
      gone = true;

      const score = async () => {
        await expect(total(page)).toBeVisible();
        await expect(card(page)).toHaveCount(1);
        // The scene is not played again, and no light lies over the card.
        await expect(page.locator('.escape-ending, .escape-light')).toHaveCount(
          0,
        );
        return total(page).textContent();
      };
      const shown = await score();
      const rows = attempts(seed);
      expect(rows).toHaveLength(1);
      expect(rows[0].solved).not.toBeNull();
      expect(shown).toContain(rows[0].total!.toLocaleString('en-US'));
      await page.reload();
      expect(await score()).toBe(shown);
      expect(attempts(seed)).toEqual(rows);
    });
});

test.describe('sound', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  test('the first tap after a reload brings back the music and the effects, at the volumes the player set', async ({
    page,
  }) => {
    type Heard = { music: number; levels: number[]; effects: number[] };
    await page.addInitScript(() => {
      localStorage.setItem(
        'fearville-sound-settings',
        JSON.stringify({ music: 40, sfx: 30 }),
      );
      const heard: Heard = { music: 0, levels: [], effects: [] };
      Object.assign(window, { heard });
      // As on an iPhone: a track plays only once its element was asked to
      // during a tap or a key. Chromium would start it with the page.
      let gesture = false;
      for (const type of ['touchend', 'keydown'])
        window.addEventListener(
          type,
          () => {
            gesture = true;
            setTimeout(() => (gesture = false));
          },
          true,
        );
      const allowed = new WeakSet<HTMLMediaElement>();
      const { play } = HTMLMediaElement.prototype as {
        play: (this: HTMLMediaElement) => Promise<void>;
      };
      HTMLMediaElement.prototype.play = async function () {
        if (gesture) allowed.add(this);
        if (!allowed.has(this))
          throw new DOMException('No gesture', 'NotAllowedError');
        await play.call(this);
        if (this.src.startsWith('blob:')) heard.music++;
      };
      type Target = AudioParam['setTargetAtTime'];
      const { setTargetAtTime } = AudioParam.prototype as {
        setTargetAtTime: (
          this: AudioParam,
          ...args: Parameters<Target>
        ) => AudioParam;
      };
      AudioParam.prototype.setTargetAtTime = function (value, ...rest) {
        heard.levels.push(value);
        return setTargetAtTime.call(this, value, ...rest);
      };
      // An effect plays through a gain of its own, set to its level.
      const outputs = new WeakMap<AudioNode, unknown>();
      const { connect } = AudioNode.prototype as {
        connect: (this: AudioNode, ...args: unknown[]) => unknown;
      };
      AudioNode.prototype.connect = function (
        this: AudioNode,
        ...args: unknown[]
      ) {
        outputs.set(this, args[0]);
        return connect.apply(this, args);
      } as AudioNode['connect'];
      const { start } = AudioBufferSourceNode.prototype as {
        start: (
          this: AudioBufferSourceNode,
          ...args: (number | undefined)[]
        ) => void;
      };
      AudioBufferSourceNode.prototype.start = function (...args) {
        const gain = outputs.get(this) as GainNode;
        heard.effects.push(Math.round(gain.gain.value * 100));
        return start.apply(this, args);
      };
    });
    const heard = () =>
      page.evaluate(() => (window as unknown as { heard: Heard }).heard);
    const seed = newSeed();
    await motionOn(page);
    await openPuzzle(page, 'board', seed);
    await solvePuzzle(page, 'board', seed);
    await expect(page.locator('.escape-ending')).toBeAttached();
    await page.reload();
    await expect(total(page)).toBeVisible();
    expect(await heard()).toMatchObject({ music: 0, effects: [] });

    await card(page).getByRole('button', { name: 'Replay' }).tap();
    await expect.poll(async () => (await heard()).music).toBeGreaterThan(0);
    expect((await heard()).levels).toContain(0.4);
    // The next thing the tap leads to that has a sound: a block slides.
    await expect(card(page)).toHaveCount(0);
    const { block, step } = freeEscapeBlock(await readEscape(page));
    await escapeBlock(page, block.id).press(escapeKey(block, step));
    await expect.poll(async () => (await heard()).effects).toContain(30);
  });
});

/** The Solved card's own edges, and those of the rows in it that show. */
const layout = (page: Page) =>
  card(page).evaluate((element) => {
    const own = element.getBoundingClientRect();
    const rows = [...element.children]
      .map((row) => row.getBoundingClientRect())
      .filter((row) => row.width > 2 && row.height > 2)
      .map((row) => ({
        top: row.top - own.top + element.scrollTop,
        bottom: row.bottom - own.top + element.scrollTop,
        left: row.left - own.left,
        right: own.right - row.right,
      }));
    return {
      top: own.top,
      bottom: own.bottom,
      height: element.scrollHeight,
      cut: element.scrollHeight - element.clientHeight,
      rows,
    };
  });

for (const [name, viewport] of [
  ['a phone', PHONE],
  ['a small phone', { width: 375, height: 667 }],
  ['a desktop', DESKTOP],
] as const)
  test.describe(`the card's space on ${name}`, () => {
    test.use({
      viewport,
      hasTouch: name !== 'a desktop',
      reducedMotion: 'reduce',
    });
    for (const pattern of ['board', 'lab', 'grid'] as const)
      test(`${pattern}: it is as tall as its rows, with even space around them${onPhone(viewport !== DESKTOP)}`, async ({
        page,
      }) => {
        await openPuzzle(page, pattern);
        await solvePuzzle(page, pattern, 'browser-1');
        await expect(total(page)).toBeVisible();
        const { rows, height, cut, top, bottom } = await layout(page);
        // Beside the score's box, which is as wide as the card's content.
        const side = Math.min(...rows.map((row) => row.left));
        // The title, the score and the buttons at least.
        expect(rows.length).toBeGreaterThanOrEqual(3);
        expect(Math.abs(rows[0].top - side)).toBeLessThanOrEqual(2);
        expect(Math.abs(height - rows.at(-1)!.bottom - side)).toBeLessThan(2);
        for (const [i, row] of rows.entries())
          if (i) {
            const gap = row.top - rows[i - 1].bottom;
            expect(gap, `over row ${i}`).toBeGreaterThan(0);
            expect(gap, `over row ${i}`).toBeLessThanOrEqual(side);
          }
        // Inside each row too: the score's box ends under its last line.
        const under = await card(page)
          .locator('.score-card')
          .evaluate(
            (score) =>
              score.getBoundingClientRect().bottom -
              score.lastElementChild!.getBoundingClientRect().bottom,
          );
        expect(under).toBeLessThanOrEqual(side);
        // A case's score is printed on the newspaper's paper, in its red.
        if (pattern === 'grid') {
          const paper = (part: string) =>
            card(page)
              .locator(part)
              .evaluate((it) => getComputedStyle(it).backgroundColor);
          expect(await paper('.score-card')).toBe(await paper('.gazette'));
        }
        expect(top).toBeGreaterThanOrEqual(0);
        expect(bottom).toBeLessThanOrEqual(viewport.height);
        // Whole, but for a case's newspaper on the smallest phone, which
        // scrolls in the card.
        if (pattern !== 'grid') expect(cut).toBeLessThanOrEqual(1);
        for (const button of await card(page).getByRole('button').all())
          await button.click({ trial: true });
      });
  });

test.describe('over the light', () => {
  test.use({ viewport: PHONE, hasTouch: true, reducedMotion: 'no-preference' });

  test('the card and a popup over it are clear of the ending, whose light goes out', async ({
    page,
  }) => {
    const seed = newSeed();
    await motionOn(page);
    await openPuzzle(page, 'board', seed);
    await solvePuzzle(page, 'board', seed);
    const light = page.locator('.escape-light');
    await expect(light).toBeAttached();
    await expect(card(page)).toBeVisible();
    // Above the light even while that still fades.
    const above = await card(page).evaluate((element) => {
      const lit = document.querySelector('.escape-light');
      return {
        card: Number(getComputedStyle(element).zIndex),
        light: lit ? Number(getComputedStyle(lit).zIndex) : 0,
      };
    });
    expect(above.card).toBeGreaterThan(above.light);
    await expect(light).toHaveCount(0, {
      timeout: MOTION.endingLightOut + 5_000,
    });
    await expect(page.locator('.escape-ending')).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Challenge' }).click();
    const popup = page.getByRole('dialog');
    await expect(popup).toBeVisible();
    const area = await box(popup);
    const on = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="dialog"]'),
      [(area.left + area.right) / 2, area.top + 12],
    );
    expect(on).toBe(true);
  });
});
