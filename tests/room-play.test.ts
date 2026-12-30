import test from 'node:test';
import assert from 'node:assert/strict';
import { playAttempt } from '../lib/puzzles/attempts.ts';
import { openPuzzle } from '../lib/puzzles/open.ts';
import {
  replay,
  takeStep,
  startRun,
  UNDO,
  RESET,
  CHECK,
  type OpenPuzzle,
} from '../lib/puzzles/run.ts';
import type { RoomPuzzle } from '../lib/puzzles/room-deals.ts';
import { wordFrom } from '../lib/puzzles/request.ts';
import { migratedD1 } from './sqlite-d1.ts';

const seal: RoomPuzzle = {
  pattern: 'seal',
  level: 1,
  seed: 'stones',
  revision: 1,
  board: { game: 'seal', version: 1, mask: ['######'], size: 2 },
  answer: [
    ['0:0', '1:0'],
    ['2:0', '3:0'],
    ['4:0', '5:0'],
  ],
};
const souls: RoomPuzzle = {
  pattern: 'souls',
  level: 1,
  seed: 'paths',
  revision: 1,
  board: {
    game: 'souls',
    version: 1,
    mask: ['###', '###', '###'],
    pairs: [
      { mark: 'moon', soul: '0:0', grave: '2:0' },
      { mark: 'star', soul: '0:2', grave: '2:2' },
    ],
  },
  answer: [
    ['0:0', '1:0', '2:0'],
    ['0:2', '1:2', '2:2'],
  ],
};
const wards = ['w0:0', 'w0:0>1:0', 'w2:0', 'w2:0>3:0'];
const wrong = ['s0/0:0', 'd0/0:1', 'd0/0:2'];
function play(puzzle: OpenPuzzle, steps: string[]) {
  let run = startRun(puzzle);
  for (const step of steps) {
    const next = takeStep(puzzle, run, step);
    assert.ok(next, step);
    run = next;
  }
  return run;
}

void test('Undo skips focus, restores a lift and counts each formed identity removed on reset', () => {
  const puzzle = openPuzzle(seal);
  const steps = [...wards, 'w0:0', 'wl'];
  const lifted = play(puzzle, steps);
  assert.deepEqual(lifted.lifted, ['0:0']);
  const restored = takeStep(puzzle, lifted, UNDO)!;
  assert.deepEqual(restored.lifted, []);
  assert.equal(restored.position.seal?.focus, '0:0');
  assert.deepEqual(takeStep(puzzle, restored, UNDO)?.lifted, ['2:0']);
  const reset = takeStep(puzzle, restored, RESET)!;
  assert.deepEqual(reset.lifted, ['0:0', '2:0']);
  assert.equal(reset.checks, 3);
  assert.equal(reset.trail.length, 0);
  assert.equal(play(puzzle, [...wards, 'w4:0', 'w4:0>5:0']).solved, true);
});

void test('a wrong connection is one verdict, with no history to undo or answer to reveal', () => {
  const puzzle = openPuzzle(souls);
  assert.deepEqual(Object.keys(puzzle), ['souls']);
  const rejected = play(puzzle, wrong);
  assert.equal(rejected.incorrect, 'partner');
  assert.equal(rejected.checks, 1);
  assert.equal(takeStep(puzzle, rejected, CHECK), null);
  const back = takeStep(puzzle, rejected, UNDO)!;
  assert.deepEqual(back.position.souls?.drafts, [['0:0'], []]);
  assert.equal(back.incorrect, undefined);
  const steps = [...wrong, UNDO, 'd0/1:0', 'd0/2:0'];
  const accepted = play(puzzle, steps);
  assert.equal(takeStep(puzzle, accepted, 's0/0:2'), null);
  assert.deepEqual(replay(puzzle, steps, accepted), accepted);
  const solved = play(puzzle, [...steps, 's1/2:2', 'd1/1:2', 'd1/0:2']);
  assert.equal(solved.solved, true);
  assert.equal(solved.checks, 1);
});

for (const [game, steps] of [
  [seal, [...wards, 'wl', UNDO, RESET]],
  [souls, wrong],
] as const) {
  void test(
    game.pattern + ' server replays the same edits exactly once across retries',
    async () => {
      const { db, sqlite } = migratedD1();
      const id = 'guest-attempt';
      sqlite
        .prepare(`INSERT INTO puzzle_attempts(id,guest,source,pattern,level,seed,revision,board_key,puzzle,since,holder,created,updated,expires)
 VALUES (?,'guest','free',?,1,'demo',1,'demo',?,100,'here',100,100,10000)`)
        .run(id, game.pattern, JSON.stringify(game));
      const owner = { account: null, guest: 'guest' };
      const word = wordFrom({ id, holder: 'here', from: 0, steps });
      const local = play(openPuzzle(game), [...steps]);
      for (const now of [200, 300]) {
        const state = await playAttempt(db, owner, word, now);
        assert.equal(state.seq, steps.length);
        assert.equal(state.moves, local.moves);
        assert.equal(state.checks, local.checks);
      }
      const saved = sqlite.prepare('SELECT steps FROM puzzle_attempts').get()!
        .steps as string;
      assert.deepEqual(
        replay(openPuzzle(game), saved ? saved.split(' ') : [], local)
          ?.position,
        local.position,
      );
    },
  );
}
