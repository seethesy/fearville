import { cellKey, slotCells, type SpellBoard } from './board.ts';
import type { Cast, SpellPlay } from './play.ts';

/** The board in words, for a screen reader. It says what the scene shows and
 * nothing more. */
export function readBoard(
  board: SpellBoard,
  placed: readonly (string | undefined)[],
) {
  const known = new Map(
    board.given.map(({ letter, ...cell }) => [cellKey(cell), letter]),
  );
  board.slots.forEach((slot, n) => {
    slotCells(slot).forEach((cell, i) => {
      const letter = placed[n]?.[i];
      if (letter) known.set(cellKey(cell), letter);
    });
  });
  return {
    verse: board.verse.map((line) =>
      line
        .map((piece) =>
          typeof piece === 'string' ? piece : (placed[piece] ?? 'blank'),
        )
        .join(''),
    ),
    words: board.slots.map((slot, n) => {
      const way = `${slot.length} letters ${slot.down ? 'down' : 'across'}`;
      if (placed[n]) return `${way}: ${placed[n]}`;
      const letters = slotCells(slot).map(
        (cell) => known.get(cellKey(cell))?.toUpperCase() ?? 'blank',
      );
      return `${way}: ${letters.join(', ')}`;
    }),
  };
}

/** What a cast did, in a sentence. */
export function castText(
  outcome: Cast['outcome'],
  word: string,
  { placed }: SpellPlay,
) {
  const found = placed.filter(Boolean).length;
  switch (outcome) {
    case 'right':
      return found === placed.length
        ? `${word} is right. Every word is found.`
        : `${word} is right. ${found} of ${placed.length} words found.`;
    case 'extra':
      return `${word} is an extra word.`;
    case 'again':
      return `${word} is found already.`;
    default:
      return `${word} is not one of the words.`;
  }
}
