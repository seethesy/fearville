import assert from 'node:assert/strict';
import test from 'node:test';
import type { SealBoard } from '../lib/puzzles/boards/boards.ts';
import {
  barrierProgress,
  liftedWards,
  mayForm,
  moveSeal,
  sealSolved,
  startSeal,
  type SealPlay,
} from '../lib/puzzles/seal/play.ts';

const board: SealBoard = {
  game: 'seal',
  version: 1,
  mask: ['#####', '#####'],
  size: 2,
};
const play = (board: SealBoard, steps: string[], from = startSeal(board)) =>
  steps.reduce((state: SealPlay, word) => {
    const next = moveSeal(board, state, word);
    assert.ok(next, word);
    return next;
  }, from);

void test('a draft branches from any of its stones and never consumes a neighbor', () => {
  const larger = { ...board, size: 5 };
  const state = play(larger, [
    'w0:0',
    'w0:1',
    'w0:0',
    'w0:0>1:0',
    'w1:0>2:0',
    'w1:0>1:1',
  ]);
  assert.deepEqual(
    state.groups.map((g) => g.cells),
    [['0:0', '1:0', '2:0', '1:1'], ['0:1']],
  );
  for (const step of [
    'w0:0>0:1',
    'w1:0>0:0',
    'w0:1>1:1',
    'w2:0>3:1',
    'w2:0>4:0',
    'wl',
    'wf',
    'w',
    'w1:1>2:1>',
  ])
    assert.equal(moveSeal(larger, state, step), null, step);
  assert.deepEqual(play(larger, ['we'], state).groups, [state.groups[1]]);
  assert.deepEqual(liftedWards(state, startSeal(larger)), []);
});

void test('the frame follows formed wards through lift, undo, reset and replay', () => {
  const transcript = [
    'w0:0',
    'w0:0>0:1',
    'w1:0',
    'w1:0>1:1',
    'w2:0',
    'w2:0>2:1',
    'w3:0',
    'w1:1',
  ];
  const three = play(board, transcript);
  assert.deepEqual(three, play(board, transcript));
  assert.equal(moveSeal(board, three, 'we'), null);
  assert.equal(moveSeal(board, three, 'w1:0>2:0'), null);
  const two = play(board, ['wl'], three);
  const empty = startSeal(board);
  assert.deepEqual(
    [three, two, three, empty].map((s) => barrierProgress(board, s)),
    [0.6, 0.4, 0.6, 0],
  );
  assert.deepEqual(liftedWards(three, two), ['1:0']);
  assert.deepEqual(liftedWards(two, three), []);
  assert.deepEqual(liftedWards(two, empty), ['0:0', '2:0']);
  assert.deepEqual(liftedWards(three, play(board, transcript.slice(0, 5))), [
    '2:0',
  ]);
  const full = play(board, ['w3:0', 'w3:0>3:1', 'w4:0', 'w4:0>4:1'], three);
  assert.ok(sealSolved(board, full));
  assert.equal(barrierProgress(board, full), 1);
});

void test('a short bank ward can be formed or continued into a longer one', () => {
  const bank: SealBoard = {
    ...board,
    mask: ['#####'],
    size: undefined,
    shapes: { from: 'bank', list: [['##'], ['###']] },
  };
  const ready = play(bank, ['w0:0', 'w0:0>1:0']);
  assert.ok(mayForm(bank, ready));
  assert.equal(barrierProgress(bank, ready), 0);
  assert.equal(barrierProgress(bank, play(bank, ['wf'], ready)), 0.4);
  const long = play(bank, ['w1:0>2:0'], ready);
  assert.equal(barrierProgress(bank, long), 0.6);
  assert.ok(sealSolved(bank, play(bank, ['w3:0', 'w3:0>4:0', 'wf'], long)));
  const set: SealBoard = {
    ...bank,
    shapes: { from: 'set', list: bank.shapes!.list },
  };
  assert.equal(
    barrierProgress(set, play(set, ['w0:0', 'w0:0>1:0', 'wf'])),
    0.5,
  );
});
