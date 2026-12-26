import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boardField,
  boardMoves,
  boardSize,
  boardSolved,
  generateBoard,
  settledBoard,
  slide,
  solveBoard,
} from '../lib/rite/board.ts';
import { GATE_ROW } from '../lib/rite/board-layouts.ts';
import {
  beginRiteNight,
  configureRite,
  resolveRite,
  riteAction,
  tickRite,
} from '../lib/rite/engine.ts';
import { nextDeadline } from '../lib/game/engine.ts';
import {
  newGame,
  newPlayer,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { riteHint } from '../lib/rite/hints.ts';
import { riteView } from '../lib/rite/view.ts';
import {
  BOARD_SIZES,
  type Block,
  type BoardSize,
  type BoardState,
} from '../lib/rite/types.ts';

const host = { id: 'host', host: true };
/** Past the end of a timed window. */
const DAWN = 100_000;

/** The carriage at the west edge and one block between it and the gate. */
function oneMoveBoard(size: BoardSize): Block[] {
  const y = GATE_ROW[size];
  return [
    { id: 'key', kind: 'carriage', x: 0, y, len: 2, horiz: true, key: true },
    { id: 'b0', kind: 'wood', x: size - 1, y, len: 2, horiz: false },
  ];
}
const cleared = (size: BoardSize) =>
  slide(
    oneMoveBoard(size),
    { block: 'b0', x: size - 1, y: GATE_ROW[size] + 1 },
    size,
  )!;

/** One Escape vigil of three, on its first interactive night. */
function vigil({ timed = false, sandbox = false } = {}) {
  const g = newGame('ESCAPE', 'Host');
  if (sandbox) g.sandbox = true;
  g.players = Array.from({ length: 3 }, (_, i) => ({
    ...newPlayer(`P${i}`, i + 1),
    id: `p${i}`,
    role: 'watchman',
  }));
  configureRite(g, {
    action: 'configureRite',
    config: { enabled: true, timed, patterns: ['board'], lockSeconds: 0 },
    redeal: true,
  });
  tickRite(g, 0);
  g.phase = 'night';
  g.night = 2;
  beginRiteNight(g, 0);
  return g;
}
const board = (g: Game) => g.rite!.squads[0].state as BoardState;
/** Puts `blocks` on the vigil's table, keeping its turns. */
function put(g: Game, blocks: Block[]) {
  Object.assign(board(g), {
    blocks,
    original: structuredClone(blocks),
    nightStart: structuredClone(blocks),
    par: 1,
    distance: 1,
  });
}
/** The same board as a table saved it before boards had a size. */
function savedWithoutSize(g: Game, blocks: Block[]) {
  put(g, blocks);
  delete board(g).size;
}
const phases = (g: Game, now: number) =>
  g.players.map((p) => {
    const v = riteView(g, { id: p.id, host: false }, now);
    assert.ok(v && !v.host && v.puzzle);
    return v.puzzle.phase;
  });
const act = (g: Game, id: string, c: Command, now: number) =>
  riteAction(
    g,
    { id, host: false },
    { epoch: g.rite!.epoch, night: g.night, ...c },
    now,
  );

void test('on every size the move that clears the row solves the board, and the carriage leaving is no move', () => {
  for (const size of BOARD_SIZES) {
    const blocks = oneMoveBoard(size);
    assert.equal(boardSolved(blocks), false);
    const path = solveBoard(blocks, 1000, Infinity, size)!;
    assert.equal(path.length, 1);
    assert.equal(path[0].block, 'b0');
    assert.equal(boardSolved(slide(blocks, path[0], size)!), true);
    assert.deepEqual(solveBoard(cleared(size), 1000, Infinity, size), []);
    // The board's own edge stops a piece, wherever the carriage stands.
    assert.ok(
      slide(
        cleared(size),
        { block: 'key', x: size - 2, y: GATE_ROW[size] },
        size,
      ),
    );
    assert.equal(
      slide(
        cleared(size),
        { block: 'key', x: size - 1, y: GATE_ROW[size] },
        size,
      ),
      null,
    );
    const field = boardField(blocks, 1000, size)!;
    assert.equal(field.dist[0], 1);
  }
});

void test('a block behind the carriage, or beside its row, does not hold it', () => {
  const carriage: Block = {
    id: 'key',
    kind: 'carriage',
    x: 2,
    y: 2,
    len: 2,
    horiz: true,
    key: true,
  };
  const behind: Block = {
    id: 'b0',
    kind: 'tree',
    x: 0,
    y: 1,
    len: 3,
    horiz: false,
  };
  const beside: Block = {
    id: 'b1',
    kind: 'wood',
    x: 4,
    y: 3,
    len: 2,
    horiz: false,
  };
  assert.equal(boardSolved([carriage, behind, beside]), true);
  assert.equal(boardSolved([carriage, behind, { ...beside, y: 1 }]), false);
});

void test('a perfect solve of a dealt board takes its fewest moves on every size, and none ends early', () => {
  for (const [size, minMoves, maxMoves] of [
    [5, 5, 9],
    [6, 28, 32],
    [7, 5, 12],
  ] as const) {
    const options = { size, minMoves, maxMoves };
    const dealt = generateBoard('ending', 3, options);
    assert.deepEqual(dealt, generateBoard('ending', 3, options));
    assert.equal(dealt.size, size);
    assert.ok(dealt.par >= minMoves && dealt.par <= maxMoves);
    assert.equal(dealt.blocks.find((b) => b.key)!.y, GATE_ROW[size]);
    const path = solveBoard(dealt.blocks, 200000, Infinity, size)!;
    assert.equal(path.length, dealt.par);
    let blocks = dealt.blocks;
    for (const move of path) {
      assert.equal(boardSolved(blocks), false);
      blocks = slide(blocks, move, size)!;
    }
    assert.equal(boardSolved(blocks), true);
  }
});

void test('a vigil ends on the move that clears its row: every device is done and nothing more is accepted', () => {
  for (const timed of [false, true]) {
    const g = vigil({ timed });
    put(g, oneMoveBoard(6));
    const turn = board(g).turn!;
    const now = 1000;
    act(
      g,
      turn.order[0],
      {
        action: 'riteBoardMove',
        block: 'b0',
        x: 5,
        y: 3,
        turn: turn.token,
      },
      now,
    );
    assert.equal(board(g).solved, true);
    assert.equal(board(g).distance, 0);
    assert.deepEqual(phases(g, now), ['done', 'done', 'done']);
    const after = structuredClone(board(g).blocks);
    for (const id of turn.order)
      for (const c of [
        { action: 'riteBoardMove', block: 'key', x: 4, y: 2, turn: turn.token },
        { action: 'ritePass', turn: turn.token },
      ])
        assert.throws(() => act(g, id, c, now), /could not be completed/);
    assert.throws(
      () =>
        riteAction(
          g,
          host,
          { action: 'ritePassTurn', squad: g.rite!.squads[0].id },
          now,
        ),
      /active vigil/,
    );
    assert.deepEqual(board(g).blocks, after);
    // No turn is left to time out: only the night's window still ends.
    assert.equal(nextDeadline(g, now), timed ? g.rite!.windowEnd! : null);
    tickRite(g, DAWN);
    resolveRite(g, DAWN);
    assert.equal(g.rite!.squads[0].completeNight, 2);
  }
});

void test('a vigil saved with its row already clear is done on every device before anyone moves', () => {
  for (const table of [{}, { timed: true }, { sandbox: true }]) {
    const g = vigil(table);
    savedWithoutSize(g, cleared(6));
    assert.equal(board(g).solved, false);
    // A read alone shows it, to the players and to the Storyteller.
    const saved = structuredClone(g);
    assert.deepEqual(phases(g, 1000), ['done', 'done', 'done']);
    const seen = riteView(g, host, 1000);
    assert.ok(seen?.host && seen.squads[0].state.type === 'board');
    assert.equal(seen.squads[0].state.solved, true);
    assert.deepEqual(g, saved, 'a read writes nothing');
    // The next tick saves it, once.
    assert.equal(tickRite(g, 1000), true);
    assert.equal(board(g).solved, true);
    assert.equal(board(g).distance, 0);
    assert.equal(board(g).turn!.log.length, 0);
    assert.equal(tickRite(g, 1000), false);
  }
});

void test('dawn, a passed turn and a member leaving all see a saved clear row without a tick first', () => {
  const dawn = vigil();
  savedWithoutSize(dawn, cleared(6));
  resolveRite(dawn, 1000);
  assert.equal(dawn.rite!.squads[0].completeNight, 2);
  assert.equal(dawn.rite!.status, 'complete');
  const passed = vigil();
  savedWithoutSize(passed, cleared(6));
  assert.throws(
    () =>
      riteAction(
        passed,
        host,
        { action: 'ritePassTurn', squad: passed.rite!.squads[0].id },
        1000,
      ),
    /active vigil/,
  );
});

void test('a vigil saved in the middle of a board without a size plays on as 6 by 6 and ends when its row is clear', () => {
  const g = vigil();
  savedWithoutSize(g, oneMoveBoard(6));
  // Saved counts included the carriage's own run.
  Object.assign(board(g), { par: 2, distance: 2 });
  assert.equal(boardSize(board(g)), 6);
  const token = board(g).turn!.token;
  assert.equal(tickRite(g, 1000), true);
  assert.equal(board(g).size, 6);
  assert.equal(board(g).par, 1);
  assert.equal(board(g).distance, 1);
  assert.equal(board(g).turn!.token, token);
  assert.deepEqual(phases(g, 1000).sort(), ['turn', 'wait', 'wait']);
  const hint = riteHint(g.rite!.squads[0]) as { block: string };
  act(
    g,
    board(g).turn!.order[0],
    { action: 'riteBoardMove', ...hint, turn: token },
    1000,
  );
  assert.deepEqual(phases(g, 1000), ['done', 'done', 'done']);
  // Uncertified distances stay unknown, and settling twice changes nothing.
  const unknown = { ...board(vigil()), distance: null };
  delete unknown.size;
  const settled = settledBoard(unknown);
  assert.equal(settled.distance, null);
  assert.equal(settledBoard(settled), settled);
});

void test('a vigil moves pieces by the size of its own board', () => {
  const g = vigil();
  put(g, oneMoveBoard(7));
  board(g).size = 7;
  const turn = board(g).turn!;
  const [first] = boardMoves(board(g).blocks, 7).filter(
    (m) => m.move.block === 'b0' && m.move.y === 5,
  );
  act(
    g,
    turn.order[0],
    { action: 'riteBoardMove', ...first.move, turn: turn.token },
    1000,
  );
  assert.equal(board(g).solved, true);
});

void test('a prepared board that is already clear gives way to a new one before the vigils open', () => {
  const g = newGame('READY', 'Host');
  g.players = Array.from({ length: 3 }, (_, i) => newPlayer(`P${i}`, i + 1));
  configureRite(g, {
    action: 'configureRite',
    config: { enabled: true, patterns: ['board'] },
    redeal: true,
  });
  tickRite(g, 0);
  const r = g.rite!,
    [key] = Object.keys(r.prepared!);
  assert.equal((r.prepared![key] as BoardState).size, 6);
  assert.equal(tickRite(g, 0), false);
  const old = r.prepared![key] as BoardState;
  Object.assign(old, { par: 1, distance: 1, blocks: cleared(6) });
  delete old.size;
  assert.equal(tickRite(g, 0), true);
  const fresh = r.prepared![key] as BoardState;
  assert.equal(boardSolved(fresh.blocks), false);
  assert.ok(fresh.par >= 1);
});
