// Spellcaster against the real server: a whole puzzle by finger and by
// keyboard, its sounds, pausing and leaving, conceding, its campaign, and the
// page beside a game at a table.
import { expect, test, type Page } from '@playwright/test';
import { LONGEST } from '../../lib/puzzles/playback.ts';
import { dealRoomPuzzle } from '../../lib/puzzles/room-deals.ts';
import { SPELL_STAGES, stageDeal } from '../../lib/puzzles/spell/stages.ts';
import type { Level } from '../../lib/rite/levels.ts';
import { d1 } from '../local-d1.ts';
import {
  box,
  DESKTOP,
  ownRateLimit,
  PHONE,
  playButton,
  pointer,
} from './puzzles';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  motionOn,
  onPhone,
  openFixture,
  skipTutorials,
  withSwitches,
} from './support';

withSwitches({ 'puzzle.spell': 'on' });

const dealt = (seed: string, level: Level = 1) =>
  dealRoomPuzzle({ pattern: 'spell', level, seed });
const newSeed = () => `spell-${Math.random().toString(36).slice(2)}`;
/** A new seed whose puzzle has none of these words. */
function seedWithout(taken: ReadonlySet<string>) {
  let seed = newSeed();
  while (dealt(seed).answer.words.some((word) => taken.has(word)))
    seed = newSeed();
  return seed;
}
/** Every word that the solved card says itself. */
const CARD_WORDS =
  'puzzle solved words score time extra difficulty level total new replay challenge share save feedback room';
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const enter = (page: Page) => button(page, 'Enter: cast the word');
const board = (page: Page) => page.locator('.spell-board');
const card = (page: Page) => page.locator('.puzzle-solved');

/** Opens a puzzle of this seed; with motion on, once the pot has thrown it. */
async function open(page: Page, seed: string, level: Level = 1) {
  await ownRateLimit(page);
  await page.goto(`/puzzles?pattern=spell&level=${level}&seed=${seed}`);
  await ready(page);
}
async function ready(page: Page) {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Spellcaster' }),
  ).toBeVisible();
  // It takes no letter before its opening has played.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press(await firstLetter(page));
    await expect(page.locator('.spell-stone[aria-pressed=true]')).toHaveCount(
      1,
      { timeout: 100 },
    );
  }).toPass({ timeout: 12_000 });
  await page.keyboard.press('Escape');
}
const firstLetter = async (page: Page) =>
  (await page.locator('.spell-stone').first().getAttribute('aria-label'))!
    .at(-1)!
    .toLowerCase();
async function typeWord(page: Page, word: string) {
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
}
/** The middle of each stone of a word, each stone once. */
async function spots(page: Page, word: string) {
  const stones = page.getByRole('button', { name: /^Letter / });
  const names = await stones.evaluateAll((all) =>
    all.map((stone) => stone.getAttribute('aria-label')!.at(-1)!.toLowerCase()),
  );
  const used = new Set<number>();
  return Promise.all(
    word.split('').map(async (letter) => {
      const at = names.findIndex((name, i) => name === letter && !used.has(i));
      used.add(at);
      const { left, top, width, height } = await box(stones.nth(at));
      return [left + width / 2, top + height / 2] as const;
    }),
  );
}
async function dragWord(page: Page, word: string, touch: boolean) {
  const [first, ...rest] = await spots(page, word);
  const drive = await pointer(page, touch);
  await drive.down(...first);
  await rest.reduce(
    (before, at) => before.then(() => drive.move(...at)),
    Promise.resolve() as Promise<unknown>,
  );
  await drive.up();
}
/** Every sound the page asks for, in order. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    window.addEventListener('fearville:sound', (event) => {
      const { event: id, variant } = (
        event as CustomEvent<{ event: string; variant?: number }>
      ).detail;
      heard.push(variant ? `${id}.${variant}` : id);
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}
const kept = (seed: string) =>
  d1(
    `SELECT id,moves,checks,steps,active,solved,conceded,score,total,puzzle FROM puzzle_attempts WHERE seed='${seed}' ORDER BY created DESC LIMIT 1`,
  )[0].results[0] as {
    id: string;
    moves: number;
    checks: number;
    steps: string;
    active: number;
    solved: number | null;
    conceded: number | null;
    score: string | null;
    total: number | null;
  };
/** Say that the page went out of sight, or came back. */
const seen = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      value,
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

for (const [name, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(name, () => {
    const phone = name === 'phone';
    test.use({ viewport, hasTouch: phone });

    test(`a puzzle is solved to its card, and shared without a word of it${onPhone(phone)}`, async ({
      page,
      browserName,
    }) => {
      await skipTutorials(page);
      await ownRateLimit(page);
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'share', { value: undefined }),
      );
      // Chosen in the room, like any other game.
      await page.goto('/puzzles');
      const picture = page
        .getByRole('group', { name: 'Games' })
        .getByRole('button', { name: 'Spellcaster' });
      await picture.click();
      await expect(playButton(page)).toBeEnabled();
      // The page of another puzzle, and the card, use some words themselves.
      await open(page, newSeed());
      const seed = seedWithout(
        new Set([
          ...Array.from(
            (await page.content()).matchAll(/"([a-z]+)"/g),
            ([, word]) => word,
          ),
          ...CARD_WORDS.split(' '),
        ]),
      );
      const { words, extras } = dealt(seed).answer;
      await open(page, seed);
      await expect(page.locator('.puzzle-level')).toHaveText('Level 1');
      // The page has the board and no word of it.
      const page0 = await page.content();
      for (const word of words) expect(page0).not.toContain(`"${word}"`);
      // The whole scene is on the screen; only the site's own foot is below.
      await expectNoSidewaysScroll(page);
      const scene = await box(page.locator('.spell-scene'));
      expect(scene.top + scene.height).toBeLessThanOrEqual(viewport.height);

      if (phone) await expectAccessible(page, 'spellcaster');

      const [first, second, ...rest] = words;
      // Real touches need Chromium's own protocol.
      if (browserName === 'chromium') await dragWord(page, first, phone);
      else await typeWord(page, first);
      await expect(board(page)).toContainText(`: ${first}`);
      for (const [x, y] of await spots(page, second))
        await page.mouse.click(x, y);
      await enter(page).click();
      await expect(board(page)).toContainText(`: ${second}`);
      await typeWord(page, extras[0]);
      for (const word of rest) await typeWord(page, word);
      const solved = page.getByRole('region', { name: 'Puzzle solved' });
      await expect(solved).toBeVisible();
      await expect(solved.getByText('Extra words · 1')).toBeVisible();
      await expect(solved.locator('.score-card')).not.toContainText(
        /Moves|Checks/,
      );
      const row = kept(seed);
      expect([row.moves, row.checks]).toEqual([words.length, 1]);
      expect(JSON.parse(row.score!).points).toMatchObject({
        effort: 0,
        extras: 250,
      });
      await expectNoSidewaysScroll(page);
      for (const word of words)
        expect(await solved.textContent()).not.toMatch(
          new RegExp(`\\b${word}\\b`, 'i'),
        );
    });

    test('with motion on, three words at once all land, and the last one leads to the ending', async ({
      page,
    }) => {
      await skipTutorials(page);
      await motionOn(page);
      const heard = await listen(page);
      const seed = newSeed();
      const { words } = dealt(seed, 3).answer;
      await open(page, seed, 3);
      expect((await heard()).filter((id) => /open/.test(id))).toHaveLength(1);
      // The clock waited for the opening.
      const started = kept(seed);
      expect(started.active).toBeLessThan(1500);
      for (const word of words.slice(0, 3)) await typeWord(page, word);
      for (const word of words.slice(0, 3))
        await expect(board(page)).toContainText(`: ${word}`);
      // A letter that is taken off lies there as any other.
      await expect(page.locator('.spell-stone[aria-pressed=true]')).toHaveCount(
        0,
      );
      for (const word of words.slice(3)) await typeWord(page, word);
      await expect(card(page)).toHaveCount(0);
      await expect(card(page)).toBeVisible({ timeout: 12_000 });
      // The card's sound comes last, just after the card.
      await expect
        .poll(async () => (await heard()).at(-1))
        .toBe('puzzle.solved');
      const ids = await heard();
      for (const once of ['spell.last', 'spell.win'])
        expect(ids.filter((id) => id.startsWith(once))).toHaveLength(1);
      expect(ids.indexOf('spell.win')).toBeGreaterThan(
        ids.findIndex((id) => id.startsWith('spell.last')),
      );
      expect(ids).not.toContain('spell.wrong');
    });
  });

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('five letters rise note by note, and each cast has the sound of what it did', async ({
    page,
  }) => {
    await skipTutorials(page);
    const heard = await listen(page);
    // Its seed deals a word of five letters or more, and an extra word.
    const seed = newSeed();
    const { words, extras } = dealt(seed).answer;
    const long = words.toSorted((a, b) => b.length - a.length)[0];
    await open(page, seed);
    const since = (await heard()).length;
    await page.keyboard.type(long.slice(0, 5));
    expect((await heard()).slice(since)).toEqual([
      'spell.first',
      'spell.join.1',
      'spell.join.2',
      'spell.join.3',
      'spell.join.4',
    ]);
    await page.keyboard.press('Escape');
    const casts = [
      extras[0],
      extras[0],
      words[0],
      words[0],
      words[0],
      words[0],
    ];
    for (const word of casts) await typeWord(page, word);
    const outcomes = (await heard())
      .slice(since + 5)
      .filter((id) => !/\.(first|join|line|quill|burn|seep|carry)/.test(id));
    expect(outcomes.map((id) => id.replace(/\.\d$/, ''))).toEqual([
      'spell.extra',
      'spell.wrong',
      expect.stringMatching(/^spell\.(irons|embers|fireflies|ring)$/),
      'spell.glint',
      'spell.hop',
      'spell.coals',
    ]);
  });

  test('a pause, a hidden page and another visit in the middle of it lose nothing', async ({
    page,
  }) => {
    await skipTutorials(page);
    await motionOn(page);
    const seed = newSeed();
    const { words, extras } = dealt(seed).answer;
    await open(page, seed);
    await typeWord(page, words[0]);
    await typeWord(page, extras[0]);
    await typeWord(page, words[1]);
    // The words are still on their way to their squares.
    await page.getByRole('button', { name: /^Pause/ }).click();
    await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.getByRole('button', { name: 'Resume' }).click();
    for (const word of words.slice(0, 2))
      await expect(board(page)).toContainText(`: ${word}`);
    await expect(enter(page)).toBeAttached();
    await page.keyboard.type(words[2]);
    await seen(page, 'hidden');
    await seen(page, 'visible');
    // Out of sight the clock stopped, as in every puzzle.
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(enter(page)).toBeAttached();
    await expect(page.locator('.spell-stone[aria-pressed=true]')).toHaveCount(
      0,
    );
    await typeWord(page, words[2]);
    await page.getByRole('button', { name: 'Back to Puzzle Room' }).click();
    await page.getByRole('button', { name: /^Continue at/ }).click();
    for (const word of words.slice(0, 3))
      await expect(board(page)).toContainText(`: ${word}`);
    expect(kept(seed)).toMatchObject({ moves: 3, checks: 1 });
  });

  for (const motion of [true, false])
    test(`conceded, the missing words show, and it has no score${motion ? '' : ' (motion off)'}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      if (motion) await motionOn(page);
      const heard = await listen(page);
      const seed = newSeed();
      const { words } = dealt(seed, 2).answer;
      await open(page, seed, 2);
      await typeWord(page, words[0]);
      await page.getByRole('button', { name: /^Pause/ }).click();
      await page.getByRole('button', { name: 'Concede' }).click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Concede' })
        .click();
      if (motion) await expect(card(page)).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: 'Puzzle conceded' }),
      ).toBeVisible({ timeout: LONGEST });
      for (const word of words)
        await expect(board(page)).toContainText(`: ${word}`);
      const row = kept(seed);
      expect([row.solved, row.total]).toEqual([null, null]);
      expect(row.conceded).not.toBeNull();
      expect((await heard()).includes('spell.concede')).toBe(motion);
      // Opened again it is over and still.
      await page.reload();
      await expect(
        page.getByRole('heading', { name: 'Puzzle conceded' }),
      ).toBeVisible();
      for (const word of words)
        await expect(board(page)).toContainText(`: ${word}`);
    });

  test('without its drawings and its sounds it still plays', async ({
    page,
  }) => {
    await skipTutorials(page);
    await page.route(/\/puzzle-room\/spell\/|\/audio\/sfx\/spell\./, (route) =>
      route.abort(),
    );
    const seed = newSeed();
    await open(page, seed);
    for (const word of dealt(seed).answer.words) await typeWord(page, word);
    await expect(card(page)).toBeVisible();
  });

  test('its campaign opens stage by stage, each scored by its own difficulty', async ({
    page,
  }) => {
    test.slow();
    await skipTutorials(page);
    await ownRateLimit(page);
    await page.goto('/puzzles?campaign=spell&stage=2');
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await page.goto('/puzzles?campaign=spell&stage=1');
    for (const [i, stage] of SPELL_STAGES.entries()) {
      await expect(page.locator('.puzzle-level')).toHaveText(`Level ${i + 1}`);
      await ready(page);
      for (const word of stageDeal(stage).answer.words)
        await typeWord(page, word);
      const solved = page.getByRole('region', { name: 'Puzzle solved' });
      await expect(solved).toBeVisible();
      await expect(solved.locator('.score-card')).toContainText(
        `× ${[1, 1.5, 2][stage.level - 1]}`,
      );
      await expect(
        solved.getByText(/^Score \d+, 3 of 3 stars$/),
      ).toBeAttached();
      if (i < SPELL_STAGES.length - 1)
        await solved.getByRole('button', { name: 'Next level' }).click();
      else
        await expect(
          solved.getByRole('button', { name: 'Next level' }),
        ).toHaveCount(0);
    }
    await page.goto('/puzzles?campaign=spell&stage=11');
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  });

  test('beside a game in one room it is played without a sound', async ({
    page,
  }) => {
    await skipTutorials(page);
    const heard = await listen(page);
    await openFixture(page, 'voting-no-rite');
    await page.getByRole('button', { name: 'Puzzle', exact: true }).click();
    const puzzle = page.getByRole('dialog');
    await puzzle.getByRole('button', { name: 'Spellcaster' }).click();
    await expect(enter(page)).toBeAttached();
    const letter = await firstLetter(page);
    await page.keyboard.press(letter);
    await expect(page.locator('.spell-stone[aria-pressed=true]')).toHaveCount(
      1,
    );
    // Escape lays the letter down; the page stays open.
    await page.keyboard.press('Escape');
    await expect(page.locator('.spell-stone[aria-pressed=true]')).toHaveCount(
      0,
    );
    await expect(puzzle).toBeVisible();
    expect((await heard()).filter((id) => id.startsWith('spell.'))).toEqual([]);
  });
});
