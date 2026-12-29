import { cellAt, placeOf, type Cell, type Grid } from '../boards/mask.ts';

// Whether every soul can still reach its grave: an exact search that looks at
// every way the paths can run, not only the ones that look promising. It goes
// over the board square by square and keeps, for each way the paths can cross
// the line between the squares it has passed and the ones to come, the shortest
// paths that get there. So the work follows the width of the board and not the
// number of routes, and "none" is a proof.

/** Two squares to join, in the order a found route runs. */
export type Ends = readonly [Cell, Cell];
/** A search never ends in a guess: out of work, it is `unsure`. */
export type Completion =
  | { kind: 'found'; routes: Cell[][]; squares: number; work: number }
  | { kind: 'none'; work: number }
  | { kind: 'unsure'; work: number };

/**
 * The most crossings one search looks at. An operation count and never a clock,
 * so the same question has the same answer on every device.
 */
export const SEARCH_WORK = 200_000;

// What crosses the line in one place: nothing (0), one end of a stretch of path
// that touches no soul yet (its other end crosses further right or further
// left), or the path of a pair, counted from `PAIR`.
const OPENS = 1;
const CLOSES = 2;
const PAIR = 3;
/** Places are digits of one number, which holds 13 of them exactly. */
const DIGIT = 16;
const MOST_PAIRS = DIGIT - PAIR;

/** `POWER[i]` moves a digit to place `i`. */
const POWER = Array.from({ length: 14 }, (_, i) => DIGIT ** i);
/** Every crossing after one square, with the one before it that got there. */
type Layer = {
  index: Map<number, number>;
  lines: number[];
  squares: number[];
  from: number[];
};
const layer = (): Layer => ({
  index: new Map(),
  lines: [],
  squares: [],
  from: [],
});

const place = (line: number, at: number) =>
  Math.floor(line / POWER[at]) % DIGIT;
/** Where the other end of the stretch at `at` crosses. */
function mate(line: number, at: number) {
  const step = place(line, at) === OPENS ? 1 : -1;
  let depth = 0;
  for (let i = at; ; i += step) {
    const here = place(line, i);
    if (here === OPENS) depth += step;
    else if (here === CLOSES) depth -= step;
    if (!depth) return i;
  }
}
/** The line with another path at the far end of the stretch at `at`. */
function renamed(line: number, at: number, path: number) {
  const other = mate(line, at);
  return line + (path - place(line, other)) * POWER[other];
}
/**
 * The line once the two paths that meet in a square are one, both still
 * written at `x` and beside it, or -1 where they may not meet.
 */
function joined(line: number, x: number, left: number, up: number) {
  if (left >= PAIR && up >= PAIR) return left === up ? line : -1;
  if (left >= PAIR) return renamed(line, x + 1, left);
  if (up >= PAIR) return renamed(line, x, up);
  // Both ends of one stretch: a ring that leads nowhere.
  if (left === OPENS && up === CLOSES) return -1;
  if (left !== up) return line;
  return left === OPENS
    ? renamed(line, x + 1, OPENS)
    : renamed(line, x, CLOSES);
}

/** Joins every pair of ends by paths over free squares that share none. */
export function complete(
  grid: Grid,
  pairs: readonly Ends[],
  taken: Iterable<Cell> = [],
  most = SEARCH_WORK,
): Completion {
  if (pairs.length > MOST_PAIRS) return { kind: 'unsure', work: 0 };
  // The line runs along the shorter side.
  const turned = grid.width > grid.height;
  const width = turned ? grid.height : grid.width;
  const height = turned ? grid.width : grid.height;
  const at = (x: number, y: number) => (turned ? cellAt(y, x) : cellAt(x, y));
  const blocked = new Set<Cell>(taken);
  const pairAt = new Map<Cell, number>();
  pairs.forEach((ends, i) => ends.forEach((end) => pairAt.set(end, i + PAIR)));
  for (const end of pairAt.keys())
    if (blocked.has(end) || !grid.has(end)) return { kind: 'none', work: 0 };
  const free = (x: number, y: number) =>
    x < width && y < height && grid.has(at(x, y)) && !blocked.has(at(x, y));

  let now = layer();
  now.index.set(0, 0);
  now.lines.push(0);
  now.squares.push(0);
  now.from.push(-1);
  const layers = [now];
  let work = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const next = layer();
      const down = free(x, y + 1);
      const right = free(x + 1, y);
      const pair = pairAt.get(at(x, y));
      const open = free(x, y);
      const keep = (line: number, squares: number, from: number) => {
        const known = next.index.get(line);
        if (known === undefined) {
          next.index.set(line, next.lines.length);
          next.lines.push(line);
          next.squares.push(squares);
          next.from.push(from);
        } else if (squares < next.squares[known]) {
          next.squares[known] = squares;
          next.from[known] = from;
        }
      };
      // At the end of a row the line moves down, one place to the right.
      const row = x === width - 1 ? DIGIT : 1;
      const [here, beside] = [POWER[x] * row, POWER[x + 1] * row];
      for (let i = 0; i < now.lines.length; i++) {
        if (++work > most) return { kind: 'unsure', work };
        const line = now.lines[i];
        const squares = now.squares[i];
        const both = Math.floor(line / POWER[x]) % (DIGIT * DIGIT);
        const left = both % DIGIT;
        const up = (both - left) / DIGIT;
        /** The line with nothing left crossing into this square. */
        const past = (now: number) => (now - both * POWER[x]) * row;
        const goOn = (path: number) => {
          if (down) keep(past(line) + path * here, squares + 1, i);
          if (right) keep(past(line) + path * beside, squares + 1, i);
        };
        // Only a free square was ever entered, so nothing crosses into others.
        if (!open) keep(line * row, squares, i);
        else if (pair !== undefined) {
          const into = left || up;
          if (left && up) continue;
          if (!into) goOn(pair);
          else if (into < PAIR)
            keep(past(renamed(line, left ? x : x + 1, pair)), squares + 1, i);
          else if (into === pair) keep(past(line), squares + 1, i);
        } else if (left && up) {
          const one = joined(line, x, left, up);
          if (one >= 0) keep(past(one), squares + 1, i);
        } else if (left || up) goOn(left || up);
        else {
          keep(line * row, squares, i);
          if (down && right)
            keep(line * row + OPENS * here + CLOSES * beside, squares + 1, i);
        }
      }
      if (!next.lines.length) return { kind: 'none', work };
      layers.push(next);
      now = next;
    }
  const squares = now.squares[0];
  return { kind: 'found', routes: routesOf(), squares, work };

  /** Follows the crossings back to the start, and the paths from their souls. */
  function routesOf() {
    const near = new Map<Cell, Cell[]>();
    const link = (a: Cell, b: Cell) => {
      near.set(a, [...(near.get(a) ?? []), b]);
      near.set(b, [...(near.get(b) ?? []), a]);
    };
    let i = 0;
    for (let n = layers.length - 1; n > 0; n--) {
      const x = (n - 1) % width;
      const y = Math.floor((n - 1) / width);
      const shifted = x === width - 1 ? 1 : 0;
      const line = layers[n].lines[i];
      if (place(line, x + shifted)) link(at(x, y), at(x, y + 1));
      if (!shifted && place(line, x + 1)) link(at(x, y), at(x + 1, y));
      i = layers[n].from[i];
    }
    return pairs.map(([start]) => {
      const route = [start];
      for (;;) {
        const on = near
          .get(route.at(-1)!)
          ?.find((cell) => cell !== route.at(-2));
        if (on === undefined) return route;
        route.push(on);
      }
    });
  }
}

/** Whether routes, one for each pair, guide every soul by the rules alone. */
export function guides(
  grid: Grid,
  pairs: readonly Ends[],
  routes: readonly (readonly Cell[])[],
) {
  const ends = new Set(pairs.flat());
  const used = new Set<Cell>();
  return (
    routes.length === pairs.length &&
    routes.every((route, i) => {
      const [soul, grave] = pairs[i];
      const [first, last] = [route[0], route.at(-1)];
      return (
        route.length > 1 &&
        ((first === soul && last === grave) ||
          (first === grave && last === soul)) &&
        route.every((cell, n) => {
          const fits =
            grid.has(cell) &&
            !used.has(cell) &&
            (!n || grid.neighbors(route[n - 1]).includes(cell)) &&
            (n === 0 || n === route.length - 1 || !ends.has(cell));
          used.add(cell);
          return fits;
        })
      );
    })
  );
}

/** Squares from `start` to every free square that can be reached, itself 0. */
export function distances(
  grid: Grid,
  start: Cell,
  taken: ReadonlySet<Cell>,
): Map<Cell, number> {
  const far = new Map<Cell, number>([[start, 0]]);
  for (const [cell, steps] of far)
    for (const near of grid.neighbors(cell))
      if (!far.has(near) && !taken.has(near)) far.set(near, steps + 1);
  return far;
}

/** Steps between two squares with nothing in the way. */
export function apart(a: Cell, b: Cell) {
  const [p, q] = [placeOf(a), placeOf(b)];
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
}
