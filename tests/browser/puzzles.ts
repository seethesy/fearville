// Shared steps for the Puzzle Room specs.
import { expect, type Locator, type Page } from '@playwright/test';
import {
  boardSize,
  boardSolved,
  slide,
  solveBoard,
} from '../../lib/rite/board.ts';
import type { AttemptWord } from '../../lib/puzzles/attempts.ts';
import { startRun, takeStep, type OpenPuzzle } from '../../lib/puzzles/run.ts';
import type { AttemptView } from '../../lib/puzzles/types.ts';
import { CASES } from '../../lib/rite/edition.ts';
import { KILLING, LOCATIONS } from '../../lib/rite/grid/vocabulary.ts';
import { solveLab } from '../../lib/rite/lab.ts';
import { pieceName } from '../../lib/rite/placing.ts';
import { controlLabel, OFFERINGS } from '../../lib/rite/ritual.ts';
import { DEFAULT_GENERATION } from '../../lib/rite/generation-settings.ts';
import { createPuzzle, puzzleRequest } from '../../lib/rite/puzzle.ts';
import { slideBlocker, slideRange } from '../../lib/rite/motion.ts';
import type { Block, BoardSize, Vial } from '../../lib/rite/types.ts';

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1440, height: 900 };

export type PuzzlePattern = 'board' | 'lab' | 'grid' | 'ritual';

/** Each game's name: its picture on the choosing screen and its `h1` in play. */
export const PUZZLE_NAMES: Record<PuzzlePattern, string> = {
  board: 'Escape Fearville',
  grid: 'Crack the Case',
  ritual: 'Ritual of Divination',
  lab: 'Alchemist’s Laboratory',
};

/**
 * `/api/puzzles/attempts` opens 40 puzzles a minute per client address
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
  await expect(page.getByRole('button', { name: /^Pause/ })).toBeVisible();
}

/**
 * Open a Puzzle Room puzzle from its replay URL (the same seed always gives
 * the same puzzle): the playing screen opens on it.
 */
export async function openPuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed = 'browser-1',
  level = 2,
) {
  await ownRateLimit(page);
  const edition = pattern === 'grid' ? `&edition=${CASES}` : '';
  await page.goto(
    `/puzzles?pattern=${pattern}&level=${level}&seed=${seed}${edition}`,
  );
  await expectPlaying(page, pattern);
}

/**
 * Stand in for the server with a board or a laboratory of the spec's own,
 * whatever the levels deal: every attempt opened from here on is at `puzzle`.
 */
export async function serveAttempts(page: Page, puzzle: OpenPuzzle) {
  let seed = 'next';
  let run = startRun(puzzle);
  const state = { seq: 0, active: 0, running: true };
  const now = () => ({
    ...state,
    running: state.running && !run.solved,
    moves: run.moves,
    checks: 0,
    solved: run.solved,
  });
  await page.route('**/api/puzzles/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = route.request().postDataJSON() as Partial<AttemptWord> &
      Partial<AttemptView> & { action: string; replayOf?: string };
    if (body.action === 'start') {
      if (body.replayOf) expect(body.replayOf).toBe('attempt');
      else seed = body.seed ?? 'next';
      run = startRun(puzzle);
      Object.assign(state, { seq: 0, running: true });
      const attempt: AttemptView = {
        ...now(),
        id: 'attempt',
        source: 'free',
        pattern: body.pattern!,
        level: body.level!,
        seed,
        revision: 1,
        puzzle,
        steps: [],
        notes: {},
        saved: false,
      };
      return route.fulfill({ json: { attempt } });
    }
    for (const step of body.steps ?? []) run = takeStep(puzzle, run, step)!;
    state.seq += body.steps?.length ?? 0;
    state.running = body.run ?? state.running;
    return route.fulfill({ json: { state: now() } });
  });
}

/**
 * Open the Puzzle Room on a laboratory of the spec's own: each vial as
 * letters, bottom first, `a` for liquid 0.
 */
export async function openLabBoard(
  page: Page,
  shelves: readonly string[],
  units: number,
) {
  const vials: Vial[] = shelves.map((liquids, i) => ({
    id: `v${i}`,
    shape: 0,
    layers: Array.from(liquids, (letter) => letter.charCodeAt(0) - 97),
    units,
  }));
  await serveAttempts(page, { lab: { vials } });
  await openPuzzle(page, 'lab', 'board', 6);
}

/** The pour that comes next on the shortest way, by the vials' places. */
export async function nextPour(page: Page) {
  const vials = await readShelves(page);
  const [move] = solveLab(vials)!;
  const place = (id: string) => vials.findIndex((vial) => vial.id === id);
  return { from: place(move.from), to: place(move.to) };
}

/** A game's small picture on the choosing screen. */
export const gamePicture = (page: Page, pattern: PuzzlePattern) =>
  page
    .getByRole('group', { name: 'Games' })
    .getByRole('button', { name: PUZZLE_NAMES[pattern], exact: true });
/** The Play tab's own button; the tab has the same name. */
/** Words that only a screen reader gets, said once so far. */
export async function expectToldOnly(page: Page, words: string | RegExp) {
  const told = page.getByText(words);
  await expect(told).toHaveCount(1);
  expect(await told.evaluate((el) => !!el.closest('.sr-only'))).toBe(true);
}
/** Press Reset under the puzzle and say yes to its question. */
export async function resetPuzzle(page: Page) {
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  const question = page.getByRole('alertdialog', {
    name: 'Reset this puzzle?',
  });
  await question.getByRole('button', { name: 'Reset' }).click();
  await expect(question).toHaveCount(0);
}
export const playButton = (page: Page) =>
  page
    .locator('.puzzle-room-panel')
    .getByRole('button', { name: 'Play', exact: true });
export const levelSlider = (page: Page) =>
  page.getByRole('slider', { name: 'Difficulty Level' });

/** Choose a game on the choosing screen and press Play; its board opens. */
export async function startGame(page: Page, pattern: PuzzlePattern) {
  await gamePicture(page, pattern).click();
  await playButton(page).click();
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
    .locator('.puzzle-metrics > dl')
    .filter({
      has: page.getByRole('term').filter({ hasText: new RegExp(`^${label}$`) }),
    })
    .getByRole('definition');
}

/** The Escape board inside `scope`: its size, and each block's place and label. */
export async function readEscape(scope: Page | Locator) {
  const board = scope.locator('.escape-board');
  await expect(board).toBeVisible();
  const name = (await board.getAttribute('aria-label')) ?? '';
  const size = Number(/(\d) by \1$/.exec(name)?.[1]) as BoardSize;
  const blocks = await board.locator('.escape-piece').evaluateAll(
    (els, size) =>
      els.map((el) => {
        const { dataset, style } = el as HTMLElement;
        const [x, y] = dataset.glideAt!.split(',').map(Number);
        const wide = Math.round((parseFloat(style.width) * size) / 100);
        const tall = Math.round((parseFloat(style.height) * size) / 100);
        const label = el.getAttribute('aria-label') ?? '';
        return {
          id: dataset.glide!,
          kind: label.split(',')[0] as Block['kind'],
          x,
          y,
          len: Math.max(wide, tall) as Block['len'],
          horiz: wide > tall,
          key: 'key' in dataset,
          label,
        };
      }),
    size,
  );
  return { size, blocks };
}
export type EscapeBoardNow = Awaited<ReturnType<typeof readEscape>>;
export type EscapeBlockNow = EscapeBoardNow['blocks'][number];

/** An Escape block's button. */
export const escapeBlock = (scope: Page | Locator, id: string) =>
  scope.locator(`.escape-board [data-glide="${id}"]`);

/** How far each way a block can go, from the rules. */
export const escapeRoom = (board: EscapeBoardNow, block: Block) =>
  slideRange(board.blocks, block, board.size);

/**
 * A block with room to move that does not free the red carriage (which would
 * end the puzzle), and how many spaces it can go (negative is left or up).
 */
export function freeEscapeBlock(board: EscapeBoardNow) {
  for (const block of board.blocks) {
    if (block.key) continue;
    const { min, max } = escapeRoom(board, block);
    const room = max || min;
    const step = Math.sign(room);
    if (!room) continue;
    const to = block.horiz
      ? { x: block.x + step, y: block.y }
      : { x: block.x, y: block.y + step };
    const after = slide(board.blocks, { block: block.id, ...to }, board.size)!;
    if (!boardSolved(after)) return { block, room, step, to };
  }
  throw Error('no block can move without ending the puzzle');
}

/** A block that cannot go one way because another is there, and which. */
export function blockedEscapeBlock(board: EscapeBoardNow) {
  for (const block of board.blocks)
    for (const step of [-1, 1]) {
      const { min, max } = escapeRoom(board, block);
      if (step < 0 ? min : max) continue;
      const to = block.horiz
        ? { x: block.x + step, y: block.y }
        : { x: block.x, y: block.y + step };
      const { blocker } = slideBlocker(
        board.blocks,
        { block: block.id, ...to },
        board.size,
      );
      if (blocker) return { block, step, blocker };
    }
  throw Error('no block is stopped by another');
}

/** The arrow key that moves a block one space that way along its line. */
export const escapeKey = (block: Block, step: number) =>
  block.horiz
    ? step > 0
      ? 'ArrowRight'
      : 'ArrowLeft'
    : step > 0
      ? 'ArrowDown'
      : 'ArrowUp';

/** Pointer driver: real touch through CDP, or the mouse. */
export async function pointer(page: Page, touch: boolean) {
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
  ) => cdp!.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async down(x: number, y: number) {
      if (cdp) return void (await send('touchStart', [{ x, y }]));
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    async move(x: number, y: number) {
      if (cdp) await send('touchMove', [{ x, y }]);
      else await page.mouse.move(x, y, { steps: 4 });
    },
    async up() {
      if (cdp) await send('touchEnd', []);
      else await page.mouse.up();
    },
  };
}

/** The element's box once it rests in the middle of the screen. */
export async function boxInView(locator: Locator) {
  await locator.evaluate(async (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    // A page can still be sliding in under it.
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(({ effect }) => (effect as KeyframeEffect).target?.contains(el))
        .map((animation) => animation.finished),
    );
  });
  return box(locator);
}

/** Swipe an Escape block `cells` spaces along its line (part spaces too). */
export async function swipeEscape(
  page: Page,
  board: EscapeBoardNow,
  block: Block,
  cells: number,
  { touch = true, scope = page as Page | Locator } = {},
) {
  const cell = (await box(scope.locator('.escape-board'))).width / board.size;
  const at = await boxInView(escapeBlock(scope, block.id));
  const x = (at.left + at.right) / 2,
    y = (at.top + at.bottom) / 2;
  const drive = await pointer(page, touch);
  await drive.down(x, y);
  for (const part of [0.5, 1]) {
    const by = cell * cells * part;
    await drive.move(x + (block.horiz ? by : 0), y + (block.horiz ? 0 : by));
  }
  await drive.up();
}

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

/**
 * The vials on the shelves, read from their spoken names (`vialName` in
 * lib/rite/vials.ts): "Vial 2, from the bottom: 1 unit of red with threads,
 * 2 units of green with eyes; room for 1 more unit". `units` is what each
 * holds: its liquid and the room left.
 */
export async function readShelves(
  scope: Page | Locator,
): Promise<(Vial & { units: number; name: string })[]> {
  const vials = await scope.locator('.lab-shelves .vial').evaluateAll((els) =>
    els.map((el) => ({
      id: (el as HTMLElement).dataset.vial ?? '',
      name: el.getAttribute('aria-label') ?? '',
    })),
  );
  return vials.map(({ id, name }) => {
    const [contents, left] = name.slice(name.indexOf(': ') + 2).split('; ');
    const layers =
      contents === 'empty'
        ? []
        : contents.split(', ').flatMap((run) => {
            const [, count, color] = /^(\d+) units? of (\w+) with \w+$/.exec(
              run,
            )!;
            return Array<number>(Number(count)).fill(COLORS.indexOf(color));
          });
    const room = Number(/^room for (\d+)/.exec(left)?.[1] ?? 0);
    return { id, name, shape: 0, layers, units: layers.length + room };
  });
}

/** A suspect or an activity of a case, and the place it belongs to. */
export type CasePiece = {
  kind: 'suspect' | 'activity';
  name: string;
  place: number;
};

/**
 * What has to be placed to solve a case: everything but the killing. The test runner
 * reconstructs the answer without sending it to a browser.
 */
export async function caseAnswer(page: Page, seed: string, level: number) {
  await ownRateLimit(page);
  const { grid } = await practicePuzzle(page, 'grid', seed, level);
  const pieces = (kind: 'character' | 'activity') =>
    grid!.solution
      .filter((row) => kind === 'character' || row.activity !== KILLING)
      .map((row): CasePiece => ({
        kind: kind === 'character' ? 'suspect' : 'activity',
        name: pieceName({ kind, value: row[kind] }),
        place: row.location,
      }));
  return [...pieces('character'), ...pieces('activity')];
}
/** A piece in its row under the street. */
export const casePiece = (page: Page, name: string) =>
  page
    .getByRole('group', { name: /^(Suspects|Activities)$/ })
    .getByRole('button', { name, exact: true });
/** The slot on the street that holds `what`, a piece's name or `empty`. */
export const caseSlot = (
  page: Page,
  { kind, place }: Pick<CasePiece, 'kind' | 'place'>,
  what: string,
) =>
  page.getByRole('button', {
    name: `${LOCATIONS[place]}, ${kind}, ${what}`,
    exact: true,
  });
export const caseClues = (page: Page) => page.locator('.case-clue');

/** Solves the open case by taps, or places `pieces` instead, and checks. */
export async function solveCase(
  page: Page,
  seed: string,
  level = 2,
  pieces?: CasePiece[],
) {
  for (const piece of pieces ?? (await caseAnswer(page, seed, level))) {
    await casePiece(page, piece.name).click();
    await caseSlot(page, piece, 'empty').click();
  }
  await page.getByRole('button', { name: /^Check solution/ }).click();
}

/** The Puzzle Room puzzle a replay URL opens. */
async function practicePuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed: string,
  level: number,
) {
  const response = await page.request.post('/api/puzzles', {
    data: {
      pattern,
      level,
      seed,
      ...(pattern === 'grid' ? { edition: CASES } : {}),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { puzzle } = (await response.json()) as {
    puzzle: { revision: number };
  };
  expect(JSON.stringify(puzzle)).not.toMatch(/"(par|solution|target)":/);
  return createPuzzle(puzzleRequest(puzzle), {
    revision: puzzle.revision,
    settings: DEFAULT_GENERATION,
  });
}

/** Make one Escape move with the arrow keys, one space a press. */
export async function pressSlide(
  page: Page,
  blocks: Block[],
  step: { block: string; x: number; y: number },
) {
  const block = blocks.find((b) => b.id === step.block)!;
  const delta = block.horiz ? step.x - block.x : step.y - block.y;
  for (let i = 0; i < Math.abs(delta); i++)
    await escapeBlock(page, block.id).press(escapeKey(block, delta));
}

/**
 * Solve the open Puzzle Room puzzle through its own controls: arrow keys on
 * Escape blocks, taps on vials, pieces on the street, settings on the altar.
 */
export async function solvePuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed = 'browser-1',
  level = 2,
) {
  if (pattern === 'grid') return solveCase(page, seed, level);
  const puzzle = await practicePuzzle(page, pattern, seed, level);
  if (puzzle.board) {
    const size = boardSize(puzzle.board);
    let blocks = puzzle.board.blocks;
    for (const step of solveBoard(blocks, 100000, Infinity, size) ?? []) {
      await pressSlide(page, blocks, step);
      blocks = slide(blocks, step, size)!;
    }
    return;
  }
  if (puzzle.lab) {
    for (const step of solveLab(puzzle.lab.vials) ?? []) {
      await page.locator(`[data-vial="${step.from}"]`).click();
      await page.locator(`[data-vial="${step.to}"]`).click();
    }
    return;
  }
  const ritual = puzzle.ritual!;
  const sections = page.getByRole('group', { name: 'Ritual sections' });
  if (await sections.isVisible())
    await sections.getByRole('button', { name: 'Your altar' }).click();
  const altar = page.getByRole('region', { name: 'Your altar', exact: true });
  for (const { control, value } of ritual.target) {
    const row = altar
      .locator('.altar-control')
      .nth(ritual.altar.findIndex((entry) => entry.control === control));
    if (control === 'candles')
      for (const [i, color] of ['Red', 'White', 'Purple'].entries()) {
        const candle = row.getByRole('button', {
          name: new RegExp(`^${color} ·`),
        });
        const lit = (await candle.getAttribute('aria-pressed')) === 'true';
        if (lit !== !!(value & (1 << i))) await candle.click();
      }
    else if (control === 'offerings')
      for (const [slot, offering] of OFFERINGS[value].slice(0, 2).entries())
        await row
          .getByRole('radiogroup', { name: `Offering slot ${slot + 1}` })
          .getByRole('radio', {
            name: new RegExp(
              `^${offering[0].toUpperCase()}${offering.slice(1)}`,
            ),
          })
          .click();
    else if (control === 'chalice') {
      const chalice = row.getByRole('button', { name: /^Chalice/ });
      for (let i = 0; i < 3; i++) {
        const label = (await chalice.getAttribute('aria-label')) ?? '';
        if (label.startsWith(`Chalice ${controlLabel(control, value)}.`)) break;
        await chalice.click();
      }
    } else
      await row
        .getByRole('button', {
          name: controlLabel(control, value),
          exact: true,
        })
        .click();
  }
  await page.getByRole('button', { name: 'Perform the ritual' }).click();
}
