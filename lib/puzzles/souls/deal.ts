import { rng, shuffle } from '../../rite/random.ts';
import { BOARD_VERSION, readBoard, type SoulsBoard } from '../boards/boards.ts';
import {
  dealNotes,
  fromReserve,
  inBand,
  type Band,
  type Deal,
  type DealLimits,
  type RoomLevel,
} from '../boards/dealing.ts';
import { gridOf, type Cell, type Grid, type Mask } from '../boards/mask.ts';
import { CUTS, silhouette } from '../boards/silhouettes.ts';
import { SOUL_MARKS } from '../boards/marks.ts';
import { apart, complete, guides, type Ends } from './completion.ts';
import { endsOf, soulsEffort, type SoulsEffort } from './effort.ts';
import { SOULS_RESERVE } from './reserve.ts';

export const SOULS_LEVELS: Record<
  RoomLevel,
  {
    /** Squares along a side, least and most; a board is never wider than 7. */
    width: readonly [number, number];
    height: readonly [number, number];
    pairs: readonly [number, number];
    band: Band;
    /** A board aims at some effort from the least up to this one. */
    aim: number;
  }
> = {
  1: { width: [4, 5], height: [4, 6], pairs: [2, 3], band: [1, 4], aim: 3 },
  2: { width: [5, 6], height: [5, 6], pairs: [3, 4], band: [5, 9], aim: 8 },
  3: { width: [5, 7], height: [5, 7], pairs: [4, 5], band: [10, 15], aim: 13 },
  4: { width: [6, 7], height: [6, 8], pairs: [5, 7], band: [16, 40], aim: 21 },
};
/** Boards tried for one deal, and how many share an outline. */
const TRIES = 400;
const TRIES_ON_ONE_OUTLINE = 80;
/** A soul is at least this many steps from its grave. */
const NEAREST = 3;
/** Walks begun for each pair before a board counts as full. */
const WALKS = 12;

export type SoulsDeal = Deal<SoulsBoard, Cell[][], SoulsEffort>;
type Random = () => number;
const between = (random: Random, [least, most]: readonly [number, number]) =>
  least + Math.floor(random() * (most - least + 1));

const boardOf = (
  mask: Mask,
  pairs: readonly Ends[],
  marks: readonly (typeof SOUL_MARKS)[number][],
): SoulsBoard => ({
  game: 'souls',
  version: BOARD_VERSION,
  mask,
  pairs: pairs.map(([soul, grave], i) => ({ ...marks[i], soul, grave })),
});

/**
 * Proves a board as it will be played: it reads back, its answer holds by the
 * rules alone, and its effort is of the level.
 */
function prove(board: SoulsBoard, band: Band) {
  const { grid } = readBoard(board);
  const pairs = endsOf(board);
  const answer = complete(grid, pairs);
  if (answer.kind !== 'found' || !guides(grid, pairs, answer.routes))
    return undefined;
  const effort = soulsEffort(board);
  return effort && inBand(effort.effort, band)
    ? { board, answer: answer.routes, effort }
    : undefined;
}

/** A winding path of `squares` through free ones whose ends stand apart. */
function wander(grid: Grid, free: Set<Cell>, squares: number, random: Random) {
  const path = shuffle([...free], random).slice(0, 1);
  while (path.length && path.length < squares) {
    const ways = grid
      .neighbors(path.at(-1)!)
      .filter((cell) => free.has(cell) && !path.includes(cell));
    if (!ways.length) break;
    path.push(ways[Math.floor(random() * ways.length)]);
  }
  return path.length && apart(path[0], path.at(-1)!) >= NEAREST
    ? path
    : undefined;
}
/**
 * Paths for `count` more pairs beside the ones that stand. Boards are made
 * from paths and not from ends, so none is made that has no answer.
 */
function laid(
  grid: Grid,
  standing: readonly Cell[][],
  count: number,
  random: Random,
) {
  const paths = [...standing];
  const free = new Set<Cell>(grid.cells);
  for (const cell of paths.flat()) free.delete(cell);
  for (let left = count * WALKS; left && count; left--) {
    const longest = Math.ceil(free.size / count) + 1;
    const path = wander(
      grid,
      free,
      between(random, [NEAREST + 1, Math.max(NEAREST + 1, longest)]),
      random,
    );
    if (!path) continue;
    for (const cell of path) free.delete(cell);
    paths.push(path);
    count--;
  }
  return count ? undefined : paths;
}

/**
 * A board of a level, the same one for the same seed. Ends are placed at
 * random and then moved, a pair or two at a time, toward the level's effort.
 */
export function dealSouls(
  seed: string,
  level: RoomLevel,
  {
    tries = TRIES,
    reserve = SOULS_RESERVE[level],
  }: DealLimits<SoulsBoard> = {},
): SoulsDeal {
  const random = rng(`souls:${level}:${seed}`);
  const { width, height, pairs: counts, band, aim } = SOULS_LEVELS[level];
  const marks = shuffle(SOUL_MARKS, random);
  // Else most boards would stop at the first effort their level allows.
  const least = between(random, [band[0], aim]);
  /** The hardest board of the level that fell short of that. */
  let spare: { board: SoulsBoard; effort: number } | undefined;
  const { notes, refuse } = dealNotes();
  while (notes.tries < tries) {
    const mask = silhouette(
      random,
      between(random, width),
      between(random, height),
      CUTS[Math.floor(random() * CUTS.length)],
    );
    if (!mask) {
      notes.tries++;
      refuse('outline');
      continue;
    }
    const grid = gridOf(mask);
    const count = between(random, counts);
    let best: { paths: Cell[][]; far: number } | undefined;
    for (
      let left = Math.min(TRIES_ON_ONE_OUTLINE, tries - notes.tries);
      left > 0;
      left--
    ) {
      notes.tries++;
      const again = random() < 0.5 ? 1 : 2;
      const paths = best
        ? laid(grid, shuffle(best.paths, random).slice(again), again, random)
        : laid(grid, [], count, random);
      if (!paths) {
        refuse('no room');
        continue;
      }
      const pairs = paths.map((path): Ends => [path[0], path.at(-1)!]);
      const board = boardOf(mask, pairs, marks);
      const measured = soulsEffort(board);
      if (!measured) {
        refuse('no room');
        continue;
      }
      const { effort } = measured;
      if (inBand(effort, [least, band[1]])) {
        const dealt = prove(board, band);
        if (dealt) return { ...dealt, notes };
        refuse('not proven');
        continue;
      }
      if (inBand(effort, band) && effort > (spare?.effort ?? 0))
        spare = { board, effort };
      refuse(effort < least ? 'too easy' : 'too hard');
      const far = effort < least ? least - effort : effort - band[1];
      if (!best || far <= best.far) best = { paths, far };
    }
  }
  const last = spare && prove(spare.board, band);
  if (last) return { ...last, notes };
  notes.reserve = true;
  return {
    ...fromReserve(`souls:${level}:${seed}`, reserve, (board) =>
      prove(board, band),
    ),
    notes,
  };
}
