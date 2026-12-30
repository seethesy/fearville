import { boardSize, solveBoard } from '../rite/board.ts';
import { solveLab } from '../rite/lab.ts';
import { KILLING } from '../rite/grid/vocabulary.ts';
import { put, type Piece } from '../rite/placing.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
import { gridOf } from './boards/mask.ts';
import { openPuzzle } from './open.ts';
import type { AnyPuzzle, MaskPuzzle, SpellPuzzle } from './room-deals.ts';
import { focusedGroup, groupAt, moveSeal, type SealPlay } from './seal/play.ts';
import { moveSouls, soulStep, type SoulsPlay } from './souls/play.ts';
import {
  altarStep,
  placeStep,
  pourStep,
  RESET,
  slideStep,
  startPosition,
  type Position,
} from './run.ts';

/**
 * The most positions one search looks at. A Worker's clock stands still while
 * it computes, so a search is bounded by its size and not by its time: this
 * many take under a fifth of a second, and every board the Puzzle Room deals
 * is solved from its start in fewer.
 */
const SEARCH = 60_000;

/** The steps (run.ts) from a position to the end; undefined for no way there. */
type Solver = (
  puzzle: StandalonePuzzle,
  at: Position,
) => string[] | null | undefined;

/** One piece at a time, west to east, the suspect of a place first. */
function placeAll({ grid }: StandalonePuzzle, at: Position) {
  const out: string[] = [];
  let rows = at.placements;
  for (const answer of grid!.solution.toSorted(
    (a, b) => a.location - b.location,
  ))
    for (const kind of ['character', 'activity'] as const) {
      const piece: Piece = { kind, value: answer[kind] };
      // The killing never leaves the scene of the crime.
      const fixed = kind === 'activity' && piece.value === KILLING;
      if (piece.value < 0 || (fixed && grid!.scope)) continue;
      const next = put(rows, piece, answer.location);
      if (next === rows) continue;
      rows = next;
      out.push(placeStep(rows));
    }
  return out;
}

/** One control at a time. */
function setAltar({ ritual }: StandalonePuzzle, at: Position) {
  const out: string[] = [];
  let { altar } = at;
  for (const { control, value } of ritual!.target) {
    if (altar.find((entry) => entry.control === control)?.value === value)
      continue;
    altar = altar.map((entry) =>
      entry.control === control ? { ...entry, value } : entry,
    );
    out.push(altarStep(altar));
  }
  return out;
}

/** The paths of the answer, for the souls that are not home yet. */
function guideAll({ board, answer }: MaskPuzzle, { souls }: Position) {
  if (board.game !== 'souls' || !souls) return null;
  const out: string[] = [];
  let at: SoulsPlay | null = souls;
  for (const [i, path] of answer.entries()) {
    if (at.paths.routes[i]) continue;
    for (const [n, cell] of path.entries()) {
      const step = soulStep(at, n ? 'draw' : 'start', cell);
      at = moveSouls(board, at, step);
      // One of the player's own paths is in the way.
      if (!at || at.warning) return null;
      out.push(step);
    }
  }
  return out;
}

/** The wards of the answer that do not stand yet, stone by stone. */
function wardAll({ board, answer }: MaskPuzzle, { seal }: Position) {
  if (board.game !== 'seal' || !seal) return null;
  const grid = gridOf(board.mask);
  const out: string[] = [];
  let at: SealPlay | null = seal;
  const send = (step: string) => {
    at = at && moveSeal(board, at, step);
    out.push(step);
  };
  for (const ward of answer) {
    const taken = ward.map((cell) => groupAt(at!, cell));
    if (
      taken[0]?.formed &&
      taken[0].cells.length === ward.length &&
      taken.every((group) => group === taken[0])
    )
      continue;
    // A ward or a draft of the player's own is in the way.
    if (taken.some(Boolean)) return null;
    const placed = [ward[0]];
    send(`w${ward[0]}`);
    while (at && placed.length < ward.length) {
      const [from, to] = placed
        .flatMap((from) =>
          grid.neighbors(from).map((to) => [from, to] as const),
        )
        .find(([, to]) => ward.includes(to) && !placed.includes(to))!;
      placed.push(to);
      send(`w${from}>${to}`);
    }
    if (at && !focusedGroup(at)?.formed) send('wf');
    if (!at) return null;
  }
  return out;
}

/** The words that are missing, in the order of the crossword. */
const castAll = ({ answer }: SpellPuzzle, { spell }: Position) =>
  answer.words.filter((_, slot) => !spell?.placed[slot]);

/** The games a conceded puzzle can be shown solving itself in. */
const SOLVERS: Partial<Record<Pattern, Solver>> = {
  board: ({ board }, { blocks }) =>
    solveBoard(blocks, SEARCH, Infinity, boardSize(board!))?.map((move) =>
      slideStep(
        blocks.find(({ id }) => id === move.block)!,
        move,
      ),
    ),
  lab: (_, { vials }) =>
    solveLab(vials, SEARCH)?.map(({ from, to }) => pourStep(from, to)),
  grid: placeAll,
  ritual: setAltar,
};

/**
 * The steps that solve a puzzle from where it stands. From a dead end, or when
 * the search gives up, they begin with a reset and go from the start. Empty
 * when there is nothing to show.
 */
export function solutionFrom(puzzle: AnyPuzzle, at: Position): string[] {
  const solve = (from: Position) => {
    switch (puzzle.pattern) {
      case 'souls':
        return guideAll(puzzle, from);
      case 'seal':
        return wardAll(puzzle, from);
      case 'spell':
        return castAll(puzzle, from);
      default:
        return SOLVERS[puzzle.pattern]?.(puzzle, from);
    }
  };
  const here = solve(at);
  if (here) return here;
  const over = solve(startPosition(openPuzzle(puzzle)));
  return over ? [RESET, ...over] : [];
}
