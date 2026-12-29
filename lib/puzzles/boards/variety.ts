import {
  boardText,
  inOrder,
  type RoomBoard,
  type SealBoard,
  type SoulsBoard,
} from './boards.ts';
import { cellAt, placeOf, type Cell, type Mask } from './mask.ts';

// Likeness for variety in dealing, which is wider than the identity a board is
// stored under: a board that is turned, mirrored, renamed or recoloured is a
// new board to replay and the same one to a player who wants something else.

/** A square after a quarter turn clockwise, or after mirroring. */
type Move = (cell: Cell) => Cell;
const mirror = (rows: Mask): Mask =>
  rows.map((row) => row.split('').reverse().join(''));
const quarter = (rows: Mask): Mask =>
  rows[0].split('').map((_, x) =>
    rows
      .map((row) => row[x])
      .reverse()
      .join(''),
  );

/** The board with its squares moved; shapes in it are the same any way up. */
function moved<Board extends RoomBoard>(
  board: Board,
  mask: Mask,
  to: Move,
): Board;
function moved(board: RoomBoard, mask: Mask, to: Move): RoomBoard {
  if (board.game === 'souls')
    return {
      ...board,
      mask,
      pairs: board.pairs.map((pair) => ({
        ...pair,
        soul: to(pair.soul),
        grave: to(pair.grave),
      })),
    };
  const next: SealBoard = { ...board, mask };
  if (board.sigils)
    next.sigils = board.sigils.map((each) => ({
      ...each,
      cells: each.cells.map(to),
    }));
  if (board.numbers)
    next.numbers = board.numbers.map((clue) => ({
      ...clue,
      cell: to(clue.cell),
    }));
  if (board.outlines)
    next.outlines = board.outlines.map((clue) => ({
      ...clue,
      cell: to(clue.cell),
    }));
  return next;
}
/** How a board's own squares move into position `turn`, from 0 to 7. */
export function turning(mask: Mask, turn: number): { mask: Mask; to: Move } {
  let rows = mask;
  let to: Move = (cell) => cell;
  if (turn % 2) {
    const last = rows[0].length - 1;
    rows = mirror(rows);
    to = (cell) => {
      const { x, y } = placeOf(cell);
      return cellAt(last - x, y);
    };
  }
  for (let left = Math.floor(turn / 2); left; left--) {
    const before = to;
    const last = rows.length - 1;
    rows = quarter(rows);
    to = (cell) => {
      const { x, y } = placeOf(before(cell));
      return cellAt(last - y, x);
    };
  }
  return { mask: rows, to };
}
/** The board in one of its eight positions; 0 is the board as it stands. */
export function turnedBoard<Board extends RoomBoard>(
  board: Board,
  turn: number,
): Board {
  const { mask, to } = turning(board.mask, turn);
  return moved(board, mask, to);
}

const byPlace = (a: Cell, b: Cell) => {
  const [p, q] = [placeOf(a), placeOf(b)];
  return p.y - q.y || p.x - q.x;
};
/** Paths run either way, so a soul and its grave may change places. */
const facing = (board: SoulsBoard): SoulsBoard => ({
  ...board,
  pairs: board.pairs
    .map((pair) => {
      const [soul, grave] = [pair.soul, pair.grave].sort(byPlace);
      return { ...pair, soul, grave };
    })
    .sort((a, b) => byPlace(a.soul, b.soul)),
});

/** A list of shapes is the same list in any order, however each is turned. */
const listed = (board: SealBoard): SealBoard =>
  board.shapes
    ? {
        ...board,
        shapes: { ...board.shapes, list: inOrder(board.shapes.list) },
      }
    : board;

/**
 * One board to stand for all that are alike, in the same order whoever dealt
 * it, and the text that is equal for exactly those. Difficulty is measured on
 * it, so turning or renaming a board never changes its level.
 */
export function likeness<Board extends RoomBoard>(
  board: Board,
): { text: string; board: Board };
export function likeness(board: RoomBoard): {
  text: string;
  board: RoomBoard;
} {
  let best: { text: string; board: RoomBoard } | undefined;
  for (let turn = 0; turn < 8; turn++) {
    const other = turnedBoard(board, turn);
    const alike = other.game === 'souls' ? facing(other) : listed(other);
    const text = boardText(alike);
    if (!best || text < best.text) best = { text, board: alike };
  }
  return best!;
}
