// Checks a Spellcaster puzzle by rules written apart from the dealer, and
// plays many puzzles of a level to one player. The tests run it on a few seeds
// and the report on a thousand for every level.
import { readFileSync } from 'node:fs';
import {
  dealSpell,
  letterSets,
  lettersOf,
  type SpellDeal,
} from '../lib/puzzles/spell/deal.ts';
import { nextSpell } from '../lib/puzzles/spell/next.ts';
import type { Level } from '../lib/rite/levels.ts';
import { rng } from '../lib/rite/random.ts';

/** letters, words, shown at the start, rarer words, lines, most squares. */
const LADDER: Record<number, [number, number, number, number, number, number]> =
  {
    1: [6, 5, 4, 0, 5, 9],
    2: [6, 6, 4, 0, 5, 9],
    3: [6, 7, 3, 0, 5, 9],
    4: [7, 7, 3, 1, 5, 9],
    5: [7, 8, 2, 1, 5, 9],
    6: [7, 9, 2, 2, 6, 9],
    7: [8, 9, 1, 2, 6, 10],
    8: [8, 10, 1, 3, 6, 10],
    9: [8, 11, 0, 3, 6, 10],
    10: [8, 12, 0, 3, 6, 10],
  };
/** The words of one tier, read from the generated file as text. */
const data = readFileSync(
  new URL('../lib/puzzles/spell/words/words-data.ts', import.meta.url),
  'utf8',
);
const group = (name: string) =>
  new Set(
    data
      .split(`export const ${name} = [`)[1]
      .split('];')[0]
      .match(/[a-z]{3,8}/g),
  );
const EASY = group('EASY');
const RARER = group('RARER');
const ACCEPTED = group('ACCEPTED');
const read = new Map(
  readFileSync(
    new URL('../lib/puzzles/spell/verse/read-pairings.txt', import.meta.url),
    'utf8',
  )
    .split('\n')
    .filter((row) => row && !row.startsWith('#'))
    .map((row) => {
      const [line, words = ''] = row.split('\t');
      return [line, words.split(' ').filter(Boolean)];
    }),
);
const sorted = (text: string) => text.split('').sort().join('');
/** Whether `letters`, in order, hold every letter of `word`, in order. */
function within(word: string, letters: string) {
  let at = 0;
  for (const letter of sorted(word)) {
    at = letters.indexOf(letter, at) + 1;
    if (!at) return false;
  }
  return true;
}

/** Everything that is wrong with a dealt puzzle. */
export function wrongWith({ board, answer }: SpellDeal, level: number) {
  const [size, count, shown, rarer, lines, most] = LADDER[level];
  const wrong: string[] = [];
  const say = (bad: boolean, what: string) => bad && wrong.push(what);
  const { words } = answer;
  const letters = sorted(board.letters);
  say(letters.length !== size, 'the number of letters');
  say(words.length !== count, 'the number of words');
  say(new Set(words).size !== count, 'a word twice');
  say(board.slots.length !== count, 'a word without its place');
  for (const word of words) {
    say(!within(word, letters), `${word} is not in the letters`);
    say(
      !EASY.has(word) && (level <= 3 || !RARER.has(word)),
      `${word} is not of this level`,
    );
  }
  say(words.filter((word) => word.length === size).length !== 1, 'full word');
  say(words.filter((word) => RARER.has(word)).length < rarer, 'rarer words');
  say(words.includes(board.letters), 'the letters stand as a word');

  // The crossword as squares, and every run of squares read back out of it.
  const squares = new Map<string, string>();
  board.slots.forEach(({ x, y, down, length }, i) => {
    say(length !== words[i].length, 'the length of a place');
    words[i].split('').forEach((letter, j) => {
      const key = down ? `${x},${y + j}` : `${x + j},${y}`;
      say((squares.get(key) ?? letter) !== letter, 'two letters in a square');
      squares.set(key, letter);
    });
  });
  const cells = [...squares.keys()].map((key) => key.split(',').map(Number));
  const wide = Math.max(...cells.map(([x]) => x)) + 1;
  const tall = Math.max(...cells.map(([, y]) => y)) + 1;
  say(Math.min(...cells.flat()) !== 0, 'the corner of the crossword');
  say(wide > most || tall > most, 'the size of the crossword');
  const square = Math.min(40, 300 / wide, 284 / tall);
  say(square < 28, 'squares under 28 px');
  const runs: string[] = [];
  for (const down of [false, true])
    for (const [x, y] of cells) {
      const step = (n: number) =>
        squares.get(down ? `${x},${y + n}` : `${x + n},${y}`);
      if (step(-1)) continue;
      let run = '';
      for (let n = 0; step(n); n++) run += step(n);
      if (run.length > 1) runs.push(run);
    }
  say(
    runs.toSorted().join() !== words.toSorted().join(),
    'the squares spell other words',
  );
  const reached = new Set([cells[0].join()]);
  for (const key of reached) {
    const [x, y] = key.split(',').map(Number);
    for (const near of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ])
      if (squares.has(near.join())) reached.add(near.join());
  }
  say(reached.size !== squares.size, 'the crossword is in parts');

  say(board.given.length !== shown, 'the letters shown');
  say(
    new Set(board.given.map(({ x, y }) => `${x},${y}`)).size !== shown,
    'a letter shown twice',
  );
  for (const { x, y, letter } of board.given)
    say(squares.get(`${x},${y}`) !== letter, 'a wrong letter shown');

  say(board.verse.length !== lines, 'the lines of the verse');
  const texts = board.verse.map((line) =>
    line.map((part) => (typeof part === 'number' ? '{}' : part)).join(''),
  );
  say(new Set(texts).size !== lines, 'a line twice');
  const blanks = board.verse.map((line) =>
    line.filter((part) => typeof part === 'number'),
  );
  say(
    blanks.some((each) => each.length !== 1) ||
      new Set(blanks.flat()).size !== lines,
    'the blanks of the verse',
  );
  texts.forEach((text, i) => {
    const word = words[blanks[i][0]];
    const pairs = read.get(text);
    say(!pairs, `an unknown line: ${text}`);
    const last = i === lines - 1;
    say(
      last
        ? word.length !== size || pairs?.length !== 0
        : !pairs?.includes(word),
      `${word} in "${text}"`,
    );
  });

  const extras = [...EASY, ...RARER, ...ACCEPTED].filter(
    (word) => !words.includes(word) && within(word, letters),
  );
  say(extras.sort().join() !== answer.extras.join(), 'the extra words');
  return { wrong, square };
}

export const sameTwice = (seed: string, level: Level) =>
  JSON.stringify(dealSpell(seed, level)) ===
  JSON.stringify(dealSpell(seed, level));

/**
 * One player's puzzles in a row, as the server deals them. `plain` leaves out
 * the preference for words they have not met. Answers the letters of each and
 * the share of words met in the ten puzzles before.
 */
export function playOn(
  level: Level,
  count: number,
  { name = 'player', plain = false } = {},
) {
  const random = rng(`${name}:${level}`);
  const draw = () => `night-${Math.floor(random() * 2 ** 32).toString(16)}`;
  const times = new Map<string, number>();
  const past: string[][] = [];
  const letters: string[] = [];
  let met = 0;
  let words = 0;
  for (let i = 0; i < count; i++) {
    const recent = new Set(past.slice(-10).flat());
    const next = nextSpell(
      level,
      { times, recent: plain ? new Set() : recent },
      { draw },
    );
    const dealt = dealSpell(next.seed, level).answer.words;
    const set = lettersOf(next.seed, level);
    letters.push(set);
    times.set(set, Math.max(times.get(set) ?? 0, next.times));
    if (past.length >= 10) {
      met += dealt.filter((word) => recent.has(word)).length;
      words += dealt.length;
    }
    past.push(dealt);
  }
  return { letters, share: met / Math.max(1, words) };
}
export const setCount = (level: Level) => letterSets(level).length;
