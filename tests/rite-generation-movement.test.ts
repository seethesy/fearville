import test from 'node:test';
import assert from 'node:assert/strict';
import { PUZZLE_BANK } from '../lib/rite/bank-data.ts';
import { preparedPuzzle } from '../lib/rite/bank.ts';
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
import { decodeLab, encodeLab } from '../lib/rite/lab-code.ts';
import { shuffle, rng } from '../lib/rite/random.ts';
import {
  DEFAULT_GENERATION,
  DIFFICULTIES,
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

void test('the Escape catalogue contains playable, optimal certificates', () => {
  const count = (size: BoardSize) =>
    PUZZLE_BANK.board.filter((entry) => entry.puzzle.size === size).length;
  assert.equal(count(5), 48);
  assert.equal(count(6), 80);
  assert.equal(PUZZLE_BANK.board.length, 128);
  PUZZLE_BANK.board.forEach((entry, index) => {
    const size = boardSize(entry.puzzle);
    validBoard(entry.puzzle.blocks, size);
    assert.equal(entry.solution.length, entry.puzzle.par);
    let blocks = entry.puzzle.blocks;
    for (const move of entry.solution) {
      assert.equal(boardSolved(blocks), false);
      const next = slide(blocks, move, size);
      assert.ok(next, 'Stored Escape certificate must play back legally');
      blocks = next;
    }
    assert.ok(boardSolved(blocks));
    // The generator proves every board; a sample is solved again here.
    if (index % 8 === 0) solveAndPlayBoard(entry.puzzle);
  });
});

// The generator script proves every stored board with a fresh solve and an
// exhaustive search; here every board is played back and a few are solved.
void test('the Laboratory catalogue holds 24 distinct boards of every size, each with a solution that plays back', () => {
  assert.equal(LAB_SIZES.length, 10);
  assert.equal(PUZZLE_BANK.lab.length, STORED_LAB_SIZES.length * 24);
  assert.equal(
    new Set(PUZZLE_BANK.lab.map((entry) => entry.vials)).size,
    PUZZLE_BANK.lab.length,
  );
  for (const size of STORED_LAB_SIZES) {
    const entries = PUZZLE_BANK.lab.filter(
      (entry) => entry.colors === size.colors && entry.units === size.units,
    );
    assert.equal(entries.length, 24, sizeName(size));
    // The last pours of a longest solution give every lower par, so several
    // boards of each size reach its most pours. Five different boards of the
    // smallest size do.
    const longest = entries.filter(
      (entry) => decodeLab(entry).solution.length === size.maxMoves,
    );
    assert.ok(longest.length >= 5, `${sizeName(size)}: ${longest.length}`);
    for (const [i, entry] of entries.entries()) {
      const { vials, solution } = decodeLab(entry);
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
      assert.deepEqual(encodeLab(vials, solution), {
        vials: entry.vials,
        solution: entry.solution,
      });
      if (i % 8 === 0)
        assert.equal(solveLab(vials, 200000)?.length, solution.length);
    }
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
      const { vials, par } = preparedPuzzle('lab', `exhaustive-${seed}`, size);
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
      const lab = preparedPuzzle('lab', `par-${moves}`, {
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
      const dealt = preparedPuzzle('lab', `play-${game}`, size).vials;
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

void test('each movement difficulty supports both endpoints and reproducible, exact par', () => {
  for (const difficulty of DIFFICULTIES) {
    const profile = DEFAULT_GENERATION.profiles[difficulty];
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
      const seed = `endpoint-${difficulty}-${endpoint}`;
      const board = preparedPuzzle('board', seed, boardOptions);
      const lab = preparedPuzzle('lab', seed, labOptions);
      // The deepest 6 by 6 boards need 31 moves; a request for 32 gets those.
      assert.equal(board.par, Math.min(31, boardOptions.minMoves));
      assert.equal(lab.par, labOptions.minMoves);
      assert.deepEqual(board, preparedPuzzle('board', seed, boardOptions));
      assert.deepEqual(lab, preparedPuzzle('lab', seed, labOptions));
      solveAndPlayBoard(board);
      solveAndPlayLab(lab, profile.lab);
    }
    for (let index = 0; index < 12; index++) {
      const seed = `profile-${difficulty}-${index}`;
      const board = preparedPuzzle('board', seed, profile.board);
      const lab = preparedPuzzle('lab', seed, profile.lab);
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
    const board = preparedPuzzle('board', `diversity-${seed}`, {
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
    const lab = preparedPuzzle('lab', `diversity-${seed}`, {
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
  for (const difficulty of DIFFICULTIES) {
    const profile = DEFAULT_GENERATION.profiles[difficulty];
    const seed = `offline-${difficulty}`;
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
    preparedPuzzle('board', 'legacy-prepared'),
    preparedPuzzle(
      'board',
      'legacy-prepared',
      DEFAULT_GENERATION.profiles.hard.board,
    ),
  );
  assert.deepEqual(
    preparedPuzzle('lab', 'legacy-prepared'),
    preparedPuzzle(
      'lab',
      'legacy-prepared',
      DEFAULT_GENERATION.profiles.hard.lab,
    ),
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
  // Nothing deals 7 by 7 boards, so none are stored.
  assert.throws(
    () => preparedPuzzle('board', 'invalid', { size: 7 }),
    /No certified Escape puzzle/,
  );
  assert.throws(
    () => preparedPuzzle('board', 'invalid', { maxMoves: 33 }),
    /catalogue supports/,
  );
  assert.throws(
    () => preparedPuzzle('board', 'invalid', { maxRemovedBlocks: 4 }),
    /catalogue supports/,
  );
  assert.throws(
    () => preparedPuzzle('lab', 'invalid', { colors: 5 }),
    /catalogue supports/,
  );
  assert.throws(
    () => preparedPuzzle('lab', 'invalid', { emptyVials: 1 }),
    /catalogue supports/,
  );
  assert.throws(
    () =>
      preparedPuzzle('lab', 'invalid', {
        colors: 4,
        minMoves: 1,
        maxMoves: 15,
      }),
    /at most 14 pours for 4 liquids of 4 units/,
  );
  assert.throws(
    () => preparedPuzzle('lab', 'invalid', { units: 3 }),
    /catalogue supports/,
  );
});

void test('prepared movement states never mutate their offline certificates or another deal', () => {
  const board = preparedPuzzle('board', 'isolated');
  const lab = preparedPuzzle('lab', 'isolated');
  const beforeBoard = structuredClone(board);
  const beforeLab = structuredClone(lab);
  board.blocks[0].x = -99;
  board.original[0].kind = 'wood';
  lab.vials[0].layers.push(99);
  lab.original[0].layers.push(99);
  lab.nightStart[0].layers.push(99);
  assert.deepEqual(preparedPuzzle('board', 'isolated'), beforeBoard);
  assert.deepEqual(preparedPuzzle('lab', 'isolated'), beforeLab);
});

void test('a request for more moves than a size has gets its deepest boards, never an error', () => {
  for (const [size, deepest] of [
    [5, 18],
    [6, 31],
  ] as const)
    for (const minMoves of [10, 14, 20, 32]) {
      for (let i = 0; i < 6; i++) {
        const board = preparedPuzzle('board', `deep-${i}`, {
          size,
          minMoves,
          maxMoves: 32,
          maxRemovedBlocks: 3,
        });
        assert.equal(board.size, size);
        assert.equal(boardSolved(board.blocks), false);
        assert.ok(board.par >= Math.min(minMoves, deepest));
      }
    }
});

void test('the 5 by 5 catalogue gives every Easy move count many different layouts', () => {
  for (let moves = 5; moves <= 9; moves++) {
    const layouts = new Set(
      Array.from({ length: 80 }, (_, i) =>
        preparedPuzzle('board', `easy-${i}`, {
          size: 5,
          minMoves: moves,
          maxMoves: moves,
        })
          .blocks.map((b) => `${b.x}${b.y}${b.len}${b.horiz}`)
          .sort()
          .join('|'),
      ),
    );
    assert.ok(layouts.size >= 24, `${layouts.size} layouts at ${moves} moves`);
  }
});
