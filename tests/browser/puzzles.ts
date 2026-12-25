// Shared steps for the Puzzle Room specs.
import { expect, type Locator, type Page } from '@playwright/test';
import { slide, solveBoard } from '../../lib/rite/board.ts';
import { solveLab } from '../../lib/rite/lab.ts';
import { controlLabel, OFFERINGS } from '../../lib/rite/ritual.ts';
import type { StandalonePuzzle } from '../../lib/rite/puzzle.ts';
import type { Vial } from '../../lib/rite/types.ts';

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1440, height: 900 };

export type PuzzlePattern = 'board' | 'lab' | 'grid' | 'ritual';

/** Each puzzle's name: its card on the choosing screen and its `h1` in play. */
export const PUZZLE_NAMES: Record<PuzzlePattern, string> = {
  board: 'Escape Fearville',
  grid: 'The Sphinx’s Riddles',
  ritual: 'Ritual of Divination',
  lab: 'Alchemist’s Laboratory',
};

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

/** The playing screen's heading and tools, once its puzzle has loaded. */
export async function expectPlaying(page: Page, pattern: PuzzlePattern) {
  await expect(
    page.getByRole('heading', { level: 1, name: PUZZLE_NAMES[pattern] }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toBeVisible();
}

/**
 * Open a Puzzle Room puzzle from its replay URL (the same seed always gives
 * the same puzzle): the playing screen opens on it.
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
  await expectPlaying(page, pattern);
}

/**
 * Open the Puzzle Room on a laboratory board of the spec's own, whatever the
 * difficulties deal: each vial as letters, bottom first, `a` for liquid 0.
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
  const puzzle: StandalonePuzzle = {
    pattern: 'lab',
    difficulty: 'hard',
    seed: 'board',
    revision: 1,
    lab: { vials, par: solveLab(vials)?.length ?? 0 },
  };
  await page.route('**/api/puzzles', (route) =>
    route.fulfill({ json: { puzzle } }),
  );
  await openPuzzle(page, 'lab', 'board', 'hard');
}

/** Tap a puzzle's card on the choosing screen; its playing screen opens. */
export async function startFromCard(page: Page, pattern: PuzzlePattern) {
  await page
    .getByRole('button', { name: new RegExp('^' + PUZZLE_NAMES[pattern]) })
    .click();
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
    .locator('.puzzle-metrics > div')
    .filter({
      has: page.getByRole('term').filter({ hasText: new RegExp(`^${label}$`) }),
    })
    .getByRole('definition');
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
 * lib/rite/vials.ts): "Vial 2, from the bottom: 1 unit of red with bubbles,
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

/** Practice puzzles carry their solution for local checks. */
export async function solveSphinx(page: Page, seed: string) {
  const response = await page.request.post('/api/puzzles', {
    data: { pattern: 'grid', difficulty: 'easy', seed },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { puzzle } = (await response.json()) as {
    puzzle: {
      grid: {
        solution: { character: number; location: number; activity: number }[];
      };
    };
  };
  const characters = [
    'Watchman',
    'Doctor',
    'Librarian',
    'Detective',
    'Mortician',
  ];
  const places = ['Library', 'Garden', 'House', 'Market', 'Graveyard'];
  const activities = ['Reading', 'Eating', 'Biking', 'Shopping', 'Sleeping'];
  for (const row of puzzle.grid.solution)
    for (const [names, value] of [
      [characters, row.character],
      [activities, row.activity],
    ] as const) {
      await page
        .getByRole('group', { name: /^(Characters|Activities)$/ })
        .getByRole('button', { name: new RegExp(`^${names[value]}(,|$)`) })
        .click();
      await page
        .getByRole('button', {
          name: `Put ${names[value]} at the ${places[row.location]}`,
        })
        .click();
    }
  await page.getByRole('button', { name: 'Check solution' }).click();
}

/** The Puzzle Room puzzle a replay URL opens. */
async function practicePuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed: string,
  difficulty: string,
) {
  const response = await page.request.post('/api/puzzles', {
    data: { pattern, difficulty, seed },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { puzzle: StandalonePuzzle }).puzzle;
}

/**
 * Solve the open Puzzle Room puzzle through its own controls: arrow keys on
 * Escape pieces, taps on vials, tokens on the street, settings on the altar.
 */
export async function solvePuzzle(
  page: Page,
  pattern: PuzzlePattern,
  seed = 'browser-1',
  difficulty = 'easy',
) {
  if (pattern === 'grid') return solveSphinx(page, seed);
  const puzzle = await practicePuzzle(page, pattern, seed, difficulty);
  if (puzzle.board) {
    let blocks = puzzle.board.blocks;
    for (const step of solveBoard(blocks) ?? []) {
      const block = blocks.find((b) => b.id === step.block)!;
      const delta = block.horiz ? step.x - block.x : step.y - block.y;
      const key = block.horiz
        ? delta > 0
          ? 'ArrowRight'
          : 'ArrowLeft'
        : delta > 0
          ? 'ArrowDown'
          : 'ArrowUp';
      const piece = page.locator(
        `.escape-board .escape-piece[data-glide="${block.id}"]`,
      );
      for (let i = 0; i < Math.abs(delta); i++) await piece.press(key);
      blocks = slide(blocks, step)!;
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
