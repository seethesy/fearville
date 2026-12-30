import type { AnyPuzzle } from './room-deals.ts';
import type { OpenPuzzle } from './run.ts';
import { digestOf } from './spell/digest.ts';

/**
 * The puzzle without its answer and without the fewest moves it takes. The
 * words of Spellcaster go as digests that `salt`, the attempt's id, makes its
 * own.
 */
export function openPuzzle(puzzle: AnyPuzzle, salt = ''): OpenPuzzle {
  if ('answer' in puzzle) {
    if (puzzle.pattern === 'spell') {
      const digest = (word: string) => digestOf(salt, word);
      const { words, extras } = puzzle.answer;
      return {
        spell: {
          ...puzzle.board,
          salt,
          words: words.map(digest),
          // Their order would say which comes first in a word list.
          extras: extras.map(digest).sort((a, b) => (a < b ? -1 : 1)),
        },
      };
    }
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
