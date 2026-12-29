import type { SealBoard } from '../lib/puzzles/boards/boards.ts';
import { cellAt, type Cell, type Mask } from '../lib/puzzles/boards/mask.ts';

// The rules of Seal of Warding once more, written apart from the game's own
// and slowly, so that the two can be held against each other.

const shapesSeen = new Map<string, string>();
/** A shape as text however it is turned, from places and not from rows. */
export function plainShape(cells: readonly Cell[]) {
  const key = cells.join();
  const known = shapesSeen.get(key) ?? turnedText(cells);
  shapesSeen.set(key, known);
  return known;
}
function turnedText(cells: readonly Cell[]) {
  const texts: string[] = [];
  let places = cells.map((cell) => cell.split(':').map(Number));
  for (let i = 0; i < 8; i++) {
    places = places.map(([x, y]) => (i === 4 ? [-x, y] : [y, -x]));
    const left = Math.min(...places.map(([x]) => x));
    const top = Math.min(...places.map(([, y]) => y));
    texts.push(
      places
        .map(([x, y]) => `${x - left},${y - top}`)
        .sort()
        .join(' '),
    );
  }
  return texts.sort()[0];
}
export const plainMask = (mask: Mask) =>
  plainShape(
    mask.flatMap((row, y) =>
      row
        .split('')
        .flatMap((square, x) => (square === '#' ? [cellAt(x, y)] : [])),
    ),
  );
/** Whether a split into groups that hang together keeps every rule. */
export function holds(board: SealBoard, split: Cell[][]) {
  const shapes = split.map(plainShape);
  const listed = board.shapes?.list.map(plainMask);
  const around = (cell: Cell) => split.findIndex((ward) => ward.includes(cell));
  return (
    (board.sigils ?? []).every(({ cells }) =>
      split.every(
        (ward) => ward.filter((cell) => cells.includes(cell)).length === 1,
      ),
    ) &&
    (board.size === undefined ||
      split.every((ward) => ward.length === board.size)) &&
    (!board.echo || new Set(shapes).size === 1) &&
    (board.shapes?.from !== 'bank' ||
      shapes.every((shape) => listed!.includes(shape))) &&
    (board.shapes?.from !== 'set' ||
      [...shapes].sort().join('|') === [...listed!].sort().join('|')) &&
    (board.numbers ?? []).every(
      ({ cell, size }) => split[around(cell)].length === size,
    ) &&
    (board.outlines ?? []).every(
      ({ cell, shape }) => shapes[around(cell)] === plainMask(shape),
    )
  );
}
