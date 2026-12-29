import test from 'node:test';
import assert from 'node:assert/strict';
import { LONGEST, playbackOf } from '../lib/puzzles/playback.ts';
import { canUndo, answers, RESET, startRun } from '../lib/puzzles/run.ts';
import { solutionFrom } from '../lib/puzzles/solution.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import { boardSolved } from '../lib/rite/board.ts';
import { labSolved } from '../lib/rite/lab.ts';
import { createPuzzle } from '../lib/rite/puzzle.ts';

const dealt = (pattern: 'board' | 'lab' | 'grid', level: 1 | 6 | 10) => {
  const puzzle = createPuzzle(
    { pattern, level, seed: 'playback' },
    { revision: 0, settings: DEFAULT_GENERATION },
  );
  return {
    puzzle,
    solution: solutionFrom(puzzle, startRun(puzzle).position),
  };
};

void test('a conceded puzzle solves itself within ten seconds at every size', () => {
  for (const [pattern, level] of [
    ['board', 1],
    ['board', 10],
    ['lab', 1],
    ['lab', 6],
    ['lab', 10],
    ['grid', 1],
    ['grid', 6],
  ] as const) {
    const { puzzle, solution } = dealt(pattern, level);
    for (const steps of [solution, [RESET, ...solution]]) {
      const { positions, at, solved, over, restarts } = playbackOf(
        pattern,
        puzzle,
        { steps: [], solution: steps },
      );
      assert.ok(over < LONGEST && over > solved && solved > at.at(-1)!);
      assert.equal(positions.length, steps.length + 1);
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
      assert.equal(restarts, steps !== solution);
      const last = positions.at(-1)!;
      assert.ok(
        canUndo(puzzle)
          ? pattern === 'board'
            ? boardSolved(last.blocks)
            : labSolved(last.vials)
          : answers(puzzle, last),
      );
    }
  }
});

void test('a short solution takes the time of its own motion', () => {
  const { puzzle, solution } = dealt('lab', 1);
  const { at } = playbackOf('lab', puzzle, { steps: [], solution });
  assert.ok(at[2] - at[1] > 1000);
});
