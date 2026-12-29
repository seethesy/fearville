import test from 'node:test';
import assert from 'node:assert/strict';
import {
  campaignLength,
  campaignOpen,
  campaignPuzzle,
} from '../lib/puzzles/campaign.ts';
import {
  clockText,
  heard,
  reopened,
  SILENCE_MS,
  started,
  stopped,
} from '../lib/puzzles/clock.ts';
import { boardKey } from '../lib/puzzles/key.ts';
import {
  altarStep,
  atStart,
  answers,
  placeStep,
  replay,
  sinceReset,
  startRun,
  takeStep,
  type Run,
} from '../lib/puzzles/run.ts';
import { hash } from '../lib/http/credentials.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import { KILLING, makeCase, solveGrid, space } from '../lib/rite/grid.ts';
import { createPuzzle, type StandalonePuzzle } from '../lib/rite/puzzle.ts';
import type { Level } from '../lib/rite/levels.ts';
import type { Pattern } from '../lib/rite/types.ts';
import { answerSteps, solvingSteps } from './puzzle-solving.ts';

const deal = (pattern: Pattern, seed = 'one', level: Level = 1) =>
  createPuzzle(
    { pattern, level, seed },
    { revision: 0, settings: DEFAULT_GENERATION },
  );
const play = (puzzle: StandalonePuzzle, steps: string[]) =>
  steps.reduce<Run | null>(
    (run, step) =>
      run && takeStep(puzzle, run, step, (at) => answers(puzzle, at)),
    startRun(puzzle),
  );

void test('the steps of a solution solve every kind of puzzle', () => {
  for (const pattern of ['board', 'lab', 'grid', 'ritual'] as const) {
    const puzzle = deal(pattern, 'solve', 2);
    const steps = answerSteps(puzzle);
    const run = play(puzzle, steps);
    assert.ok(run?.solved, pattern);
    const checked = pattern === 'grid' || pattern === 'ritual';
    assert.equal(run.moves, checked ? 1 : steps.length, pattern);
    assert.equal(run.checks, checked ? 1 : 0, pattern);
    assert.equal(play(puzzle, [...steps, 'r']), null, 'nothing after a solve');
    // Short of its last step it is not solved.
    assert.equal(play(puzzle, steps.slice(0, -1))?.solved, false, pattern);
  }
});

void test('a move the puzzle does not allow is refused', () => {
  const board = deal('board');
  const lab = deal('lab');
  const grid = deal('grid', 'one', 2);
  const ritual = deal('ritual', 'one', 2);
  const still = board.board!.blocks[0];
  const altar = altarStep(ritual.ritual!.altar);
  const refused: [StandalonePuzzle, string[]][] = [
    [board, ['zz:1', 'b9:0', `${still.id}:${still.horiz ? still.x : still.y}`]],
    [board, ['v1>v2', '=0011223344', 'c', 'u', '', 'constructor:1']],
    [lab, ['v1>v1', 'v1>v99', 'b1:2', 'c', 'u']],
    [grid, ['=00', '=00001122--', '=5---------', 'u', 'v1>v2', '=001122334']],
    [ritual, [altar.slice(0, -1), altar + '0', `${altar.slice(0, -1)}9`, 'u']],
  ];
  for (const [puzzle, steps] of refused)
    for (const step of steps)
      assert.equal(play(puzzle, [step]), null, `${puzzle.pattern} ${step}`);
});

void test('Undo counts as one more move and a reset keeps the counts', () => {
  const puzzle = deal('board', 'counts', 3);
  const [first, second] = solvingSteps(puzzle);
  const start = startRun(puzzle).position;
  const undone = play(puzzle, [first, second, 'u', 'u']);
  assert.deepEqual(undone?.position, start);
  assert.equal(undone?.moves, 4);
  assert.equal(play(puzzle, [first, 'u', 'u']), null);
  const reset = play(puzzle, [first, second, 'r', first]);
  assert.equal(reset?.moves, 3);
  assert.equal(reset?.trail.length, 1);
  assert.equal(play(puzzle, [first, 'r', 'u']), null);

  const grid = deal('grid', 'counts', 2);
  const guess = placeStep(
    grid.grid!.solution.map((row, i) => ({ ...row, activity: i ? -1 : 0 })),
  );
  const checked = play(grid, [guess, 'c', 'r', 'c']);
  assert.deepEqual([checked?.moves, checked?.checks], [1, 2]);
  assert.ok(checked!.position.placements.every((row) => row.character === -1));
});

void test('there is something to reset only while a puzzle stands otherwise than dealt', () => {
  for (const pattern of ['board', 'lab', 'grid', 'ritual'] as const) {
    const puzzle = deal(pattern, 'start', 3);
    const [step] = answerSteps(puzzle);
    const start = play(puzzle, [])!;
    const moved = play(puzzle, [step])!;
    assert.equal(atStart(puzzle, start.position), true, pattern);
    assert.equal(atStart(puzzle, moved.position), false, pattern);
    const reset = takeStep(puzzle, moved, 'r') ?? startRun(puzzle);
    assert.equal(atStart(puzzle, reset.position), true, pattern);
  }
});

void test('an attempt comes back from its steps since the last reset', () => {
  const puzzle = deal('lab', 'back', 4);
  const [first, second, third] = solvingSteps(puzzle);
  const steps = [first, 'r', first, second, 'u', second, third];
  const run = play(puzzle, steps)!;
  assert.deepEqual(sinceReset(steps), steps.slice(2));
  assert.deepEqual(replay(puzzle, sinceReset(steps), run), run);
  assert.deepEqual(sinceReset([first]), [first]);
});

void test('the clock counts time in play and nothing else', () => {
  let clock = started({ active: 0, since: null }, 1000);
  clock = heard(clock, 21_000);
  clock = started(clock, 26_000);
  assert.equal(clock.active, 25_000);
  clock = stopped(heard(clock, 27_000));
  assert.deepEqual(clock, { active: 26_000, since: null });
  assert.deepEqual(heard(clock, 99_000), clock);
  clock = started(clock, 100_000);
  assert.deepEqual(clock, { active: 26_000, since: 100_000 });
  // A server's clock that runs a little behind takes nothing away.
  assert.equal(heard(clock, 99_000).active, 26_000);
  // A page that vanished: little of the silence counts.
  assert.deepEqual(reopened(clock, 9_000_000), {
    active: 26_000 + SILENCE_MS,
    since: null,
  });
  assert.equal(reopened(clock, 104_000).active, 30_000);
});

void test('time a page says it was idle does not count, up to all of it', () => {
  const clock = { active: 5000, since: 100_000 };
  assert.equal(heard(clock, 700_000, 590_000).active, 15_000);
  assert.equal(heard(clock, 700_000, 9_000_000).active, 5000);
  // A clock started without a connection counts from the word before that.
  const still = { active: 5000, since: null };
  assert.deepEqual(started(still, 700_000, 100_000, 400_000), {
    active: 205_000,
    since: 700_000,
  });
  assert.equal(started(still, 700_000, 100_000).active, 5000);
});

void test('a time reads as minutes and seconds, with hours from an hour on', () => {
  assert.deepEqual(
    [0, 999, 134_000, 3_599_999, 3_600_000, 36_125_000].map(clockText),
    ['0:00', '0:00', '2:14', '59:59', '1:00:00', '10:02:05'],
  );
});

void test('the same board has the same key whatever dealt it', async () => {
  // Two seeds that deal the same stored board, in other skins and names.
  for (const pattern of ['board', 'lab'] as const) {
    const seeds = new Map<string, string[]>();
    for (let i = 0; i < 120; i++) {
      const puzzle = deal(pattern, `key-${i}`);
      const key = await boardKey(puzzle);
      seeds.set(key, [
        ...(seeds.get(key) ?? []),
        JSON.stringify(puzzle.board ?? puzzle.lab),
      ]);
    }
    assert.ok(seeds.size > 60, `${pattern}: different boards differ`);
    assert.ok(
      [...seeds.values()].some((dealt) => new Set(dealt).size > 1),
      `${pattern}: one board looks different under two seeds`,
    );
  }
  for (const pattern of ['grid', 'ritual'] as const) {
    const key = await boardKey(deal(pattern, 'a', 2));
    assert.equal(await boardKey(deal(pattern, 'a', 2)), key);
    assert.notEqual(await boardKey(deal(pattern, 'b', 2)), key);
  }
});

void test('the campaign plays the same twenty boards for everyone', async () => {
  const keys: Record<string, string[]> = {};
  for (const pattern of ['board', 'lab'] as const) {
    assert.ok(campaignLength(pattern) >= 10);
    const puzzles = Array.from({ length: 10 }, (_, i) =>
      campaignPuzzle(pattern, i + 1),
    );
    keys[pattern] = await Promise.all(puzzles.map(boardKey));
    assert.equal(new Set(keys[pattern]).size, 10, 'all different');
    const fewest = puzzles.map((p) => p.board?.par ?? p.lab!.par);
    assert.deepEqual(
      fewest,
      [...fewest].sort((a, b) => a - b),
      'from the fewest moves to the most',
    );
    for (const [i, puzzle] of puzzles.entries()) {
      assert.equal(puzzle.level, 1);
      assert.equal(solvingSteps(puzzle).length, fewest[i]);
      assert.ok(play(puzzle, solvingSteps(puzzle))?.solved);
      assert.deepEqual(campaignPuzzle(pattern, i + 1), puzzle);
    }
  }
  // Pinned as dealt, names and colours included: players keep their progress
  // by these boards, so a change here is a change to what they have played.
  assert.deepEqual(
    await Promise.all(
      (['board', 'lab'] as const).map((pattern) =>
        hash(
          JSON.stringify(
            Array.from({ length: 10 }, (_, i) =>
              campaignPuzzle(pattern, i + 1),
            ).map((p) => p.board ?? p.lab),
          ),
        ),
      ),
    ),
    [
      'd2bee67b88eff7c93de7627a8a6e3b80f5d3f12d351c2ece9dfc9a38940ca53d',
      '893c1f6af6e09d4210662b2a469e61771c643bf5c0f6a897c8f0d55adb44ab07',
    ],
  );
  assert.equal(campaignLength('ritual'), 0);
  assert.throws(() => campaignPuzzle('board', 0), /no such level/);
  assert.throws(() => campaignPuzzle('grid', 11), /no such level/);
  assert.throws(() => campaignPuzzle('ritual', 1), /no such level/);
});

void test('the campaign’s ten cases are sound, varied and the same for everyone', async () => {
  const cases = Array.from({ length: campaignLength('grid') }, (_, i) =>
    campaignPuzzle('grid', i + 1),
  );
  assert.equal(cases.length, 10);
  const used = {
    scenes: new Set<number>(),
    activities: new Set<number>(),
    kinds: new Set<string>(),
  };
  for (const puzzle of cases) {
    const { scope, solution, clues } = puzzle.grid!;
    const within = space(scope!);
    assert.equal(puzzle.level, 1);
    assert.equal(scope!.suspects.length, 3);
    assert.ok(clues.length <= 4);
    assert.deepEqual(solveGrid(clues, 2, within), [solution]);
    for (const clue of clues) {
      const rest = clues.filter((other) => other !== clue);
      assert.equal(solveGrid(rest, 2, within).length, 2);
      used.kinds.add(clue.pattern!);
    }
    assert.ok(play(puzzle, answerSteps(puzzle))?.solved);
    used.scenes.add(scope!.scene!);
    scope!.activities.forEach((id) => used.activities.add(id));
  }
  assert.equal(used.scenes.size, 5, 'a killing at every place');
  assert.equal(used.activities.size, 16, 'every activity comes up');
  // Level 1's kinds, all met by its end; the first case has the plainest.
  const kinds = new Set(
    Array.from({ length: 60 }, (_, i) =>
      makeCase(`kinds-${i}`, 1).cards.map((card) => card.pattern),
    ).flat(),
  );
  assert.deepEqual([...used.kinds].sort(), [...kinds].sort());
  assert.ok(
    cases[0].grid!.clues.every(({ pattern }) =>
      ['direct', 'negative', 'either-or'].includes(pattern!),
    ),
  );
  const answers = cases.map(({ grid }) => JSON.stringify(grid!.solution));
  assert.equal(new Set(answers).size, 10);
  assert.equal(new Set(await Promise.all(cases.map(boardKey))).size, 10);
  // Pinned with their words: players keep their progress by these cases.
  assert.equal(
    await hash(JSON.stringify(cases.map(({ grid }) => grid))),
    '327d4e22dcf6e640e7cd4522727c30b7435da610e1fffd2566ff5ca86005275b',
  );
});

void test('campaign levels open in order', () => {
  const open = (solved: number[]) =>
    [1, 2, 3, 4].filter((stage) => campaignOpen(stage, new Set(solved)));
  assert.deepEqual(open([]), [1]);
  assert.deepEqual(open([1]), [1, 2]);
  assert.deepEqual(open([1, 2]), [1, 2, 3]);
});

void test('a case starts with its killing in place and takes nothing that would move it', () => {
  const puzzle = createPuzzle(
    { pattern: 'grid', level: 1, seed: 'scene', edition: 2 },
    { revision: 0, settings: DEFAULT_GENERATION },
  );
  const { scope, solution } = puzzle.grid!;
  const start = startRun(puzzle).position.placements;
  assert.deepEqual(
    start.filter((row) => row.activity >= 0).map((row) => row.location),
    [scope!.scene],
  );
  assert.equal(start[scope!.scene!].activity, KILLING);
  const solve = placeStep(solution);
  assert.match(solve, /^=[\da-f-]{10}$/);
  assert.ok(play(puzzle, [solve, 'c'])?.solved);
  const reset = play(puzzle, [solve, 'r']);
  assert.deepEqual(reset?.position.placements, start);
  assert.equal(play(puzzle, ['=----------']), null);
  const swapped = solution.map((row, i, all) => ({
    ...row,
    activity: all[(i + 1) % all.length].activity,
  }));
  assert.equal(play(puzzle, [placeStep(swapped)]), null);
});
