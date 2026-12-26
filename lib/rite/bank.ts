import { UserError } from '../http/response.ts';
import { PUZZLE_BANK } from './bank-data.ts';
import { boardMovesStored, decodeBoard } from './board-code.ts';
import {
  boardGenerationOptions,
  slide,
  type BoardGenerationOptions,
} from './board.ts';
import { decodeLab, labPoursStored } from './lab-code.ts';
import {
  LAB_EMPTY,
  LAB_SIZES,
  labGenerationOptions,
  labSizesText,
  labState,
  pour,
  storedLabSize,
  type LabGenerationOptions,
} from './lab.ts';
import type { LabFamily } from './bank-types.ts';
import {
  BOARD_SIZE_BY_LEVEL,
  DIFFICULTY_LEVEL,
  ESCAPE_MOVES,
  LEVELS,
  type Level,
} from './levels.ts';
import { rng, shuffle } from './random.ts';
import type { BoardSize, BoardState, LabState, Pattern } from './types.ts';

// Every suffix of a shortest path is shortest. Dealing from the last moves of
// an offline certificate changes the actual puzzle and its exact difficulty
// without performing any search in a player request.

/** The stored board `code`, `target` moves from its end. */
function dealBoard(
  code: string,
  size: BoardSize,
  target: number,
  random: () => number,
): BoardState {
  const stored = decodeBoard(code);
  let { blocks } = stored;
  for (const move of stored.solution.slice(
    0,
    stored.solution.length - target,
  )) {
    const next = slide(blocks, move, size);
    if (!next)
      throw new Error('Escape catalogue contains an invalid certificate.');
    blocks = next;
  }
  const skins = {
    2: ['wood', 'crates', 'car'],
    3: ['tree', 'brick', 'coach'],
  } as const;
  blocks = blocks.map((block) =>
    block.key
      ? block
      : { ...block, kind: skins[block.len][Math.floor(random() * 3)] },
  );
  return {
    type: 'board',
    size,
    blocks,
    original: structuredClone(blocks),
    par: target,
    distance: target,
    solved: false,
  };
}
/** The stored laboratory `code`, `target` pours from its end. */
function dealLab(
  code: string,
  family: { colors: number; units: number },
  target: number,
  random: () => number,
): LabState {
  const { vials: stored, solution } = decodeLab(code, family);
  let vials = stored;
  for (const move of solution.slice(0, solution.length - target)) {
    const next = pour(vials, move);
    if (!next)
      throw new Error('Laboratory catalogue contains an invalid certificate.');
    vials = next;
  }
  const palette = shuffle(
    Array.from({ length: 10 }, (_, i) => i),
    random,
  );
  vials = shuffle(vials, random).map((vial, i) => ({
    ...vial,
    id: `v${i}`,
    shape: Math.floor(random() * 7),
    layers: vial.layers.map((color) => palette[color]),
  }));
  return labState(vials, target);
}

/** One stored board, named outside the catalogue. */
export type StoredBoard = { code: string } & (
  | { size: BoardSize }
  | { colors: number; units: number }
);
/** That board whole, in the skins or colours `seed` gives it. */
export function storedPuzzle(
  stored: StoredBoard,
  seed: string,
): BoardState | LabState {
  const { code } = stored;
  return 'size' in stored
    ? dealBoard(code, stored.size, boardMovesStored(code), rng(seed))
    : dealLab(code, stored, labPoursStored(code), rng(seed));
}

type Dealt = { code: string; target: number };
/** One of `codes` with at least `min` moves, played on to between min and max. */
function cutToRange(
  codes: string[],
  length: (code: string) => number,
  { min, max }: { min: number; max: number },
  random: () => number,
): Dealt {
  // Published tuning may ask for more moves than any board of a size needs.
  // Such a request gets the deepest boards there are.
  const least = codes.reduce((most, code) => Math.max(most, length(code)), 0);
  const from = Math.min(min, least);
  const long = codes.filter((code) => length(code) >= from);
  const code = long[Math.floor(random() * long.length)];
  const target =
    from + Math.floor(random() * (Math.min(length(code), max) - from + 1));
  return { code, target };
}
/** Fewer whole boards than this in a range, and longer ones are cut to it. */
const ENOUGH = 30;
/** As `cutToRange`, but a board whose own length is in the range is best. */
function pickForLevel(
  codes: string[],
  length: (code: string) => number,
  range: { min: number; max: number },
  random: () => number,
): Dealt {
  const whole = codes.filter(
    (code) => length(code) >= range.min && length(code) <= range.max,
  );
  if (whole.length < ENOUGH) return cutToRange(codes, length, range, random);
  const code = whole[Math.floor(random() * whole.length)];
  return { code, target: length(code) };
}

function labFamily(options: LabGenerationOptions, families: LabFamily[]) {
  const settings = labGenerationOptions(options);
  const size = storedLabSize(settings.colors, settings.units);
  const family = families.find(
    ({ colors, units }) =>
      colors === settings.colors && units === settings.units,
  );
  if (!size || !family || settings.emptyVials !== LAB_EMPTY)
    throw new UserError(
      `The Laboratory catalogue supports two spare vials and ${labSizesText()}.`,
    );
  if (settings.maxMoves > size.maxMoves)
    throw new UserError(
      `The Laboratory catalogue supports at most ${size.maxMoves} pours for ${size.colors} liquids of ${size.units} units.`,
    );
  return {
    family,
    range: { min: settings.minMoves, max: settings.maxMoves },
  };
}

/**
 * A prepared board for a table's vigil. Vigils have their own stored boards,
 * so adding boards to the Puzzle Room's levels never changes what a table
 * already in play is dealt.
 */
export function nightPuzzle(
  kind: 'board',
  seed: string,
  options?: BoardGenerationOptions,
): BoardState;
export function nightPuzzle(
  kind: 'lab',
  seed: string,
  options?: LabGenerationOptions,
): LabState;
export function nightPuzzle(
  kind: 'board' | 'lab',
  seed: string,
): BoardState | LabState;
export function nightPuzzle(
  kind: 'board' | 'lab',
  seed: string,
  options: BoardGenerationOptions | LabGenerationOptions = {},
): BoardState | LabState {
  const random = rng(seed);
  if (kind === 'lab') {
    const { family, range } = labFamily(options, [PUZZLE_BANK.night.lab]);
    const dealt = cutToRange(family.boards, labPoursStored, range, random);
    return dealLab(dealt.code, family, dealt.target, random);
  }
  const { size, minMoves, maxMoves, maxRemovedBlocks } =
    boardGenerationOptions(options);
  const codes = PUZZLE_BANK.night.board
    .filter(
      (family) =>
        family.size === size && family.maxRemovedBlocks <= maxRemovedBlocks,
    )
    .flatMap((family) => family.boards);
  if (!codes.length)
    throw new UserError('No certified Escape puzzle matches these settings.');
  const range = { min: minMoves, max: maxMoves };
  const dealt = cutToRange(codes, boardMovesStored, range, random);
  return dealBoard(dealt.code, size, dealt.target, random);
}

/** A prepared board for the Puzzle Room. */
export function levelPuzzle(
  kind: 'board',
  seed: string,
  options: BoardGenerationOptions,
): BoardState;
export function levelPuzzle(
  kind: 'lab',
  seed: string,
  options: LabGenerationOptions,
): LabState;
export function levelPuzzle(
  kind: 'board' | 'lab',
  seed: string,
  options: BoardGenerationOptions | LabGenerationOptions,
): BoardState | LabState {
  const random = rng(seed);
  if (kind === 'lab') {
    const { family, range } = labFamily(options, PUZZLE_BANK.levels.lab);
    const dealt = pickForLevel(family.boards, labPoursStored, range, random);
    return dealLab(dealt.code, family, dealt.target, random);
  }
  const { size, minMoves, maxMoves } = boardGenerationOptions(options);
  const { boards } = PUZZLE_BANK.levels.board.find((f) => f.size === size)!;
  const range = { min: minMoves, max: maxMoves };
  const dealt = pickForLevel(boards, boardMovesStored, range, random);
  return dealBoard(dealt.code, size, dealt.target, random);
}

/** How many stored boards each level of a puzzle is dealt from. */
export function storedBoards(kind: 'board' | 'lab', level: Level) {
  if (kind === 'board') {
    const [min, max] = ESCAPE_MOVES[level];
    return PUZZLE_BANK.levels.board
      .filter((family) => family.size === BOARD_SIZE_BY_LEVEL[level])
      .flatMap((family) => family.boards)
      .filter((code) => {
        const moves = boardMovesStored(code);
        return moves >= min && moves <= max;
      }).length;
  }
  const { colors, units } = LAB_SIZES[level - 1];
  return PUZZLE_BANK.levels.lab
    .filter((family) => family.colors === colors && family.units === units)
    .flatMap((family) => family.boards).length;
}
const stocked = (kind: 'board' | 'lab') =>
  LEVELS.filter((level) => storedBoards(kind, level) >= ENOUGH);
// The riddles and the ritual are generated, by generators that know three
// difficulties; levels 1 to 6 name those.
const generated = LEVELS.filter((level) => level <= DIFFICULTY_LEVEL.hard);
const OFFERED: Record<Pattern, readonly Level[]> = {
  board: stocked('board'),
  lab: stocked('lab'),
  grid: generated,
  ritual: generated,
};
/** The levels the Puzzle Room offers of a puzzle. */
export const offeredLevels = (pattern: Pattern) => OFFERED[pattern];
