import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PUZZLE_BANK } from '../lib/rite/bank-data.ts';
import {
  levelPuzzle,
  nightPuzzle,
  offeredLevels,
  storedBoards,
} from '../lib/rite/bank.ts';
import {
  BOARD_PAR,
  boardGenerationOptions,
  boardSize,
  boardSolved,
  generateBoard,
  slide,
  solveBoard,
} from '../lib/rite/board.ts';
import {
  LAB_COLORS,
  LAB_EMPTY,
  LAB_PAR,
  LAB_SIZES,
  LAB_UNITS,
  NIGHT_LAB_SIZE,
  STORED_LAB_SIZES,
  generateLab,
  labGenerationOptions,
  labSolved,
  pour,
  solveLab,
  vialLocked,
  vialUnits,
  type LabSize,
} from '../lib/rite/lab.ts';
import { GATE_ROW } from '../lib/rite/board-layouts.ts';
import { decodeBoard, encodeBoard } from '../lib/rite/board-code.ts';
import { decodeLab, encodeLab } from '../lib/rite/lab-code.ts';
import {
  BOARD_SIZE_BY_LEVEL,
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  ESCAPE_MOVES,
  LEVELS,
} from '../lib/rite/levels.ts';
import { sameEscape, sameLaboratory } from '../lib/rite/same-puzzle.ts';
import { shuffle, rng } from '../lib/rite/random.ts';
import {
  DEFAULT_GENERATION,
  NIGHT_LEVELS,
  nightLabOptions,
} from '../lib/rite/generation-settings.ts';
import type {
  Block,
  BoardSize,
  BoardState,
  LabState,
  Vial,
} from '../lib/rite/types.ts';

function validBoard(blocks: Block[], size: BoardSize) {
  assert.equal(new Set(blocks.map((block) => block.id)).size, blocks.length);
  const keys = blocks.filter((block) => block.key);
  assert.equal(keys.length, 1);
  assert.equal(keys[0].horiz, true);
  assert.equal(keys[0].y, GATE_ROW[size]);
  const occupied = new Set<number>();
  for (const block of blocks) {
    assert.ok([2, 3].includes(block.len));
    for (let i = 0; i < block.len; i++) {
      const x = block.x + (block.horiz ? i : 0);
      const y = block.y + (block.horiz ? 0 : i);
      assert.ok(Number.isInteger(x) && x >= 0 && x < size);
      assert.ok(Number.isInteger(y) && y >= 0 && y < size);
      assert.ok(!occupied.has(y * size + x), 'Blocks must never overlap');
      occupied.add(y * size + x);
    }
  }
}

type Size = Pick<LabSize, 'colors' | 'units'>;
function validLab(vials: Vial[], { colors, units }: Size) {
  assert.equal(vials.length, colors + LAB_EMPTY);
  assert.equal(new Set(vials.map((vial) => vial.id)).size, vials.length);
  const counts = new Map<number, number>();
  for (const vial of vials) {
    assert.equal(vial.units, units === LAB_UNITS ? undefined : units);
    assert.ok(vial.layers.length <= units);
    assert.ok(
      Number.isInteger(vial.shape) && vial.shape >= 0 && vial.shape < 7,
    );
    for (const color of vial.layers) {
      assert.ok(Number.isInteger(color) && color >= 0 && color < 10);
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
  }
  assert.equal(counts.size, colors);
  assert.ok([...counts.values()].every((count) => count === units));
}
const sizeName = ({ colors, units }: Size) => `${colors} x ${units}`;

function solveAndPlayBoard(puzzle: BoardState) {
  const size = boardSize(puzzle);
  validBoard(puzzle.blocks, size);
  assert.equal(boardSolved(puzzle.blocks), false);
  assert.equal(puzzle.solved, false);
  assert.deepEqual(puzzle.original, puzzle.blocks);
  const path = solveBoard(puzzle.blocks, 200000, Infinity, size);
  assert.ok(path);
  assert.equal(path.length, puzzle.par);
  assert.equal(puzzle.distance, puzzle.par);
  let blocks = puzzle.blocks;
  for (const move of path) {
    const next = slide(blocks, move, size);
    assert.ok(next);
    blocks = next;
  }
  validBoard(blocks, size);
  assert.equal(boardSolved(blocks), true);
}

function solveAndPlayLab(puzzle: LabState, size: Size) {
  validLab(puzzle.vials, size);
  assert.equal(labSolved(puzzle.vials), false);
  assert.equal(puzzle.solved, false);
  assert.deepEqual(puzzle.original, puzzle.vials);
  assert.deepEqual(puzzle.nightStart, puzzle.vials);
  const path = solveLab(puzzle.vials, 200000);
  assert.ok(path);
  assert.equal(path.length, puzzle.par);
  assert.equal(puzzle.distance, puzzle.par);
  let vials = puzzle.vials;
  for (const move of path) {
    const next = pour(vials, move);
    assert.ok(next);
    vials = next;
  }
  validLab(vials, size);
  assert.equal(labSolved(vials), true);
}

const sampled = (index: number) => index % 24 === 0;

// The generator script proves every stored board with a fresh solve; here
// every board is played back and a sample is solved again.
void test('every stored Escape board plays back to a clear way in its shortest known solution', () => {
  const families = [...PUZZLE_BANK.levels.board, ...PUZZLE_BANK.night.board];
  for (const { size, boards } of families)
    for (const [i, code] of boards.entries()) {
      const { blocks: start, solution } = decodeBoard(code);
      validBoard(start, size);
      let blocks = start;
      for (const move of solution) {
        assert.equal(boardSolved(blocks), false);
        const next = slide(blocks, move, size);
        assert.ok(next, 'Stored Escape certificate must play back legally');
        blocks = next;
      }
      assert.ok(boardSolved(blocks));
      assert.equal(encodeBoard(start, solution), code);
      if (sampled(i))
        assert.equal(
          solveBoard(start, 200000, Infinity, size)?.length,
          solution.length,
        );
    }
});

void test('no two Escape boards of the levels are the same board turned over or under other names', () => {
  const all = PUZZLE_BANK.levels.board.flatMap(({ size, boards }) =>
    boards.map((code) => sameEscape({ size, ...decodeBoard(code) })),
  );
  assert.equal(new Set(all).size, all.length);
});

void test('every stored Laboratory board plays back, and no two of a size are alike', () => {
  assert.equal(LAB_SIZES.length, 10);
  for (const family of PUZZLE_BANK.levels.lab) {
    const size = STORED_LAB_SIZES.find(
      ({ colors, units }) => colors === family.colors && units === family.units,
    )!;
    const known = new Set<string>();
    for (const [i, code] of family.boards.entries()) {
      const { vials, solution } = decodeLab(code, family);
      validLab(vials, size);
      assert.ok(solution.length >= size.minMoves);
      assert.ok(solution.length <= size.maxMoves);
      let board = vials;
      for (const move of solution) {
        assert.equal(labSolved(board), false);
        const next = pour(board, move);
        assert.ok(next, 'Stored Laboratory certificate must play back legally');
        board = next;
      }
      assert.ok(labSolved(board));
      assert.equal(encodeLab(vials, solution), code);
      known.add(sameLaboratory(vials));
      if (sampled(i))
        assert.equal(solveLab(vials, 200000)?.length, solution.length);
    }
    assert.equal(known.size, family.boards.length, sizeName(size));
  }
});

void test('each level has its stock of boards, and offers no level without one', () => {
  for (const level of LEVELS)
    for (const kind of ['board', 'lab'] as const)
      assert.ok(
        storedBoards(kind, level) >= (level < 7 ? 200 : 100),
        `${kind} ${level}: ${storedBoards(kind, level)}`,
      );
  assert.deepEqual(offeredLevels('board'), LEVELS);
  assert.deepEqual(offeredLevels('lab'), LEVELS);
  assert.deepEqual(offeredLevels('grid'), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(offeredLevels('ritual'), [1, 2, 3, 4, 5, 6]);
});

void test('one puzzle under other names is known again', () => {
  const board = decodeBoard(PUZZLE_BANK.levels.board[2].boards[0]).blocks;
  const over = board
    .map((b, i) => ({
      ...b,
      id: b.key ? b.id : `other-${i}`,
      y: b.horiz ? 6 - b.y : 7 - b.len - b.y,
    }))
    .reverse();
  assert.equal(
    sameEscape({ size: 7, blocks: over }),
    sameEscape({ size: 7, blocks: board }),
  );
  // A 6 by 6 board has its gate off the middle, so it has no such twin.
  const [a, b] = [PUZZLE_BANK.night.board[0].boards[0], '222h004h.'].map(
    (code) => sameEscape({ size: 6, blocks: decodeBoard(code).blocks }),
  );
  assert.notEqual(a, b);
  for (const family of PUZZLE_BANK.levels.lab)
    for (const code of family.boards.slice(0, 12)) {
      const { vials, solution } = decodeLab(code, family);
      const at = (n: number) =>
        solution.slice(0, n).reduce((all, move) => pour(all, move)!, vials);
      const random = rng(code);
      const names = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], random);
      for (const board of [vials, at(3), at(solution.length - 1)]) {
        const renamed = shuffle(board, random).map((vial, i) => ({
          ...vial,
          id: `x${i}`,
          layers: vial.layers.map((c) => names[c]),
        }));
        assert.equal(sameLaboratory(renamed), sameLaboratory(board));
      }
      assert.notEqual(sameLaboratory(at(1)), sameLaboratory(vials));
    }
});

// The vigils' stored boards are their own, so what a table is dealt for its
// seed never changes when the Puzzle Room gains boards or its levels move.
void test('a vigil is dealt the same boards for the same seeds', () => {
  const dealt: Record<string, string> = {};
  const ranges = {
    easy: { minMoves: 5, maxMoves: 9, maxRemovedBlocks: 3 },
    standard: { minMoves: 14, maxMoves: 20, maxRemovedBlocks: 1 },
    hard: { minMoves: 28, maxMoves: 32, maxRemovedBlocks: 0 },
  };
  for (const name of DIFFICULTIES)
    for (const kind of ['board', 'lab'] as const) {
      const profile = DEFAULT_GENERATION.levels[DIFFICULTY_LEVEL[name]];
      const print = createHash('sha256');
      for (let i = 0; i < 60; i++) {
        const seed = `night-${i}:v1:${kind}:0`;
        const state =
          kind === 'board'
            ? nightPuzzle('board', seed, { ...ranges[name], size: 6 })
            : nightPuzzle('lab', seed, nightLabOptions(profile));
        print.update(JSON.stringify(state));
      }
      dealt[`${kind} ${name}`] = print.digest('hex').slice(0, 16);
    }
  assert.deepEqual(dealt, {
    'board easy': '4966f236751321cb',
    'lab easy': '89a4715f074d2685',
    'board standard': '99a6af527b882c5f',
    'lab standard': '7095b2b460a9237b',
    'board hard': '1d8508bbccb36ca6',
    'lab hard': '6bd4df52314a84f0',
  });
});

void test('fifty seeds of every level give a board of its size, in its range and never the same twice running', () => {
  for (const level of LEVELS) {
    const { board, lab } = DEFAULT_GENERATION.levels[level];
    const size = BOARD_SIZE_BY_LEVEL[level];
    const boards = new Set<string>();
    const labs = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const escape = levelPuzzle('board', `fifty-${seed}`, { ...board, size });
      const pours = levelPuzzle('lab', `fifty-${seed}`, lab);
      assert.equal(escape.size, size);
      assert.ok(escape.par >= ESCAPE_MOVES[level][0]);
      assert.ok(escape.par <= ESCAPE_MOVES[level][1]);
      assert.ok(pours.par >= lab.minMoves && pours.par <= lab.maxMoves);
      validBoard(escape.blocks, size);
      validLab(pours.vials, lab);
      boards.add(sameEscape(escape));
      labs.add(sameLaboratory(pours.vials));
      if (seed % 10 === 0) {
        solveAndPlayBoard(escape);
        solveAndPlayLab(pours, lab);
      }
    }
    assert.ok(boards.size >= 35, `level ${level}: ${boards.size} boards`);
    assert.ok(labs.size >= 35, `level ${level}: ${labs.size} laboratories`);
  }
});

void test('an exhaustive search without the solver’s shortcuts finds the same fewest pours', () => {
  const fewest = (start: Vial[]) => {
    const key = (vials: Vial[]) =>
      vials
        .map((vial) => vial.layers.join())
        .sort()
        .join('|');
    const seen = new Set([key(start)]);
    let boards = [start];
    for (let pours = 0; boards.length; pours++) {
      if (boards.some(labSolved)) return pours;
      const next: Vial[][] = [];
      for (const vials of boards)
        for (const from of vials)
          for (const to of vials) {
            const after = pour(vials, { from: from.id, to: to.id });
            if (!after || seen.has(key(after))) continue;
            seen.add(key(after));
            next.push(after);
          }
      boards = next;
    }
    return null;
  };
  for (const size of LAB_SIZES.slice(0, 2))
    for (let seed = 0; seed < 12; seed++) {
      const { vials, par } = levelPuzzle('lab', `exhaustive-${seed}`, size);
      assert.equal(fewest(vials), par, sizeName(size));
    }
});

void test('every size generates twenty solvable boards with the fewest pours in its range', () => {
  for (const size of LAB_SIZES)
    for (let seed = 0; seed < 20; seed++) {
      const lab = generateLab(`sizes-${seed}`, 3, size);
      assert.ok(
        lab.par >= size.minMoves && lab.par <= size.maxMoves,
        `${sizeName(size)}: ${lab.par}`,
      );
      solveAndPlayLab(lab, size);
    }
});

void test('every stored size deals each number of pours in its range', () => {
  for (const size of STORED_LAB_SIZES)
    for (let moves = size.minMoves; moves <= size.maxMoves; moves++) {
      const lab = levelPuzzle('lab', `par-${moves}`, {
        ...size,
        minMoves: moves,
        maxMoves: moves,
      });
      assert.equal(lab.par, moves);
      solveAndPlayLab(lab, size);
    }
});

void test('at every size no pour overfills a vial and a full vial of one liquid stays shut', () => {
  for (const size of LAB_SIZES) {
    const random = rng(`play-${sizeName(size)}`);
    let locked = 0;
    for (let game = 0; game < 4; game++) {
      const dealt = levelPuzzle('lab', `play-${game}`, size).vials;
      let vials = dealt;
      const moves = vials.flatMap((from) =>
        vials.map((to) => ({ from: from.id, to: to.id })),
      );
      const step = (next: Vial[] | null) => {
        if (!next) return;
        vials = next;
        validLab(vials, size);
        for (const vial of vials.filter(vialLocked)) {
          assert.equal(vial.layers.length, vialUnits(vial));
          locked++;
          for (const to of vials)
            assert.equal(pour(vials, { from: vial.id, to: to.id }), null);
        }
      };
      for (let turn = 0; turn < 30; turn++)
        step(
          shuffle(moves, random)
            .map((move) => pour(vials, move))
            .find(Boolean) ?? null,
        );
      vials = dealt;
      for (const move of solveLab(dealt, 200000)!) step(pour(vials, move));
      assert.ok(labSolved(vials));
    }
    assert.ok(locked > 0, sizeName(size));
  }
});

void test('a vigil supports both endpoints of every night level and reproducible, exact par', () => {
  for (const level of NIGHT_LEVELS) {
    const { board: range } = DEFAULT_GENERATION.levels[level];
    const profile = {
      board: range,
      lab: {
        ...NIGHT_LAB_SIZE,
        ...nightLabOptions(DEFAULT_GENERATION.levels[level]),
      },
    };
    for (const endpoint of ['minMoves', 'maxMoves'] as const) {
      const boardOptions = {
        ...profile.board,
        minMoves: profile.board[endpoint],
        maxMoves: profile.board[endpoint],
      };
      const labOptions = {
        ...profile.lab,
        minMoves: profile.lab[endpoint],
        maxMoves: profile.lab[endpoint],
      };
      const seed = `endpoint-${level}-${endpoint}`;
      const board = nightPuzzle('board', seed, boardOptions);
      const lab = nightPuzzle('lab', seed, labOptions);
      // The deepest 6 by 6 boards need 31 moves; a request for 32 gets those.
      assert.equal(board.par, Math.min(31, boardOptions.minMoves));
      assert.equal(lab.par, labOptions.minMoves);
      assert.deepEqual(board, nightPuzzle('board', seed, boardOptions));
      assert.deepEqual(lab, nightPuzzle('lab', seed, labOptions));
      solveAndPlayBoard(board);
      solveAndPlayLab(lab, profile.lab);
    }
    for (let index = 0; index < 12; index++) {
      const seed = `profile-${level}-${index}`;
      const board = nightPuzzle('board', seed, profile.board);
      const lab = nightPuzzle('lab', seed, profile.lab);
      assert.ok(
        board.par >= profile.board.minMoves &&
          board.par <= profile.board.maxMoves,
      );
      assert.ok(
        lab.par >= profile.lab.minMoves && lab.par <= profile.lab.maxMoves,
      );
    }
  }
});

void test('short puzzles vary structurally without counting skins, labels or vial order', () => {
  const boards = new Set<string>();
  const laboratories = new Set<string>();
  for (let seed = 0; seed < 64; seed++) {
    const board = nightPuzzle('board', `diversity-${seed}`, {
      minMoves: 1,
      maxMoves: 1,
      maxRemovedBlocks: 3,
    });
    // Ignore IDs, skins and movable positions; distinct fixed lanes and
    // blocker lengths require genuinely different spatial arrangements.
    boards.add(
      board.blocks
        .map((block) =>
          [
            block.horiz ? 'h' : 'v',
            block.horiz ? block.y : block.x,
            block.len,
            !!block.key,
          ].join(':'),
        )
        .sort()
        .join('|'),
    );
    const lab = levelPuzzle('lab', `diversity-${seed}`, {
      ...LAB_SIZES[1],
      minMoves: 5,
      maxMoves: 5,
    });
    // Normalize every vial's colors by first appearance, then sort vials.
    // This deliberately undercounts variety: different palettes, shapes,
    // vial permutations or cross-vial color relationships cannot inflate it.
    laboratories.add(
      lab.vials
        .map((vial) => {
          const labels = new Map<number, number>();
          return vial.layers
            .map((color) => {
              if (!labels.has(color)) labels.set(color, labels.size);
              return labels.get(color);
            })
            .join('');
        })
        .sort()
        .join('|'),
    );
    assert.equal(solveBoard(board.blocks, 200000)?.length, 1);
    assert.equal(solveLab(lab.vials, 200000)?.length, 5);
  }
  assert.ok(boards.size >= 20, `${boards.size} distinct Escape geometries`);
  assert.ok(
    laboratories.size >= 6,
    `${laboratories.size} distinct liquid arrangements`,
  );
});

void test('offline generators honor difficulty settings and keep legacy defaults', () => {
  assert.deepEqual(BOARD_PAR, [28, 32]);
  assert.deepEqual(LAB_PAR, [28, 35]);
  assert.equal(LAB_COLORS, 10);
  assert.equal(LAB_EMPTY, 2);
  for (const level of [2, 4, 6] as const) {
    const profile = DEFAULT_GENERATION.levels[level];
    const seed = `offline-${level}`;
    const board = generateBoard(seed, 3, profile.board);
    const lab = generateLab(seed, 3, profile.lab);
    assert.deepEqual(board, generateBoard(seed, 3, profile.board));
    assert.deepEqual(lab, generateLab(seed, 3, profile.lab));
    assert.ok(
      board.par >= profile.board.minMoves &&
        board.par <= profile.board.maxMoves,
    );
    assert.ok(
      lab.par >= profile.lab.minMoves && lab.par <= profile.lab.maxMoves,
    );
    solveAndPlayBoard(board);
    solveAndPlayLab(lab, profile.lab);
  }
  const board = generateBoard('legacy-defaults', 3);
  const lab = generateLab('legacy-defaults', 3);
  assert.ok(board.par >= BOARD_PAR[0] && board.par <= BOARD_PAR[1]);
  assert.ok(lab.par >= LAB_PAR[0] && lab.par <= LAB_PAR[1]);
  solveAndPlayBoard(board);
  solveAndPlayLab(lab, { colors: LAB_COLORS, units: LAB_UNITS });
  assert.deepEqual(
    nightPuzzle('board', 'legacy-prepared'),
    nightPuzzle('board', 'legacy-prepared', DEFAULT_GENERATION.levels[6].board),
  );
  assert.deepEqual(
    nightPuzzle('lab', 'legacy-prepared'),
    nightPuzzle('lab', 'legacy-prepared', DEFAULT_GENERATION.levels[6].lab),
  );
});

void test('movement generation rejects invalid settings and fails within explicit search budgets', () => {
  for (const options of [
    { minMoves: 0 },
    { minMoves: NaN },
    { maxMoves: Infinity },
    { minMoves: 5, maxMoves: 4 },
    { candidateLimit: 0 },
    { candidateLimit: 129 },
    { searchLimit: 99 },
    { searchLimit: 200001 },
  ]) {
    assert.throws(() => boardGenerationOptions(options));
    assert.throws(() => labGenerationOptions(options));
  }
  assert.throws(() => boardGenerationOptions({ maxRemovedBlocks: 1.5 }));
  assert.throws(() => labGenerationOptions({ colors: 11 }));
  assert.throws(() => labGenerationOptions({ colors: 2 }));
  assert.throws(() => labGenerationOptions({ units: 2 }), /Units per vial/);
  assert.throws(() => labGenerationOptions({ units: 7 }), /Units per vial/);
  assert.throws(() => labGenerationOptions({ minMoves: 54 }));
  assert.throws(() => labGenerationOptions({ emptyVials: 0 }));
  for (let repeat = 0; repeat < 2; repeat++) {
    assert.throws(
      () =>
        generateBoard('exhaustion', 3, {
          minMoves: 40,
          maxMoves: 40,
          candidateLimit: 1,
          searchLimit: 100,
        }),
      /within the generation budget/,
    );
    assert.throws(
      () =>
        generateLab('exhaustion', 3, {
          minMoves: 40,
          maxMoves: 40,
          colors: 3,
          candidateLimit: 1,
          searchLimit: 100,
        }),
      /within the generation budget/,
    );
  }
  assert.throws(
    () => boardGenerationOptions({ size: 8 as BoardSize }),
    /board size/,
  );
  assert.throws(() => boardGenerationOptions({ maxMoves: 61 }));
  // Vigils have no boards of other sizes.
  assert.throws(
    () => nightPuzzle('board', 'invalid', { size: 7 }),
    /No certified Escape puzzle/,
  );
  assert.throws(
    () => nightPuzzle('lab', 'invalid', { ...LAB_SIZES[0] }),
    /catalogue supports/,
  );
  assert.throws(
    () => levelPuzzle('lab', 'invalid', { colors: 5 }),
    /catalogue supports/,
  );
  assert.throws(
    () => levelPuzzle('lab', 'invalid', { emptyVials: 1 }),
    /catalogue supports/,
  );
  assert.throws(
    () =>
      levelPuzzle('lab', 'invalid', {
        colors: 4,
        minMoves: 1,
        maxMoves: 15,
      }),
    /at most 14 pours for 4 liquids of 4 units/,
  );
  assert.throws(
    () => levelPuzzle('lab', 'invalid', { units: 3 }),
    /catalogue supports/,
  );
});

void test('prepared movement states never mutate their offline certificates or another deal', () => {
  const board = nightPuzzle('board', 'isolated');
  const lab = nightPuzzle('lab', 'isolated');
  const beforeBoard = structuredClone(board);
  const beforeLab = structuredClone(lab);
  board.blocks[0].x = -99;
  board.original[0].kind = 'wood';
  lab.vials[0].layers.push(99);
  lab.original[0].layers.push(99);
  lab.nightStart[0].layers.push(99);
  assert.deepEqual(nightPuzzle('board', 'isolated'), beforeBoard);
  assert.deepEqual(nightPuzzle('lab', 'isolated'), beforeLab);
});

void test('a request for more moves than a size has gets its deepest boards, never an error', () => {
  for (const [size, deepest] of [
    [5, 9],
    [6, 32],
    [7, 60],
  ] as const)
    for (const minMoves of [10, 14, 20, 32, 60])
      for (let i = 0; i < 6; i++) {
        const board = levelPuzzle('board', `deep-${i}`, {
          size,
          minMoves,
          maxMoves: 60,
        });
        assert.equal(board.size, size);
        assert.equal(boardSolved(board.blocks), false);
        assert.ok(board.par >= Math.min(minMoves, deepest));
      }
  assert.equal(nightPuzzle('board', 'deep', { minMoves: 32 }).par, 31);
});

void test('a range with few boards of its own is dealt from longer ones', () => {
  for (const moves of [1, 2, 8, 19, 33]) {
    const layouts = new Set<string>();
    const size = moves < 10 ? 5 : moves < 33 ? 6 : 7;
    for (let i = 0; i < 80; i++) {
      const board = levelPuzzle('board', `few-${i}`, {
        size,
        minMoves: moves,
        maxMoves: moves,
      });
      assert.equal(board.par, moves);
      if (i < 4) solveAndPlayBoard(board);
      layouts.add(sameEscape(board));
    }
    assert.ok(layouts.size >= 20, `${layouts.size} layouts at ${moves} moves`);
  }
});
