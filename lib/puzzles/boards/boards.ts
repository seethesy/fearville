import { gridOf, positions, type Cell, type Grid, type Mask } from './mask.ts';

// The boards of the two games that are played in the Puzzle Room alone, as
// they are dealt, stored and sent: everything a player may see, never an
// answer. `readBoard` checks one before it is played, and `boardText` names it.

/** Goes up when a stored board would mean something else than before. */
export const BOARD_VERSION = 1;

/** Lost Souls: each soul is led to the grave with its mark. */
export type SoulsBoard = {
  game: 'souls';
  version: typeof BOARD_VERSION;
  mask: Mask;
  pairs: { mark: string; color?: string; soul: Cell; grave: Cell }[];
};
/**
 * Seal of Warding: the stones are divided into wards. A restriction that is
 * left out is not active; all the others hold together.
 */
export type SealBoard = {
  game: 'seal';
  version: typeof BOARD_VERSION;
  mask: Mask;
  /** Each ward has exactly one of every sigil. Stones in none are neutral. */
  sigils?: { sigil: string; color?: string; cells: Cell[] }[];
  /**
   * The shapes a ward may take, turned or mirrored as well: each exactly as
   * often as it is listed (`set`), or any of them any number of times (`bank`).
   */
  shapes?: { from: 'set' | 'bank'; list: Mask[] };
  /** Every ward has the same shape. */
  echo?: true;
  /** Every ward has this many stones. */
  size?: number;
  /** The ward around a stone has this many stones. */
  numbers?: { cell: Cell; size: number }[];
  /** The ward around a stone has this shape. */
  outlines?: { cell: Cell; shape: Mask }[];
};
export type RoomBoard = SoulsBoard | SealBoard;

const refuse = (reason: string): never => {
  throw new Error(`This board cannot be played: ${reason}.`);
};
type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Fields)
    : refuse('a part of it is missing');
const list = (value: unknown): Fields[] =>
  Array.isArray(value) && value.length
    ? value.map(fields)
    : refuse('a list in it is missing or empty');
/** Squares of the board, none of them twice. */
function squares(grid: Grid, cells: unknown[]) {
  for (const cell of cells)
    if (!grid.has(cell)) refuse(`it has no square ${String(cell)}`);
  if (new Set(cells).size !== cells.length)
    refuse('two things stand on one square');
}
function names(values: unknown[]) {
  if (!values.every((name) => typeof name === 'string' && name))
    refuse('a mark has no name');
  if (new Set(values).size !== values.length) refuse('two marks share a name');
}
function area(grid: Grid, value: unknown) {
  if (
    !Number.isInteger(value) ||
    Number(value) < 1 ||
    Number(value) > grid.cells.length
  )
    refuse('a ward cannot have that many stones');
}
function shape(grid: Grid, mask: unknown) {
  if (gridOf(mask).cells.length > grid.cells.length)
    refuse('a shape is larger than the board');
}

/** Everything a board may hold: an answer or an unknown rule is no part of it. */
const PARTS = {
  souls: ['pairs'],
  seal: ['sigils', 'shapes', 'echo', 'size', 'numbers', 'outlines'],
};
function checkSouls(grid: Grid, board: Fields) {
  const pairs = list(board.pairs);
  names(pairs.map((pair) => pair.mark));
  squares(
    grid,
    pairs.flatMap((pair) => [pair.soul, pair.grave]),
  );
}
function checkSeal(grid: Grid, board: Fields) {
  const { sigils, shapes, echo, size, numbers, outlines } = board;
  if (PARTS.seal.every((rule) => board[rule] === undefined))
    refuse('it has no rule');
  if (sigils !== undefined) {
    const all = list(sigils);
    names(all.map((each) => each.sigil));
    squares(
      grid,
      all.flatMap(({ cells }) =>
        Array.isArray(cells) && cells.length
          ? (cells as unknown[])
          : refuse('a sigil stands on no stone'),
      ),
    );
  }
  if (shapes !== undefined) {
    const { from, list: given } = fields(shapes);
    if (from !== 'set' && from !== 'bank') refuse('its shapes have no use');
    if (!Array.isArray(given) || !given.length) refuse('it lists no shape');
    const masks = given as Mask[];
    for (const mask of masks) shape(grid, mask);
    if (from === 'bank' && new Set(masks.map(shapeText)).size !== masks.length)
      refuse('its bank lists one shape twice');
  }
  if (echo !== undefined && echo !== true) refuse('a rule is not readable');
  if (size !== undefined) area(grid, size);
  if (numbers !== undefined) {
    const all = list(numbers);
    squares(
      grid,
      all.map(({ cell }) => cell),
    );
    for (const each of all) area(grid, each.size);
  }
  if (outlines !== undefined) {
    const all = list(outlines);
    squares(
      grid,
      all.map(({ cell }) => cell),
    );
    for (const each of all) shape(grid, each.shape);
  }
}

/** A board from anywhere with its grid; throws on one that cannot be played. */
export function readBoard(raw: unknown): { board: RoomBoard; grid: Grid } {
  const board = fields(raw);
  if (board.version !== BOARD_VERSION) refuse('its version is not known');
  const { game } = board;
  if (game !== 'souls' && game !== 'seal') return refuse('its game is unknown');
  const known = ['game', 'version', 'mask', ...PARTS[game]];
  if (Object.keys(board).some((part) => !known.includes(part)))
    refuse('it holds something its game does not know');
  const grid = gridOf(board.mask);
  if (game === 'souls') checkSouls(grid, board);
  else checkSeal(grid, board);
  return { board: raw as RoomBoard, grid };
}

/** One text for a shape however it is turned or mirrored. */
export const shapeText = (mask: Mask) =>
  positions(mask)
    .map((rows) => rows.join('/'))
    .sort()[0];
/** Shapes in one fixed order, each one way up, whoever listed them. */
export const inOrder = (shapes: readonly Mask[]): Mask[] =>
  shapes
    .map(shapeText)
    .sort()
    .map((shape) => shape.split('/'));

/**
 * Text that is equal for two boards exactly when they ask the same of a
 * player: the same squares, ends, clues, rules and shapes. The names and
 * colours of marks, and the order things are listed in, do not count. A board
 * turned or mirrored is another board here; that likeness only matters to
 * variety in dealing.
 */
export function boardText(board: RoomBoard): string {
  const { version, mask } = board;
  const asked =
    board.game === 'souls'
      ? board.pairs.map(({ soul, grave }) => `${soul}>${grave}`).sort()
      : {
          sigils: board.sigils?.map(({ cells }) => [...cells].sort()).sort(),
          shapes: board.shapes && [
            board.shapes.from,
            ...board.shapes.list.map(shapeText).sort(),
          ],
          echo: board.echo,
          size: board.size,
          numbers: board.numbers
            ?.map(({ cell, size }) => `${cell}=${size}`)
            .sort(),
          outlines: board.outlines
            ?.map(({ cell, shape: mask }) => `${cell}=${shapeText(mask)}`)
            .sort(),
        };
  return JSON.stringify([version, mask, asked]);
}
