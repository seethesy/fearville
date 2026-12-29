import assert from 'node:assert/strict';
import test from 'node:test';
import type { SoulsBoard } from '../lib/puzzles/boards/boards.ts';
import type { Cell } from '../lib/puzzles/boards/mask.ts';
import {
  across,
  moveSouls,
  soulsSolved,
  startSouls,
  soulStep,
  type SoulsPlay,
} from '../lib/puzzles/souls/play.ts';

const board: SoulsBoard = {
  version: 1,
  game: 'souls',
  mask: ['####', '####', '####', '####'],
  pairs: [
    { soul: '0:1', grave: '3:1', mark: 'moon' },
    { soul: '1:0', grave: '1:2', mark: 'eye' },
  ],
};
function draw(state: SoulsPlay, ...cells: Cell[]) {
  return cells.reduce((before, cell, i) => {
    const after = moveSouls(
      board,
      before,
      soulStep(before, i ? 'draw' : 'start', cell),
    );
    assert.ok(after, cell);
    return after;
  }, state);
}

void test('separate parked drafts keep their orientation and retrace independently after reload', () => {
  const first = draw(startSouls(board), '0:1', '0:2', '0:3');
  const second = draw(first, '1:2', '2:2');
  const resumed = moveSouls(
    board,
    JSON.parse(JSON.stringify(second)),
    'r0/0:3',
  )!;
  const back = moveSouls(board, resumed, 'd0/0:2')!;
  assert.deepEqual(back.drafts, [
    ['0:1', '0:2'],
    ['1:2', '2:2'],
  ]);
  assert.equal(moveSouls(board, back, 'd0/1:2')?.warning, 'partner');
  assert.deepEqual(moveSouls(board, back, 'x0/0:1')?.drafts, [
    [],
    ['1:2', '2:2'],
  ]);
  assert.deepEqual(first.drafts, [['0:1', '0:2', '0:3'], []]);
});

void test('a reverse route, a blocked pair and a correction over an accepted path', () => {
  const wrong = draw(startSouls(board), '3:1', '3:0', '2:0', '1:0');
  assert.equal(wrong.warning, 'partner');
  const sealed = draw(wrong, '0:1', '1:1', '2:1', '3:1');
  assert.equal(sealed.warning, 'sealed');
  assert.deepEqual(sealed.drafts[0], ['0:1', '1:1', '2:1']);
  const accepted = draw(
    sealed,
    '3:1',
    '3:2',
    '3:3',
    '2:3',
    '1:3',
    '0:3',
    '0:2',
    '0:1',
  );
  assert.equal(accepted.paths.revision, 1);
  assert.equal(soulsSolved(accepted), false);
  const refused = draw(accepted, '0:1', '1:1', '2:1', '3:1');
  assert.equal(refused.warning, 'sealed');
  assert.deepEqual(refused.paths, accepted.paths);
  assert.equal(moveSouls(board, refused, 'd0/3:1'), null);
  assert.equal(moveSouls(board, refused, 'c1/0:1')?.paths.routes[0], null);
  const solved = draw(accepted, '1:0', '1:1', '1:2');
  assert.ok(soulsSolved(solved));
  assert.equal(moveSouls(board, solved, 's2/1:0'), null);
});

void test('other drafts occupy squares but do not constrain a completion search', () => {
  const parked = draw(startSouls(board), '1:2', '1:1', '2:1');
  const accepted = draw(
    parked,
    '0:1',
    '0:2',
    '0:3',
    '1:3',
    '2:3',
    '3:3',
    '3:2',
    '3:1',
  );
  assert.equal(accepted.paths.revision, 1);
  assert.deepEqual(accepted.drafts[1], parked.drafts[1]);
  const started = draw(accepted, '3:1');
  assert.equal(moveSouls(board, started, 'd1/2:1'), null);
  const resumed = moveSouls(board, started, 'r1/2:1')!;
  assert.equal(moveSouls(board, resumed, 'd1/3:1'), null);
});

void test('interpolation visits every square, stops at holes and never takes a diagonal', () => {
  assert.deepEqual(across('3:1', '0:1'), ['2:1', '1:1', '0:1']);
  assert.deepEqual(across('1:0', '1:3'), ['1:1', '1:2', '1:3']);
  assert.deepEqual(across('0:1', '3:2'), []);
  const holed = { ...board, mask: ['####', '#.##', '####', '####'] };
  const first = moveSouls(holed, startSouls(holed), 's0/0:1')!;
  for (const step of [
    'd0/1:1',
    'd0/2:1',
    'd0/0:1',
    'd0/1:0',
    'd0/0:1?',
    'x0/2:1',
    'r0/1:0',
    's0/3:0',
  ])
    assert.equal(moveSouls(holed, first, step), null);
});
