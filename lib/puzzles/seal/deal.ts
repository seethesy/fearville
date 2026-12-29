import { rng, shuffle } from '../../rite/random.ts';
import {
  BOARD_VERSION,
  inOrder,
  readBoard,
  shapeText,
  type SealBoard,
} from '../boards/boards.ts';
import {
  dealNotes,
  fromReserve,
  inBand,
  type Band,
  type Deal,
  type DealLimits,
  type RoomLevel,
} from '../boards/dealing.ts';
import {
  cellAt,
  gridOf,
  placeOf,
  positions,
  type Cell,
  type Grid,
  type Mask,
} from '../boards/mask.ts';
import { CUTS, silhouette } from '../boards/silhouettes.ts';
import { SEAL_SIGILS } from '../boards/marks.ts';
import { sealEffort, type SealEffort } from './effort.ts';
import { SEAL_RESERVE } from './reserve.ts';
import {
  contradiction,
  isSealed,
  maskOf,
  sealOf,
  shownShape,
} from './rules.ts';
import {
  divisions,
  form,
  nothingFormed,
  tightest,
  wardsOf,
  type Standing,
} from './solver.ts';

/**
 * The rules that are dealt together. In each some rule keeps wards small, so a
 * board can always be searched to its end.
 */
export const PACKS = {
  set: { shapes: 'set' },
  'set and sigils': { shapes: 'set', sigils: true },
  bank: { shapes: 'bank' },
  'bank and sigils': { shapes: 'bank', sigils: true },
  'bank and clues': { shapes: 'bank', clues: true },
  'echo and size': { echo: true },
  'echo, size and sigils': { echo: true, sigils: true },
  'sigils and clues': { sigils: true, clues: true },
  sigils: { sigils: true },
  'size, sigils and clues': { size: true, sigils: true, clues: true },
} as const satisfies Record<string, Pack>;
type Pack = {
  shapes?: 'set' | 'bank';
  /** Always with the size of its wards. */
  echo?: true;
  size?: true;
  sigils?: true;
  /** Numbers, outlines or both on some of the wards. */
  clues?: true;
};
export type PackName = keyof typeof PACKS;
export const PACK_NAMES = Object.keys(PACKS) as PackName[];

/** A few packs almost never come out as easy or as hard as a level is. */
const packsWithout = (...left: PackName[]) =>
  PACK_NAMES.filter((name) => !left.includes(name));

type Range = readonly [number, number];
export const SEAL_LEVELS: Record<
  RoomLevel,
  {
    /** Stones along a side, least and most; a board is never wider than 7. */
    width: Range;
    height: Range;
    /** Stones in a ward. */
    ward: Range;
    band: Band;
    packs: readonly PackName[];
  }
> = {
  1: {
    width: [3, 4],
    height: [3, 5],
    ward: [3, 4],
    band: [1, 5],
    packs: packsWithout('bank'),
  },
  2: {
    width: [4, 5],
    height: [4, 5],
    ward: [3, 5],
    band: [6, 12],
    packs: PACK_NAMES,
  },
  3: {
    width: [5, 6],
    height: [5, 6],
    ward: [4, 5],
    band: [13, 32],
    packs: PACK_NAMES,
  },
  4: {
    width: [5, 7],
    height: [6, 7],
    ward: [4, 6],
    band: [33, 90],
    packs: packsWithout('set and sigils', 'size, sigils and clues'),
  },
};
/** Boards tried for one deal, and how many of them with one pack of rules. */
const TRIES = 240;
const TRIES_ON_ONE_PACK = 80;
/** As many shapes as are readable beside the board on a phone. */
const MOST_SHAPES = 7;

export type SealDeal = Deal<SealBoard, Cell[][], SealEffort>;
type Random = () => number;
const upTo = (random: Random, most: number) => Math.floor(random() * most);
const between = (random: Random, [least, most]: Range) =>
  least + upTo(random, most - least + 1);
const pick = <T>(random: Random, from: readonly T[]) =>
  from[upTo(random, from.length)];

/** Stones that hang together, grown from one of the open ones. */
function grown(
  neighbors: (cell: Cell) => readonly Cell[],
  start: Cell,
  size: number,
  random: Random,
) {
  const group = [start];
  while (group.length < size) {
    const next = group.flatMap((cell) =>
      neighbors(cell).filter((near) => !group.includes(near)),
    );
    if (!next.length) return undefined;
    group.push(pick(random, next));
  }
  return group;
}
/** Divides a board into wards of these sizes, whatever their shapes. */
function divided(grid: Grid, [least, most]: Range, random: Random) {
  const open = new Set(grid.cells);
  const near = (cell: Cell) =>
    grid.neighbors(cell).filter((other) => open.has(other));
  const wards: Cell[][] = [];
  while (open.size) {
    // The stone with the least room goes first, so few are left stranded.
    const [start] = [...open].sort((a, b) => near(a).length - near(b).length);
    const ward = grown(near, start, between(random, [least, most]), random);
    if (!ward) return undefined;
    for (const cell of ward) open.delete(cell);
    wards.push(ward);
  }
  return wards;
}
/** A shape of some stones that no board cuts off. */
const anyShape = (size: number, random: Random) =>
  shownShape(
    grown(
      (cell) => {
        const { x, y } = placeOf(cell);
        return [
          cellAt(x + 1, y),
          cellAt(x - 1, y),
          cellAt(x, y + 1),
          cellAt(x, y - 1),
        ];
      },
      cellAt(0, 0),
      size,
      random,
    )!,
  );
/** Shapes that are all different, however they are turned. */
function differentShapes(count: number, sizes: Range, random: Random) {
  const shapes = new Map<string, Mask>();
  for (let left = count * 4; left && shapes.size < count; left--) {
    const shape = anyShape(between(random, sizes), random);
    shapes.set(shapeText(shape), shape);
  }
  return [...shapes.values()];
}
/** Divides a board into wards of the shapes of a bank, if it can soon. */
function tiled(mask: Mask, list: Mask[], random: Random) {
  const seal = sealOf(sealBoard(mask, { shapes: { from: 'bank', list } }));
  let left = 60;
  const cover = (at: Standing): Standing | undefined => {
    if (!at.open.size) return at;
    for (const ward of tightest(at)) {
      if (!left--) return undefined;
      const done = cover(form(seal, at, ward));
      if (done || left < 0) return done;
    }
    return undefined;
  };
  return cover(
    nothingFormed(seal, shuffle(wardsOf(seal)!, random)),
  )?.formed.map(({ cells }) => [...cells]);
}
/** A board made of one shape laid again and again beside itself. */
function stamped(
  width: number,
  height: number,
  size: number,
  random: Random,
): { mask: Mask; wards: Cell[][] } | undefined {
  const ways = positions(anyShape(size, random));
  const taken = new Set<Cell>();
  const wards: Cell[][] = [];
  for (let left = Math.floor((width * height) / size); left; left--) {
    const places: { cells: Cell[]; touch: number }[] = [];
    for (const way of ways)
      for (let y = 0; y <= height - way.length; y++)
        for (let x = 0; x <= width - way[0].length; x++) {
          const cells = way.flatMap((row, dy) =>
            row
              .split('')
              .flatMap((square, dx) =>
                square === '#' ? [cellAt(x + dx, y + dy)] : [],
              ),
          );
          if (cells.some((cell) => taken.has(cell))) continue;
          const touch = cells.reduce((sum, cell) => {
            const { x, y } = placeOf(cell);
            return (
              sum +
              [
                cellAt(x + 1, y),
                cellAt(x - 1, y),
                cellAt(x, y + 1),
                cellAt(x, y - 1),
              ].filter((near) => taken.has(near)).length
            );
          }, 0);
          if (touch || !taken.size) places.push({ cells, touch });
        }
    if (!places.length) break;
    // Mostly the snuggest place, so the board is a ground and not a tangle.
    const most = Math.max(...places.map(({ touch }) => touch));
    const { cells } = pick(
      random,
      places.filter(({ touch }) => touch >= most - upTo(random, 2)),
    );
    for (const cell of cells) taken.add(cell);
    wards.push(cells);
  }
  // The board begins at its first stone.
  const places = [...taken].map(placeOf);
  const left = Math.min(...places.map(({ x }) => x));
  const top = Math.min(...places.map(({ y }) => y));
  const mask = maskOf([...taken]);
  return {
    mask,
    wards: wards.map((ward) =>
      ward.map((cell) => {
        const { x, y } = placeOf(cell);
        return cellAt(x - left, y - top);
      }),
    ),
  };
}

const sealBoard = (
  mask: Mask,
  rules: Omit<Partial<SealBoard>, 'game' | 'version' | 'mask'>,
): SealBoard => ({ game: 'seal', version: BOARD_VERSION, mask, ...rules });

/** Marks for a division: they are read off it, so it is always an answer. */
function ruled(
  mask: Mask,
  wards: Cell[][],
  pack: Pack,
  bank: Mask[],
  random: Random,
): SealBoard {
  const board = sealBoard(mask, {});
  const bags = wards.map((ward) => shuffle(ward, random));
  const smallest = Math.min(...wards.map((ward) => ward.length));
  if (pack.sigils) {
    const marks = shuffle(SEAL_SIGILS, random);
    // Without another rule about size, plain stones are few.
    const count = Math.min(
      marks.length,
      pack.shapes || pack.echo || pack.size
        ? 1 + upTo(random, smallest)
        : smallest - upTo(random, 2),
    );
    board.sigils = marks.slice(0, count).map((mark, i) => ({
      ...mark,
      // Row by row: in the order of the wards they would give them away.
      cells: gridOf(mask).cells.filter((cell) =>
        bags.some((bag) => bag[i] === cell),
      ),
    }));
  }
  if (pack.shapes === 'set')
    board.shapes = {
      from: 'set',
      list: inOrder(wards.map(shownShape)),
    };
  if (pack.shapes === 'bank')
    board.shapes = { from: 'bank', list: inOrder(bank) };
  if (pack.echo) board.echo = true;
  if (pack.echo || pack.size) board.size = wards[0].length;
  if (pack.clues) {
    // The last stone of a bag has no sigil, if any in its ward has none.
    const clued = shuffle(bags, random).slice(
      0,
      Math.max(2, Math.round(wards.length * (0.5 + random() / 2))),
    );
    const numbers: NonNullable<SealBoard['numbers']> = [];
    const outlines: NonNullable<SealBoard['outlines']> = [];
    clued.forEach((ward, i) => {
      const cell = ward.at(-1)!;
      // The size of every ward is known where they are all of one size.
      if (i % 2 || pack.size) outlines.push({ cell, shape: shownShape(ward) });
      else numbers.push({ cell, size: ward.length });
    });
    if (numbers.length) board.numbers = numbers;
    if (outlines.length) board.outlines = outlines;
  }
  return board;
}

/** A board that keeps a pack's rules, whatever it takes; or why there is none. */
export function draft(
  level: RoomLevel,
  pack: Pack,
  random: Random,
): SealBoard | string {
  const { width, height, ward } = SEAL_LEVELS[level];
  const [w, h] = [between(random, width), between(random, height)];
  if (pack.echo) {
    const made = stamped(w, h, between(random, ward), random);
    if (!made || made.wards.length < 3) return 'too few wards';
    return ruled(made.mask, made.wards, pack, [], random);
  }
  const mask = silhouette(random, w, h, pick(random, CUTS));
  if (!mask) return 'outline';
  const grid = gridOf(mask);
  let bank: Mask[] = [];
  let wards: Cell[][] | undefined;
  if (pack.shapes === 'bank') {
    bank = differentShapes(3 + upTo(random, 3), ward, random);
    wards = tiled(mask, bank, random);
  } else {
    let sizes: Range = ward;
    if (pack.size) {
      const fitting = [3, 4, 5, 6].filter(
        (size) =>
          size >= ward[0] && size <= ward[1] && !(grid.cells.length % size),
      );
      if (!fitting.length) return 'no division';
      const size = pick(random, fitting);
      sizes = [size, size];
    } else if (!pack.shapes) {
      const least = between(random, [ward[0], ward[1] - 1]);
      sizes = [least, least + 1];
    }
    for (let left = 20; left && !wards; left--)
      wards = divided(grid, sizes, random);
  }
  if (!wards) return 'no division';
  if (pack.shapes === 'set' && wards.length > MOST_SHAPES)
    return 'too many shapes';
  return ruled(mask, wards, pack, bank, random);
}
/** Proves a board as it will be played, in the way `dealSouls` does. */
function prove(board: SealBoard, band: Band) {
  readBoard(board);
  const seal = sealOf(board);
  if (contradiction(seal)) return undefined;
  const [answer] = divisions(seal).found;
  if (!answer || !isSealed(seal, answer)) return undefined;
  const effort = sealEffort(board);
  return effort && inBand(effort.effort, band)
    ? { board, answer, effort }
    : undefined;
}

/**
 * A board of a level, the same one for the same seed. A pack of rules is drawn
 * first and kept while it can be, so easy packs do not crowd out the others.
 */
export function dealSeal(
  seed: string,
  level: RoomLevel,
  { tries = TRIES, reserve = SEAL_RESERVE[level] }: DealLimits<SealBoard> = {},
): SealDeal {
  const random = rng(`seal:${level}:${seed}`);
  const { band, packs } = SEAL_LEVELS[level];
  const { notes, refuse } = dealNotes();
  const order = shuffle(packs, random);
  while (notes.tries < tries) {
    const pack =
      PACKS[order[Math.floor(notes.tries / TRIES_ON_ONE_PACK) % order.length]];
    notes.tries++;
    const board = draft(level, pack, random);
    if (typeof board === 'string') {
      refuse(board);
      continue;
    }
    const effort = sealEffort(board)?.effort;
    if (effort === undefined) refuse('no answer');
    else if (!inBand(effort, band))
      refuse(effort < band[0] ? 'too easy' : 'too hard');
    else {
      const dealt = prove(board, band);
      if (dealt) return { ...dealt, notes };
      refuse('not proven');
    }
  }
  notes.reserve = true;
  return {
    ...fromReserve(`seal:${level}:${seed}`, reserve, (board) =>
      prove(board, band),
    ),
    notes,
  };
}
