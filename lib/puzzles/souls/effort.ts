import type { SoulsBoard } from '../boards/boards.ts';
import { gridOf, placeOf, type Cell, type Grid } from '../boards/mask.ts';
import { likeness } from '../boards/variety.ts';
import { complete, distances, type Ends } from './completion.ts';

// How hard a Lost Souls board is: not its size, but how often the way that
// looks right is not. A player leads the nearest soul first, straight and with
// few bends, never walls another soul in where they can see it, and tries the
// next way when one turns out to leave no answer.

export type SoulsEffort = {
  /**
   * Obvious routes that spoil the board: of each soul's most direct ways, the
   * three with the fewest bends, those after which no answer is left.
   */
  traps: number;
  /** Souls that get in each other's way when both go straight home. */
  clashes: number;
  /** Squares the shortest answer walks beyond every soul's shortest way. */
  detour: number;
  /** Paths that player completes and must take back. */
  wrong: number;
  /** What the levels are cut by. */
  effort: number;
};
/** A clash and a wrong path each make a player rethink two routes. */
const weigh = (each: Omit<SoulsEffort, 'effort'>): SoulsEffort => ({
  ...each,
  effort: each.traps + each.detour + 2 * each.clashes + 2 * each.wrong,
});

const OBVIOUS = 3;
/** Ways the player tries for one soul before turning to another. */
const TRIES = 5;
/** Routes listed at one length, and the longest detour the player thinks of. */
const MOST_ROUTES = 120;
const MOST_DETOUR = 6;

function bends(route: readonly Cell[]) {
  let count = 0;
  for (let i = 2; i < route.length; i++) {
    const [a, b] = [placeOf(route[i - 2]), placeOf(route[i])];
    if (a.x !== b.x && a.y !== b.y) count++;
  }
  return count;
}
/** The routes of one length between two ends, straightest first. */
export function routesOf(
  grid: Grid,
  [start, end]: Ends,
  taken: ReadonlySet<Cell>,
  squares: number,
) {
  const far = distances(grid, end, taken);
  const found: Cell[][] = [];
  const route = [start];
  const extend = () => {
    const last = route.at(-1)!;
    if (last === end) found.push([...route]);
    else
      for (const cell of grid.neighbors(last)) {
        if (found.length >= MOST_ROUTES) return;
        const left = far.get(cell);
        if (
          left === undefined ||
          route.length + 1 + left > squares ||
          (cell === end && route.length + 1 < squares) ||
          route.includes(cell)
        )
          continue;
        route.push(cell);
        extend();
        route.pop();
      }
  };
  extend();
  return found
    .map((cells) => ({ cells, bends: bends(cells) }))
    .sort((a, b) => a.bends - b.bends)
    .map(({ cells }) => cells);
}

/** The pairs of a board as ends to join. */
export const endsOf = (board: SoulsBoard): Ends[] =>
  board.pairs.map(({ soul, grave }) => [soul, grave]);

/** Everything a path of `pair` may not enter: other ends and set paths. */
function wallsFor(pairs: readonly Ends[], pair: Ends, taken: Iterable<Cell>) {
  const walls = new Set<Cell>(taken);
  for (const ends of pairs) for (const end of ends) walls.add(end);
  for (const end of pair) walls.delete(end);
  return walls;
}

/** No square of `route` is on a path of `answer` but the one at `own`. */
const clearOf = (answer: Cell[][], own: number, route: Cell[]) =>
  answer.every(
    (path, i) => i === own || !path.some((at) => route.includes(at)),
  );

function countTraps(
  grid: Grid,
  pairs: readonly Ends[],
  direct: number[],
  answer: Cell[][],
) {
  let traps = 0;
  pairs.forEach((pair, i) => {
    const others = pairs.filter((_, j) => j !== i);
    const walls = wallsFor(pairs, pair, []);
    for (const route of routesOf(grid, pair, walls, direct[i] + 1).slice(
      0,
      OBVIOUS,
    ))
      if (
        // The known answer goes on around it, so there is nothing to search.
        !clearOf(answer, i, route) &&
        complete(grid, others, route).kind !== 'found'
      )
        traps++;
  });
  return traps;
}
function countClashes(
  grid: Grid,
  pairs: readonly Ends[],
  direct: number[],
  answer: Cell[][],
) {
  let clashes = 0;
  for (let i = 0; i < pairs.length; i++)
    for (let j = 0; j < i; j++) {
      const straight = direct[i] + direct[j] + 2;
      if (answer[i].length + answer[j].length <= straight) continue;
      const both = [pairs[i], pairs[j]];
      const others = pairs.filter((_, n) => n !== i && n !== j).flat();
      const found = complete(grid, both, others);
      if (found.kind !== 'found' || found.squares > straight) clashes++;
    }
  return clashes;
}

/** Plays the board through as the player above, counting the wrong paths. */
function playThrough(
  grid: Grid,
  pairs: readonly Ends[],
  answer: readonly Cell[][],
) {
  /** Paths known to end the board from where the player stands. */
  let known = new Map(pairs.map((pair, i) => [pair, answer[i]]));
  const taken = new Set<Cell>();
  let open = [...pairs];
  let aside = new Set<Ends>();
  let wrong = 0;
  /** A way for one soul that keeps the rest solvable, if the player hits it. */
  const attempt = (pair: Ends, steps: number) => {
    const walls = wallsFor(open, pair, taken);
    const others = open.filter((other) => other !== pair);
    let tries = 0;
    for (let more = 0; more <= MOST_DETOUR; more += 2)
      for (const route of routesOf(grid, pair, walls, steps + 1 + more)) {
        const after = [...taken, ...route];
        const walledIn = others.some(
          (other) =>
            !distances(grid, other[0], wallsFor(open, other, after)).has(
              other[1],
            ),
        );
        if (walledIn) continue;
        const clear = others.every(
          (other) => !known.get(other)!.some((cell) => route.includes(cell)),
        );
        if (clear) return route;
        const rest = complete(grid, others, after);
        if (rest.kind === 'found') {
          known = new Map(others.map((other, i) => [other, rest.routes[i]]));
          return route;
        }
        wrong++;
        if (++tries === TRIES) return undefined;
      }
    return undefined;
  };
  while (open.length) {
    const nearest = open
      .filter((pair) => !aside.has(pair))
      .map((pair) => ({
        pair,
        steps: distances(grid, pair[0], wallsFor(open, pair, taken)).get(
          pair[1],
        )!,
      }))
      .sort((a, b) => a.steps - b.steps)[0];
    let pair = nearest?.pair;
    let route = pair && attempt(pair, nearest.steps);
    if (pair && !route) {
      aside.add(pair);
      continue;
    }
    if (!route) {
      // Nothing obvious is left: the player works the whole board out.
      wrong += TRIES;
      pair = open[0];
      route = known.get(pair)!;
    }
    for (const cell of route) taken.add(cell);
    open = open.filter((other) => other !== pair);
    aside = new Set();
  }
  return wrong;
}

/** Steps of every soul's shortest way past the others' ends, if it has one. */
export function directSteps(grid: Grid, pairs: readonly Ends[]) {
  const steps = pairs.map((pair) =>
    distances(grid, pair[0], wallsFor(pairs, pair, [])).get(pair[1]),
  );
  return steps.every((each) => each !== undefined) ? steps : undefined;
}

/**
 * The effort of a board that has an answer; none for one that has not. A search
 * that gives up on the way counts as one that finds nothing. On the boards of
 * the four levels no search comes near its limit (docs/room-boards.md).
 */
export function soulsEffort(raw: SoulsBoard): SoulsEffort | undefined {
  const { board } = likeness(raw);
  const grid = gridOf(board.mask);
  const pairs = endsOf(board);
  const direct = directSteps(grid, pairs);
  const answer = complete(grid, pairs);
  if (!direct || answer.kind !== 'found') return undefined;
  const total = direct.reduce((sum, steps) => sum + steps + 1, 0);
  return weigh({
    traps: countTraps(grid, pairs, direct, answer.routes),
    clashes: countClashes(grid, pairs, direct, answer.routes),
    detour: answer.squares - total,
    wrong: playThrough(grid, pairs, answer.routes),
  });
}
