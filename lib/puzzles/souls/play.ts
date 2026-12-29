import type { SoulsBoard } from '../boards/boards.ts';
import { cellAt, gridOf, isStep, placeOf, type Cell } from '../boards/mask.ts';
import { connect, noPaths, type SoulsPaths } from './connect.ts';

/** Only accepted routes constrain the search. Every draft keeps its drawn
 * order, including a replacement still standing over its accepted route. */
export type SoulsPlay = {
  paths: SoulsPaths;
  drafts: Cell[][];
  active: number;
  warning?: 'partner' | 'sealed' | 'unsure';
};

export const startSouls = (board: SoulsBoard): SoulsPlay => ({
  paths: noPaths(board),
  drafts: board.pairs.map(() => []),
  active: -1,
});

export const soulsSolved = ({ paths }: SoulsPlay) =>
  paths.routes.every(Boolean);

const codes = {
  start: 's',
  resume: 'r',
  draw: 'd',
  cancel: 'x',
  clear: 'c',
} as const;
export function soulStep(
  state: SoulsPlay,
  action: keyof typeof codes,
  cell: Cell,
) {
  return codes[action] + state.paths.revision + '/' + cell;
}

export const endpoint = (board: SoulsBoard, cell: Cell) =>
  board.pairs.findIndex((pair) => pair.soul === cell || pair.grave === cell);

/** All the intervening squares, including holes. A diagonal has no unique
 * trace and the caller must wait until the pointer returns to the path. */
export function across(from: Cell, to: Cell): Cell[] {
  const a = placeOf(from);
  const b = placeOf(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx && dy) return [];
  return Array.from({ length: Math.abs(dx || dy) }, (_, i) =>
    cellAt(a.x + Math.sign(dx) * (i + 1), a.y + Math.sign(dy) * (i + 1)),
  );
}

/** One square or an explicit edit of one route. The clock, retries and
 * pointer samples never enter the transcript. A refused connection leaves
 * its tip in place, so a different turn can be tried immediately. */
export function moveSouls(
  board: SoulsBoard,
  state: SoulsPlay,
  step: string,
): SoulsPlay | null {
  const match = /^([srdxc])(0|[1-9]\d*)\/(\d+:\d+)$/.exec(step);
  if (!match || soulsSolved(state)) return null;
  const [, code, revision, cell] = match;
  const { paths, drafts, active } = state;
  const grid = gridOf(board.mask);
  if (Number(revision) !== paths.revision || !grid.has(cell)) return null;
  const target = endpoint(board, cell);
  if (code === codes.start) {
    if (target < 0) return null;
    return { paths, drafts: drafts.with(target, [cell]), active: target };
  }
  if (code === codes.resume) {
    const pair = drafts.findIndex((path) => path.at(-1) === cell);
    return pair < 0 || pair === active ? null : { paths, drafts, active: pair };
  }
  const path = drafts[active];
  if (!path?.length) return null;
  if (code === codes.cancel || code === codes.clear) {
    const clear = code === codes.clear;
    if (cell !== path[0] || (clear && !paths.routes[active])) return null;
    return {
      paths: clear
        ? {
            revision: paths.revision + 1,
            routes: paths.routes.with(active, null),
          }
        : paths,
      drafts: drafts.with(active, []),
      active: -1,
    };
  }
  if (!isStep(grid, path.at(-1)!, cell)) return null;
  if (cell === path.at(-2))
    return { paths, drafts: drafts.with(active, path.slice(0, -1)), active };
  if (
    path.includes(cell) ||
    paths.routes.some((other, i) => i !== active && other?.includes(cell)) ||
    (target < 0 &&
      drafts.some((other, i) => i !== active && other.includes(cell)))
  )
    return null;
  const next = [...path, cell];
  if (target < 0) return { paths, drafts: drafts.with(active, next), active };
  const verdict = connect(board, paths, {
    revision: Number(revision),
    path: next,
  });
  switch (verdict.kind) {
    case 'accepted':
      return {
        paths: verdict.paths,
        drafts: drafts.with(active, []),
        active: -1,
      };
    case 'rejected':
      return { paths, drafts, active, warning: verdict.why };
    case 'unsure':
      return { paths, drafts, active, warning: 'unsure' };
    default:
      return null;
  }
}
