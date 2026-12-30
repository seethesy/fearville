import { hash } from '../http/credentials.ts';
import { sameEscape, sameLaboratory } from '../rite/same-puzzle.ts';
import { boardText, type RoomBoard } from './boards/boards.ts';
import type { AnyPuzzle } from './room-deals.ts';
import { setOf } from './spell/board.ts';

/**
 * A name for the board itself: the same for any two puzzles that are the same
 * under other names or colours, whatever seed or settings dealt them.
 */
export function boardKey(puzzle: AnyPuzzle | RoomBoard): Promise<string> {
  if ('answer' in puzzle) {
    if (puzzle.pattern !== 'spell') return boardKey(puzzle.board);
    // Laid out another way, or in another verse, it is the same words to find.
    const words = [...puzzle.answer.words].sort((a, b) => (a < b ? -1 : 1));
    return hash(`spell:${setOf(puzzle.board)}:${words.join(' ')}`);
  }
  if ('game' in puzzle) return hash(`${puzzle.game}:${boardText(puzzle)}`);
  const text = puzzle.board
    ? sameEscape(puzzle.board)
    : puzzle.lab
      ? sameLaboratory(puzzle.lab.vials)
      : JSON.stringify(
          puzzle.grid
            ? [
                puzzle.grid.clues.map((clue) => clue.text).sort(),
                // Two cases can share their words and differ in who is in them.
                ...(puzzle.grid.scope ? [puzzle.grid.scope] : []),
              ]
            : [puzzle.ritual?.omens, puzzle.ritual?.book, puzzle.ritual?.rules],
        );
  return hash(`${puzzle.pattern}:${text}`);
}
