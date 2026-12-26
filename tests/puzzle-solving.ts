// Plays a Puzzle Room puzzle to its end, for tests of what happens to it.
import { boardSize, slide, solveBoard } from '../lib/rite/board.ts';
import { pour, solveLab } from '../lib/rite/lab.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import {
  altarStep,
  CHECK,
  placeStep,
  pourStep,
  slideStep,
  type OpenPuzzle,
} from '../lib/puzzles/run.ts';

/** The steps that solve an Escape board or a laboratory from its start. */
export function solvingSteps(puzzle: OpenPuzzle): string[] {
  if (puzzle.board) {
    const size = boardSize(puzzle.board);
    let blocks = puzzle.board.blocks;
    return solveBoard(blocks, 400_000, undefined, size)!.map((move) => {
      const step = slideStep(
        blocks.find((b) => b.id === move.block)!,
        move,
      );
      blocks = slide(blocks, move, size)!;
      return step;
    });
  }
  let vials = puzzle.lab!.vials;
  return solveLab(vials, 400_000)!.map((move) => {
    vials = pour(vials, move)!;
    return pourStep(move.from, move.to);
  });
}
/** The steps that solve any puzzle, given its answer. */
export const answerSteps = (puzzle: StandalonePuzzle): string[] =>
  puzzle.grid
    ? [placeStep(puzzle.grid.solution), CHECK]
    : puzzle.ritual
      ? [altarStep(puzzle.ritual.target), CHECK]
      : solvingSteps(puzzle);
