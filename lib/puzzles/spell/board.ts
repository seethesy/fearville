import type { Level } from '../../rite/levels.ts';

/** Where a word of the crossword stands: its first square, and its way. */
export type Slot = { x: number; y: number; down: boolean; length: number };
/** One line of the verse: its text, and for a blank the number of its slot. */
export type VerseLine = (string | number)[];
/**
 * What a player may see before a word is cast. Words are named by their place
 * in `slots` and never spelled out; letters are lower case.
 */
export type SpellBoard = {
  game: 'spell';
  /** The letters of the cauldron, in the order they first stand. */
  letters: string;
  slots: Slot[];
  /** The letters shown at the start. */
  given: { x: number; y: number; letter: string }[];
  verse: VerseLine[];
};
/** What only the server knows until a word is found or the puzzle is over. */
export type SpellAnswer = {
  /** The word of each slot. */
  words: string[];
  /** Every other accepted word the letters spell. */
  extras: string[];
};

type Rung = {
  letters: 6 | 7 | 8;
  words: number;
  /** Letters shown at the start. */
  given: number;
  /** Rarer words, at least. Without `rarer` every word is an easy one. */
  rarer?: number;
};
/** The ten levels. */
export const SPELL_LEVELS: Record<Level, Rung> = {
  1: { letters: 6, words: 5, given: 4 },
  2: { letters: 6, words: 6, given: 4 },
  3: { letters: 6, words: 7, given: 3 },
  4: { letters: 7, words: 7, given: 3, rarer: 1 },
  5: { letters: 7, words: 8, given: 2, rarer: 1 },
  6: { letters: 7, words: 9, given: 2, rarer: 2 },
  7: { letters: 8, words: 9, given: 1, rarer: 2 },
  8: { letters: 8, words: 10, given: 1, rarer: 3 },
  9: { letters: 8, words: 11, given: 0, rarer: 3 },
  10: { letters: 8, words: 12, given: 0, rarer: 3 },
};
export const verseLines = (words: number) => (words >= 9 ? 6 : 5);

/** The room for the crossword on a phone 390 px wide, and its squares there. */
const ROOM = { width: 300, height: 284, most: 40 };
export const squareSize = (columns: number, rows: number) =>
  Math.min(ROOM.most, ROOM.width / columns, ROOM.height / rows);
export const gridSize = (slots: readonly Slot[]) => ({
  columns: Math.max(
    ...slots.map(({ x, down, length }) => x + (down ? 1 : length)),
  ),
  rows: Math.max(
    ...slots.map(({ y, down, length }) => y + (down ? length : 1)),
  ),
});
/** The squares of a slot, first letter first. */
export const slotCells = ({ x, y, down, length }: Slot) =>
  Array.from({ length }, (_, i) => ({
    x: x + (down ? 0 : i),
    y: y + (down ? i : 0),
  }));
export const cellKey = ({ x, y }: { x: number; y: number }) => `${x},${y}`;

/** Sets are named by their letters in alphabetical order. */
export const setOf = ({ letters }: SpellBoard) =>
  letters
    .split('')
    .sort((a, b) => (a < b ? -1 : 1))
    .join('');
