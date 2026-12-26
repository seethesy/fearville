// Offline only: certify varied puzzles and their optimal paths. Live requests
// take suffixes of these paths, so difficulty changes never need a solver.
import { writeFileSync } from 'node:fs';
import {
  boardCandidate,
  boardSize,
  boardSolved,
  generateBoard,
  slide,
  solveBoard,
} from '../lib/rite/board.ts';
import { decodeLab, encodeLab } from '../lib/rite/lab-code.ts';
import {
  STORED_LAB_SIZES,
  labCandidate,
  labSolved,
  pour,
  solveLab,
} from '../lib/rite/lab.ts';

const check = (ok, message) => {
  if (!ok) throw Error(`Laboratory certification failed: ${message}`);
};
// The vials' contents in a fixed order: two boards that differ only in where
// their vials stand are the same position.
const position = (vials) =>
  vials
    .map((vial) => vial.layers.join())
    .sort()
    .join('|');
const orders = (items) =>
  items.length < 2
    ? [items]
    : items.flatMap((item) =>
        orders(items.filter((other) => other !== item)).map((rest) => [
          item,
          ...rest,
        ]),
      );
// The same text for two boards that differ only in which liquid is which.
// Only the smallest sizes are likely to repeat a board, so only they are
// compared this closely.
function boardKey(vials, colors) {
  const liquids = [...new Set(vials.flatMap((vial) => vial.layers))];
  if (colors > 4) return position(vials);
  return orders(liquids)
    .map((order) =>
      position(
        vials.map((vial) => ({
          layers: vial.layers.map((color) => order.indexOf(color)),
        })),
      ),
    )
    .sort()[0];
}
// The fewest pours by trying every pour from every position, one step at a
// time. It shares only the pour rule and the goal with the solver, so the two
// agreeing shows that the solver's shortcuts lose nothing.
function fewestPours(start) {
  const seen = new Set([position(start)]);
  let boards = [start];
  for (let pours = 0; boards.length; pours++) {
    if (boards.some(labSolved)) return pours;
    const next = [];
    for (const vials of boards)
      for (const from of vials)
        for (const to of vials) {
          const after = pour(vials, { from: from.id, to: to.id });
          if (!after) continue;
          const key = position(after);
          if (seen.has(key)) continue;
          seen.add(key);
          next.push(after);
        }
    boards = next;
  }
  return null;
}
// Reads the stored text back, as a deal does, and proves the board from it.
function certifyLab(entry, { colors, units, minMoves, maxMoves }) {
  const { vials, solution } = decodeLab(entry);
  check(vials.length === colors + 2, 'wrong number of vials');
  check(
    vials.every((vial) => vial.layers.length <= units),
    'an overfilled vial',
  );
  const layers = vials.flatMap((vial) => vial.layers);
  for (let color = 0; color < colors; color++)
    check(
      layers.filter((c) => c === color).length === units,
      'a liquid that does not fill one vial',
    );
  check(layers.length === colors * units, 'an unknown liquid');
  check(
    solution.length >= minMoves && solution.length <= maxMoves,
    'a solution of the wrong length',
  );
  let board = vials;
  for (const move of solution) {
    check(!labSolved(board), 'solved before its last pour');
    board = pour(board, move);
    check(board, 'an illegal pour');
  }
  check(labSolved(board), 'a solution that does not solve it');
  check(
    solveLab(vials, 2_000_000)?.length === solution.length,
    'a shorter solution exists',
  );
  if (colors * units <= 16)
    check(
      fewestPours(vials) === solution.length,
      'the exhaustive search disagrees',
    );
}

const bank = { board: [], lab: [] };
// Keeps a board only with a shortest solution that plays back to a clear row.
function certifyBoard(puzzle, maxRemovedBlocks) {
  const size = boardSize(puzzle);
  const solution = solveBoard(puzzle.blocks, 200000, Infinity, size);
  const end = solution?.reduce(
    (blocks, move) => blocks && slide(blocks, move, size),
    puzzle.blocks,
  );
  if (!end || !boardSolved(end) || solution.length !== puzzle.par)
    throw Error('Escape certification failed.');
  bank.board.push({ puzzle, solution, maxRemovedBlocks });
}
// 6 by 6: the seed layouts, with none to three of their blocks taken out.
for (const [maxRemovedBlocks, moves, count] of [
  [0, 31, 32],
  [1, 19, 16],
  [2, 13, 16],
  [3, 8, 16],
]) {
  for (let i = 0; i < count; i++)
    certifyBoard(
      generateBoard(`escape-v2-${maxRemovedBlocks}-${i}`, 3, {
        size: 6,
        minMoves: moves,
        maxMoves: moves,
        maxRemovedBlocks,
      }),
      maxRemovedBlocks,
    );
  console.log(
    `Certified ${count} Escape layouts (6 by 6, removal budget ${maxRemovedBlocks}).`,
  );
}
// 5 by 5: random layouts, most of them too easy to keep. Each entry covers
// every number of moves up to its own.
const SMALL = 48;
for (let attempt = 0, kept = 0; kept < SMALL; attempt++) {
  const puzzle = boardCandidate('escape-5', 3, attempt, {
    size: 5,
    minMoves: 9,
    maxMoves: 40,
  });
  if (!puzzle) continue;
  certifyBoard(puzzle, 0);
  kept++;
}
console.log(`Certified ${SMALL} Escape layouts (5 by 5).`);
// A solution as long as its size allows gives every shorter board too, from
// its last pours. Only the smallest size has too few such boards to fill its
// share: the rest are fresh deals, all vials full, that take a pour or two less.
const PER_SIZE = 24;
for (const size of STORED_LAB_SIZES) {
  const { colors, units, maxMoves } = size;
  const known = new Set();
  const lengths = {};
  for (let pours = maxMoves; known.size < PER_SIZE; pours--) {
    check(pours >= size.minMoves, 'too few different boards');
    for (let n = 0; n < 6000 && known.size < PER_SIZE; n++) {
      const seed = `laboratory-v3-${colors}-${units}-${pours}`;
      const puzzle = labCandidate(seed, 3, n, {
        colors,
        units,
        minMoves: pours,
        maxMoves: pours,
        searchLimit: 200000,
      });
      if (!puzzle) continue;
      const fresh = puzzle.vials.every((vial) =>
        [0, units].includes(vial.layers.length),
      );
      const key = boardKey(puzzle.vials, colors);
      if ((pours < maxMoves && !fresh) || known.has(key)) continue;
      known.add(key);
      const entry = {
        colors,
        units,
        ...encodeLab(puzzle.vials, solveLab(puzzle.vials, 200000)),
      };
      certifyLab(entry, size);
      bank.lab.push(entry);
      lengths[pours] = (lengths[pours] ?? 0) + 1;
    }
  }
  console.log(
    `Certified ${PER_SIZE} Laboratory layouts (${colors} liquids of ${units} units; boards by pours: ${JSON.stringify(lengths)}).`,
  );
}
writeFileSync(
  'lib/rite/bank-data.ts',
  "// GENERATED by scripts/generate-rite-bank.mjs — do not edit or read; see AGENTS.md. Never generate on live requests.\nimport type { PuzzleBank } from './bank-types.ts';\nexport const PUZZLE_BANK: PuzzleBank = " +
    JSON.stringify(bank) +
    ';\n',
);
