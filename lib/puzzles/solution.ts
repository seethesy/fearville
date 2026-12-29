import { boardSize, solveBoard } from '../rite/board.ts';
import { solveLab } from '../rite/lab.ts';
import { KILLING } from '../rite/grid/vocabulary.ts';
import { put, type Piece } from '../rite/placing.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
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
export function solutionFrom(puzzle: StandalonePuzzle, at: Position): string[] {
  const solve = SOLVERS[puzzle.pattern];
  const here = solve?.(puzzle, at);
  if (here) return here;
  const over = solve?.(puzzle, startPosition(puzzle));
  return over ? [RESET, ...over] : [];
}
