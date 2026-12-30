import type { AnyPuzzle } from './room-deals.ts';
import type { OpenPuzzle } from './run.ts';

/** The puzzle without its answer and without the fewest moves it takes. */
export function openPuzzle(puzzle: AnyPuzzle): OpenPuzzle {
  if ('answer' in puzzle) {
    const { board } = puzzle;
    return board.game === 'seal' ? { seal: board } : { souls: board };
  }
  const { board, lab, grid, ritual } = puzzle;
  if (board) return { board: { size: board.size, blocks: board.blocks } };
  if (lab) return { lab: { vials: lab.vials } };
  if (grid)
    return {
      grid: {
        ...(grid.scope ? { scope: grid.scope } : {}),
        clues: grid.clues.map(({ id, text, holder, revealNight }) => ({
          id,
          text,
          holder,
          revealNight,
        })),
      },
    };
  const { book, omens, altar, rules } = ritual!;
  return { ritual: { book, omens, altar, rules } };
}
