import type { Mask } from '../boards/mask.ts';
import { cellAt, positions, type Cell } from '../boards/mask.ts';
import { fits, isSealed, shapesLeft, type Seal } from './rules.ts';

// Finds the ways a seal can be divided. First every ward that is right by
// itself is listed, and then stones are covered by them one after another, the
// one with the fewest wards left first. A division is a set of wards, so one is
// found once however its wards are ordered and however like its shapes are.

/** One ward that is right by itself. */
export type Ward = {
  cells: readonly Cell[];
  /** Worked out only on boards where shapes matter to other wards. */
  shape: string;
};
/** The most steps one listing and one search take: operations, not time. */
export const LIST_WORK = 150_000;
export const SEARCH_WORK = 1_500_000;

/** The wards that follow the listed shapes: each one laid everywhere it goes. */
function laidWards({ board, grid }: Seal, add: (cells: Cell[]) => void) {
  const ways = new Map<string, Mask>();
  for (const shape of board.shapes!.list)
    for (const mask of positions(shape)) ways.set(mask.join('/'), mask);
  for (const mask of ways.values())
    for (let top = 0; top <= grid.height - mask.length; top++)
      for (let left = 0; left <= grid.width - mask[0].length; left++) {
        const cells = mask.flatMap((row, y) =>
          row
            .split('')
            .flatMap((square, x) =>
              square === '#' ? [cellAt(left + x, top + y)] : [],
            ),
        );
        if (cells.every((cell) => grid.has(cell))) add(cells);
      }
}
const areaOf = (shape: string) => shape.split('#').length - 1;
/**
 * The wards of any shape: from each stone every group is grown that has no
 * earlier stone, so each is met once. False when there are too many.
 */
function grownWards(
  { board, grid, sigilAt, sizeAt, shapeAt }: Seal,
  add: (cells: Cell[]) => void,
  most: number,
) {
  const sigils = board.sigils?.length ?? 0;
  const plain = grid.cells.length - sigilAt.size;
  const largest = Math.min(
    board.size ?? Infinity,
    sigils ? sigils + plain : grid.cells.length,
  );
  /** The most stones of a ward with this one in it. */
  const limitAt = (cell: Cell) => {
    const shape = shapeAt.get(cell);
    return Math.min(
      sizeAt.get(cell) ?? Infinity,
      shape ? areaOf(shape) : Infinity,
    );
  };
  let work = 0;
  const ward: Cell[] = [];
  const seen = new Set<Cell>();
  const sealed = new Set<number>();
  const grow = (next: Cell[], limit: number): boolean => {
    const untried = [...next];
    for (let cell = untried.pop(); cell; cell = untried.pop()) {
      if (++work > most) return false;
      const sigil = sigilAt.get(cell);
      if (sigil !== undefined && sealed.has(sigil)) continue;
      const within = Math.min(limit, limitAt(cell));
      if (ward.length >= within) continue;
      ward.push(cell);
      if (sigil !== undefined) sealed.add(sigil);
      add([...ward]);
      if (ward.length < within) {
        const fresh = grid.neighbors(cell).filter((near) => !seen.has(near));
        for (const near of fresh) seen.add(near);
        if (!grow([...untried, ...fresh], within)) return false;
        for (const near of fresh) seen.delete(near);
      }
      if (sigil !== undefined) sealed.delete(sigil);
      ward.pop();
    }
    return true;
  };
  for (const cell of grid.cells) {
    seen.add(cell);
    if (!grow([cell], largest)) return false;
  }
  return true;
}
/** Every ward of a board that is right by itself; none when too many are. */
export function wardsOf(seal: Seal, most = LIST_WORK): Ward[] | undefined {
  const { board } = seal;
  const found = new Map<string, Ward>();
  const add = (cells: Cell[]) => {
    if (!fits(seal, cells)) return;
    const shape = board.shapes || board.echo ? seal.shapeOf(cells) : '';
    const sorted = cells.sort();
    found.set(sorted.join(' '), { cells: sorted, shape });
  };
  if (board.shapes) laidWards(seal, add);
  else if (!grownWards(seal, add, most)) return undefined;
  return [...found.values()];
}

/** Wards that stand, and those that can still stand beside them. */
export type Standing = {
  formed: readonly Ward[];
  open: ReadonlySet<Cell>;
  wards: readonly Ward[];
};
export const nothingFormed = (
  seal: Seal,
  wards: readonly Ward[],
): Standing => ({
  formed: [],
  open: new Set(seal.grid.cells),
  wards,
});
export function form(seal: Seal, at: Standing, ward: Ward): Standing {
  const formed = [...at.formed, ward];
  const open = new Set(at.open);
  for (const cell of ward.cells) open.delete(cell);
  const shapes = shapesLeft(
    seal,
    formed.map(({ cells }) => cells),
  );
  return {
    formed,
    open,
    wards: at.wards.filter(
      ({ cells, shape }) =>
        (!shapes || shapes.has(shape)) && cells.every((cell) => open.has(cell)),
    ),
  };
}
/** The open stone with the fewest wards left, the first of them, and those. */
export function tightest({ open, wards }: Standing) {
  const count = new Map<Cell, number>();
  for (const cell of open) count.set(cell, 0);
  for (const { cells } of wards)
    for (const cell of cells) count.set(cell, count.get(cell)! + 1);
  let least: Cell | undefined;
  for (const [cell, wards] of count)
    if (least === undefined || wards < count.get(least)!) least = cell;
  return wards.filter(({ cells }) => cells.includes(least!));
}

export type Divisions = {
  /** `found` holds every division there is. */
  complete: boolean;
  found: Cell[][][];
  work: number;
};
/** Up to `limit` divisions of a board; an empty complete answer is a proof. */
export function divisions(
  seal: Seal,
  { limit = 1, most = SEARCH_WORK, list = LIST_WORK } = {},
): Divisions {
  const wards = wardsOf(seal, list);
  if (!wards) return { complete: false, found: [], work: 0 };
  const found: Cell[][][] = [];
  let work = 0;
  const cover = (at: Standing): boolean => {
    if (!at.open.size) {
      const division = at.formed.map(({ cells }) => [...cells]);
      if (isSealed(seal, division)) found.push(division);
      return found.length < limit;
    }
    work += at.wards.length + 1;
    if (work > most) return false;
    return tightest(at).every((ward) => cover(form(seal, at, ward)));
  };
  const complete = cover(nothingFormed(seal, wards));
  return { complete, found, work };
}
