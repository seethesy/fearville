import type { SoulsBoard } from '../boards/boards.ts';
import { gridOf, isStep, type Cell } from '../boards/mask.ts';
import { complete, SEARCH_WORK } from './completion.ts';
import { endsOf } from './effort.ts';

// Judges one finished route of Lost Souls. A route is right when every other
// soul can still be led home around it, whichever answer the player has in
// mind, so it is never compared with a stored one.

/**
 * The paths a board stands with, one place for each of its pairs. `revision`
 * goes up with every accepted route and with nothing else, so an answer to a
 * question about an older board is known as one.
 */
export type SoulsPaths = {
  readonly revision: number;
  readonly routes: readonly (readonly Cell[] | null)[];
};
export const noPaths = (board: SoulsBoard): SoulsPaths => ({
  revision: 0,
  routes: board.pairs.map(() => null),
});

/**
 * A drawn path, from either end, and the revision it was drawn on. A line that
 * is still being drawn or was parked is not sent, and has no other way in.
 */
export type SoulsAttempt = { revision: number; path: readonly Cell[] };

/** Why a path is no path of this board. */
export type IllegalPath =
  | 'start' // it does not begin at a soul or a grave
  | 'gap' // a step to a square that is not beside the last one
  | 'revisit' // a square twice
  | 'through' // on through a soul or a grave
  | 'crossed'; // over an accepted path

export type SoulsVerdict = {
  /**
   * The board after this attempt: the very same object unless the route was
   * accepted, so nothing else can change what the player has.
   */
  paths: SoulsPaths;
} & (
  | { kind: 'accepted'; solved: boolean }
  /** The only verdict that is a mistake: a finished route that is wrong. */
  | { kind: 'rejected'; why: 'partner' | 'sealed' }
  /** Nothing to judge: a path that breaks a rule, or stops short of an end. */
  | { kind: 'illegal'; why: IllegalPath }
  | { kind: 'open' }
  /** The search ran out of work. Neither right nor wrong; it may be retried. */
  | { kind: 'unsure' }
  /** Drawn on a board that has changed since. */
  | { kind: 'stale' }
);

export function connect(
  board: SoulsBoard,
  paths: SoulsPaths,
  { revision, path }: SoulsAttempt,
  most = SEARCH_WORK,
): SoulsVerdict {
  if (revision !== paths.revision) return { kind: 'stale', paths };
  const grid = gridOf(board.mask);
  const pairs = endsOf(board);
  const pairAt = new Map(
    pairs.flatMap((ends, i) => ends.map((end) => [end, i] as const)),
  );
  const illegal = (why: IllegalPath): SoulsVerdict => ({
    kind: 'illegal',
    why,
    paths,
  });

  const pair = pairAt.get(path[0]);
  if (pair === undefined) return illegal('start');
  // The route this one replaces is not in its way.
  const others = paths.routes.filter((route, i) => route && i !== pair);
  const taken = new Set<Cell>(others.flatMap((route) => route ?? []));
  const passed = new Set([path[0]]);
  for (let i = 1; i < path.length; i++) {
    const cell = path[i];
    if (!isStep(grid, path[i - 1], cell)) return illegal('gap');
    if (passed.has(cell)) return illegal('revisit');
    if (taken.has(cell)) return illegal('crossed');
    if (pairAt.has(cell) && i < path.length - 1) return illegal('through');
    passed.add(cell);
  }
  const reached = pairAt.get(path.at(-1)!);
  if (path.length === 1 || reached === undefined)
    return { kind: 'open', paths };
  if (reached !== pair) return { kind: 'rejected', why: 'partner', paths };

  const waiting = pairs.filter((_, i) => i !== pair && !paths.routes[i]);
  const rest = complete(grid, waiting, [...taken, ...path], most);
  if (rest.kind === 'unsure') return { kind: 'unsure', paths };
  if (rest.kind === 'none') return { kind: 'rejected', why: 'sealed', paths };
  return {
    kind: 'accepted',
    solved: !waiting.length,
    paths: {
      revision: paths.revision + 1,
      routes: paths.routes.map((route, i) => (i === pair ? [...path] : route)),
    },
  };
}
