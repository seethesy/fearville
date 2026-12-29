import { shapeText, type SealBoard } from '../boards/boards.ts';
import {
  gridOf,
  isGroup,
  placeOf,
  type Cell,
  type Grid,
  type Mask,
} from '../boards/mask.ts';

// What the rules of a Seal of Warding ask of a ward and of a whole seal. The
// dealer, the solver, the server and the page all ask here, so a ward that is
// right for one is right for all of them.

/** A seal with everything about its rules worked out once. */
export type Seal = {
  board: SealBoard;
  grid: Grid;
  /** The sigil on a stone, counted from 0; a neutral stone has none. */
  sigilAt: ReadonlyMap<Cell, number>;
  /** How many copies of a shape there are; endless in a bank. */
  copies?: ReadonlyMap<string, number>;
  sizeAt: ReadonlyMap<Cell, number>;
  shapeAt: ReadonlyMap<Cell, string>;
  shapeOf(cells: readonly Cell[]): string;
};

/** The outline of some squares as a mask of its own. */
export function maskOf(cells: readonly Cell[]): Mask {
  const places = cells.map(placeOf);
  const left = Math.min(...places.map(({ x }) => x));
  const top = Math.min(...places.map(({ y }) => y));
  const width = Math.max(...places.map(({ x }) => x)) - left + 1;
  const height = Math.max(...places.map(({ y }) => y)) - top + 1;
  const rows = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => '.'),
  );
  for (const { x, y } of places) rows[y - top][x - left] = '#';
  return rows.map((row) => row.join(''));
}

/**
 * The shape of a ward as it is shown to a player: always the same way up, so
 * that it does not tell how the ward lies on the board.
 */
export const shownShape = (cells: readonly Cell[]): Mask =>
  shapeText(maskOf(cells)).split('/');

export function sealOf(board: SealBoard): Seal {
  const sigilAt = new Map<Cell, number>();
  board.sigils?.forEach(({ cells }, i) =>
    cells.forEach((cell) => sigilAt.set(cell, i)),
  );
  let copies: Map<string, number> | undefined;
  if (board.shapes) {
    copies = new Map();
    for (const mask of board.shapes.list) {
      const shape = shapeText(mask);
      copies.set(
        shape,
        board.shapes.from === 'bank' ? Infinity : (copies.get(shape) ?? 0) + 1,
      );
    }
  }
  // Turning a mask eight ways is slow, and a search asks for a few shapes often.
  const known = new Map<string, string>();
  return {
    board,
    grid: gridOf(board.mask),
    sigilAt,
    copies,
    sizeAt: new Map(board.numbers?.map(({ cell, size }) => [cell, size])),
    shapeAt: new Map(
      board.outlines?.map(({ cell, shape }) => [cell, shapeText(shape)]),
    ),
    shapeOf(cells) {
      const mask = maskOf(cells);
      const text = mask.join('/');
      let shape = known.get(text);
      if (!shape) known.set(text, (shape = shapeText(mask)));
      return shape;
    },
  };
}

/**
 * Whether stones that hang together make a ward by every rule that looks at
 * one ward alone. Every clue inside has to agree, wherever in it they stand.
 */
export function fits(seal: Seal, cells: readonly Cell[]) {
  const { board, sigilAt, copies, sizeAt, shapeAt } = seal;
  if (board.size !== undefined && cells.length !== board.size) return false;
  if (board.sigils) {
    const inside = cells
      .map((cell) => sigilAt.get(cell))
      .filter((sigil) => sigil !== undefined);
    if (
      inside.length !== board.sigils.length ||
      new Set(inside).size !== inside.length
    )
      return false;
  }
  if (cells.some((cell) => (sizeAt.get(cell) ?? cells.length) !== cells.length))
    return false;
  const outlined = cells.filter((cell) => shapeAt.has(cell));
  if (!copies && !outlined.length) return true;
  const shape = seal.shapeOf(cells);
  return (
    (!copies || copies.has(shape)) &&
    outlined.every((cell) => shapeAt.get(cell) === shape)
  );
}

/** How often each shape is on the board. */
function tally(seal: Seal, wards: readonly (readonly Cell[])[]) {
  const used = new Map<string, number>();
  for (const ward of wards) {
    const shape = seal.shapeOf(ward);
    used.set(shape, (used.get(shape) ?? 0) + 1);
  }
  return used;
}
/**
 * The shapes one more ward may take beside the wards that are formed: what the
 * set still holds, and the shape Echo wards began with. It is worked out from
 * the wards that stand, so lifting one gives its copy back and lifting the
 * last one frees the shape. Nothing means that any shape will do.
 */
export function shapesLeft(
  seal: Seal,
  formed: readonly (readonly Cell[])[],
): ReadonlySet<string> | undefined {
  const { copies, board } = seal;
  const echo = board.echo && formed.length ? seal.shapeOf(formed[0]) : '';
  if (!copies) return echo ? new Set([echo]) : undefined;
  const used = tally(seal, formed);
  return new Set(
    [...copies.keys()].filter(
      (shape) =>
        copies.get(shape)! > (used.get(shape) ?? 0) &&
        (!echo || shape === echo),
    ),
  );
}
/** For each shape in the list, whether this copy of it is still in the set. */
export function setLeft(seal: Seal, formed: readonly (readonly Cell[])[]) {
  const { shapes } = seal.board;
  if (shapes?.from !== 'set') return undefined;
  const used = tally(seal, formed);
  return shapes.list.map((mask) => {
    const shape = shapeText(mask);
    const left = used.get(shape) ?? 0;
    if (left) used.set(shape, left - 1);
    return !left;
  });
}

/**
 * Whether these wards restore the barrier: every stone is in exactly one, each
 * is right by itself, the whole set is used and Echo wards are all alike.
 */
export function isSealed(seal: Seal, wards: readonly (readonly Cell[])[]) {
  const { grid, copies, board } = seal;
  const stones = wards.flat();
  if (
    stones.length !== grid.cells.length ||
    new Set(stones).size !== stones.length ||
    !wards.every((ward) => isGroup(grid, ward) && fits(seal, ward))
  )
    return false;
  const used = tally(seal, wards);
  if (board.echo && used.size > 1) return false;
  return (
    board.shapes?.from !== 'set' ||
    [...copies!].every(([shape, count]) => used.get(shape) === count)
  );
}

const areaOf = (shape: string) => shape.split('#').length - 1;
/**
 * Why no seal can be right under these rules together, by counting alone; none
 * when counting finds nothing. It is asked before a board is dealt and saves a
 * search, and it is no proof that the board has an answer.
 */
export function contradiction(seal: Seal): string | undefined {
  const { board, grid, copies, sizeAt, shapeAt } = seal;
  const stones = grid.cells.length;
  const { sigils, shapes, echo, size } = board;
  const counts = new Set<number>();
  if (size !== undefined) {
    if (stones % size) return 'the stones do not divide by the size';
    counts.add(stones / size);
    if ([...sizeAt.values()].some((other) => other !== size))
      return 'a number is not the size';
    if ([...shapeAt.values()].some((shape) => areaOf(shape) !== size))
      return 'an outline is not of the size';
    if (sigils && sigils.length > size) return 'more sigils than stones';
  }
  for (const { cells } of sigils ?? []) counts.add(cells.length);
  if (copies) {
    const listed = [...copies.keys()];
    if ([...shapeAt.values()].some((shape) => !copies.has(shape)))
      return 'an outline is not listed';
    if (shapes!.from === 'set') {
      const area = shapes!.list.join('').split('#').length - 1;
      if (area !== stones) return 'the set does not cover the stones';
      counts.add(shapes!.list.length);
      if (echo && listed.length > 1) return 'the set has two shapes to echo';
      if (size && listed.some((shape) => areaOf(shape) !== size))
        return 'a shape of the set is not of the size';
    }
    if (size && listed.every((shape) => areaOf(shape) !== size))
      return 'no shape is of the size';
  }
  if (counts.size > 1) return 'the rules ask for two numbers of wards';
  if (echo && new Set(shapeAt.values()).size > 1)
    return 'two outlines cannot echo';
  if (echo && new Set(sizeAt.values()).size > 1)
    return 'two numbers cannot echo';
  if (
    [...shapeAt].some(([cell, shape]) => {
      const other = sizeAt.get(cell);
      return other !== undefined && other !== areaOf(shape);
    })
  )
    return 'a number and an outline on one stone disagree';
  return undefined;
}

export type SealRule = { name: string; text: string };
/** The rules that are active on a board, in the words the player reads. */
export function rulesOf(board: SealBoard): SealRule[] {
  const { sigils, shapes, echo, size, numbers, outlines } = board;
  const rules: SealRule[] = [];
  const add = (name: string, text: string) => rules.push({ name, text });
  if (sigils) {
    const marked = sigils.flatMap(({ cells }) => cells).length;
    const plain = board.mask.join('').split('#').length - 1 > marked;
    add(
      'Town sigils',
      'Every ward has exactly one of each sigil.' +
        (plain ? ' Plain stones can go in any ward.' : ''),
    );
  }
  // Said once, by the first rule that is about shapes.
  let turning = ' Shapes can be turned and flipped.';
  const addShape = (name: string, text: string) => {
    add(name, text + turning);
    turning = '';
  };
  if (shapes?.from === 'set')
    addShape(
      'Ritual set',
      'Use every shape in the set, each as often as it is shown.',
    );
  if (shapes?.from === 'bank')
    addShape(
      'Shape bank',
      'Every ward takes a shape from the bank. Use each one as often as you like, or not at all.',
    );
  if (echo)
    addShape(
      'Echo wards',
      'Every ward has the same shape. Your first ward sets it.',
    );
  if (outlines)
    addShape(
      'Carved outlines',
      'A small outline is the shape of the ward it is in.',
    );
  if (size !== undefined)
    add(
      'Binding size',
      `Every ward has ${size} ${size > 1 ? 'stones' : 'stone'}.`,
    );
  if (numbers)
    add('Numbered stones', 'A number is how many stones its ward has.');
  return rules;
}
