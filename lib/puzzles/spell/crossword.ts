import type { Slot } from './board.ts';

type Placed = Slot & { word: string };
type Grid = Map<number, string>;
// A square's place as one number; words reach past zero while they are placed.
const at = (x: number, y: number) => (y + 32) * 64 + x + 32;

/** The words a word at this place crosses, or -1 where it may not stand. */
function crossings(grid: Grid, word: string, x: number, y: number, dx: number) {
  const dy = 1 - dx;
  if (
    grid.has(at(x - dx, y - dy)) ||
    grid.has(at(x + dx * word.length, y + dy * word.length))
  )
    return -1;
  let crossed = 0;
  let on = false;
  for (let i = 0; i < word.length; i++) {
    const cx = x + dx * i;
    const cy = y + dy * i;
    const here = grid.get(at(cx, cy));
    if (here !== undefined) {
      // Two squares in a row belong to a word that runs the same way.
      if (on || here !== word[i]) return -1;
      crossed++;
    } else if (grid.has(at(cx + dy, cy + dx)) || grid.has(at(cx - dy, cy - dx)))
      return -1;
    on = here !== undefined;
  }
  return crossed;
}

/**
 * One connected crossword of these words, at most `most` squares each way, or
 * nothing when they do not fit this time. Two words never touch side by side,
 * so every row of squares is one of the words. The words stand in the order
 * they were given.
 */
export function crossword(
  words: readonly string[],
  random: () => number,
  most: number,
): Slot[] | undefined {
  const grid: Grid = new Map();
  const placed: Placed[] = [];
  let [left, top, right, bottom] = [0, 0, 0, 0];
  const put = (word: string, x: number, y: number, dx: number) => {
    const dy = 1 - dx;
    for (let i = 0; i < word.length; i++)
      grid.set(at(x + dx * i, y + dy * i), word[i]);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + dx * (word.length - 1));
    bottom = Math.max(bottom, y + dy * (word.length - 1));
    placed.push({ word, x, y, down: !dx, length: word.length });
  };
  let waiting = words
    .map((word) => ({ word, by: random() - word.length }))
    .toSorted((a, b) => a.by - b.by)
    .map(({ word }) => word);
  put(waiting[0], 0, 0, 1);
  waiting = waiting.slice(1);
  // A word that finds no place yet may find one once others stand.
  for (let round = 0; round < 3 && waiting.length; round++)
    waiting = waiting.filter((word) => {
      let best: { rank: number; x: number; y: number; dx: number } | undefined;
      for (const [key, letter] of grid) {
        const cx = (key % 64) - 32;
        const cy = Math.floor(key / 64) - 32;
        for (let i = 0; i < word.length; i++) {
          if (word[i] !== letter) continue;
          for (const dx of [1, 0]) {
            const x = cx - dx * i;
            const y = cy - (1 - dx) * i;
            const crossed = crossings(grid, word, x, y, dx);
            if (crossed < 1) continue;
            const wide =
              Math.max(right, x + dx * (word.length - 1)) -
              Math.min(left, x) +
              1;
            const tall =
              Math.max(bottom, y + (1 - dx) * (word.length - 1)) -
              Math.min(top, y) +
              1;
            if (wide > most || tall > most) continue;
            // More crossings first, then the smaller crossword.
            const rank = wide * tall - crossed * 1000 + random();
            if (!best || rank < best.rank) best = { rank, x, y, dx };
          }
        }
      }
      if (best) put(word, best.x, best.y, best.dx);
      return !best;
    });
  if (waiting.length) return undefined;
  return words.map((word) => {
    const { x, y, down, length } = placed.find((slot) => slot.word === word)!;
    return { x: x - left, y: y - top, down, length };
  });
}
