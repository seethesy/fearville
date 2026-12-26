// Offline only: certify varied puzzles and their optimal paths. Live requests
// play these paths and their endings, so difficulty changes never need a solver.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeBoard, encodeBoard } from '../lib/rite/board-code.ts';
import {
  boardSolved,
  generateBoard,
  slide,
  solveBoard,
} from '../lib/rite/board.ts';
import { decodeLab, encodeLab } from '../lib/rite/lab-code.ts';
import {
  LAB_SIZES,
  LAB_UNITS,
  NIGHT_LAB_SIZE,
  STORED_LAB_SIZES,
  labCandidate,
  labSolved,
  pour,
  solveLab,
} from '../lib/rite/lab.ts';
import {
  BOARD_SIZE_BY_LEVEL,
  ESCAPE_MOVES,
  LEVELS,
} from '../lib/rite/levels.ts';
import { rng, shuffle } from '../lib/rite/random.ts';
import { sameEscape, sameLaboratory } from '../lib/rite/same-puzzle.ts';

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
  const { vials, solution } = decodeLab(entry, { colors, units });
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

// Reads a stored Escape board back, as a deal does, and proves it.
function certifyBoard(code, size, [least, most]) {
  const { blocks, solution } = decodeBoard(code);
  const end = solution.reduce(
    (at, move) => at && !boardSolved(at) && slide(at, move, size),
    blocks,
  );
  if (
    !end ||
    !boardSolved(end) ||
    solution.length < least ||
    solution.length > most ||
    solveBoard(blocks, 400000, Infinity, size)?.length !== solution.length
  )
    throw Error(`Escape certification failed: ${code}`);
}

const bank = {
  night: { board: [], lab: undefined },
  levels: { board: [], lab: [] },
};
// Vigils, 6 by 6: the seed layouts, with none to three of their blocks taken
// out. Each entry covers every number of moves up to its own.
for (const [maxRemovedBlocks, moves, count] of [
  [0, 31, 32],
  [1, 19, 16],
  [2, 13, 16],
  [3, 8, 16],
]) {
  const boards = Array.from({ length: count }, (_, i) => {
    const { blocks } = generateBoard(`escape-v2-${maxRemovedBlocks}-${i}`, 3, {
      size: 6,
      minMoves: moves,
      maxMoves: moves,
      maxRemovedBlocks,
    });
    const code = encodeBoard(blocks, solveBoard(blocks, 200000, Infinity, 6));
    certifyBoard(code, 6, [moves, moves]);
    return code;
  });
  bank.night.board.push({ size: 6, maxRemovedBlocks, boards });
  console.log(
    `Certified ${count} vigil Escape boards (removal budget ${maxRemovedBlocks}).`,
  );
}
// The Puzzle Room's Escape boards: every layout of `escape-boards.txt`.
const layouts = readFileSync(
  new URL('./escape-boards.txt', import.meta.url),
  'utf8',
)
  .split('\n')
  .filter((line) => line && !line.startsWith('#'));
const known = new Set();
for (const size of [5, 6, 7]) {
  const levels = LEVELS.filter((level) => BOARD_SIZE_BY_LEVEL[level] === size);
  const counts = {};
  const boards = layouts
    .filter((line) => line.startsWith(`${size} `))
    .map((line) => {
      const { blocks } = decodeBoard(`${line.slice(2)}.`);
      const solution = solveBoard(blocks, 400000, Infinity, size);
      const level = levels.find(
        (level) =>
          solution?.length >= ESCAPE_MOVES[level][0] &&
          solution.length <= ESCAPE_MOVES[level][1],
      );
      const key = sameEscape({ size, blocks });
      if (!level || known.has(key))
        throw Error(`A repeated or unusable Escape layout: ${line}`);
      known.add(key);
      counts[level] = (counts[level] ?? 0) + 1;
      const code = encodeBoard(blocks, solution);
      certifyBoard(code, size, ESCAPE_MOVES[level]);
      return code;
    });
  bank.levels.board.push({ size, boards });
  console.log(
    `Certified ${boards.length} Escape boards (${size} by ${size}; by level: ${JSON.stringify(counts)}).`,
  );
}

// `count` different boards of a size, spread over its numbers of pours. A
// fresh deal, every vial full, is taken as it is when it needs a number of
// pours the size still wants. The smallest size has too few such deals, so up
// to five pours at random come first there.
function laboratories(size, count) {
  const { colors, units, minMoves, maxMoves } = size;
  const boards = new Map();
  const lengths = {};
  const most = Math.ceil((count / (maxMoves - minMoves + 1)) * 2);
  const wanted = (pours) =>
    pours >= minMoves && pours <= maxMoves && (lengths[pours] ?? 0) < most;
  for (let n = 0; n < 20000 && boards.size < count; n++) {
    const random = rng(`laboratory-v4-${colors}-${units}-${n}`);
    const liquid = shuffle(
      Array.from({ length: colors * units }, (_, i) => Math.floor(i / units)),
      random,
    );
    let vials = Array.from({ length: colors + 2 }, (_, i) => ({
      id: `v${i}`,
      shape: 0,
      layers: i < colors ? liquid.slice(i * units, (i + 1) * units) : [],
      ...(units === LAB_UNITS ? {} : { units }),
    }));
    for (let pours = colors * units <= 9 ? n % 6 : 0; pours; pours--) {
      const ids = shuffle(
        vials.flatMap((from) =>
          vials.map((to) => ({ from: from.id, to: to.id })),
        ),
        random,
      );
      vials = ids.map((move) => pour(vials, move)).find(Boolean) ?? vials;
    }
    const solution = solveLab(vials, 200000);
    const key = sameLaboratory(vials);
    if (!solution || !wanted(solution.length) || boards.has(key)) continue;
    const code = encodeLab(vials, solution);
    certifyLab(code, size);
    boards.set(key, code);
    lengths[solution.length] = (lengths[solution.length] ?? 0) + 1;
  }
  check(boards.size === count, `only ${boards.size} different boards`);
  console.log(
    `Certified ${count} Laboratory boards (${colors} liquids of ${units} units; by pours: ${JSON.stringify(lengths)}).`,
  );
  return { colors, units, boards: [...boards.values()] };
}
for (const [i, size] of LAB_SIZES.entries())
  bank.levels.lab.push(laboratories(size, i < 6 ? 210 : 110));
// Published settings may still name a size that no level uses.
for (const size of STORED_LAB_SIZES.slice(LAB_SIZES.length))
  bank.levels.lab.push(laboratories(size, 30));

// Vigils: solutions as long as the size allows give every shorter board too,
// from their last pours.
{
  const size = NIGHT_LAB_SIZE;
  const { colors, units, maxMoves } = size;
  const boards = new Set();
  for (let n = 0; boards.size < 24; n++) {
    const puzzle = labCandidate(
      `laboratory-v3-${colors}-${units}-${maxMoves}`,
      3,
      n,
      {
        colors,
        units,
        minMoves: maxMoves,
        maxMoves,
        searchLimit: 200000,
      },
    );
    if (!puzzle) continue;
    const code = encodeLab(puzzle.vials, solveLab(puzzle.vials, 200000));
    certifyLab(code, size);
    boards.add(code);
  }
  bank.night.lab = { colors, units, boards: [...boards] };
  console.log(`Certified ${boards.size} vigil Laboratory boards.`);
}
writeFileSync(
  'lib/rite/bank-data.ts',
  "// GENERATED by scripts/generate-rite-bank.mjs — do not edit or read; see AGENTS.md. Never generate on live requests.\nimport type { PuzzleBank } from './bank-types.ts';\nexport const PUZZLE_BANK: PuzzleBank = " +
    JSON.stringify(bank) +
    ';\n',
);
