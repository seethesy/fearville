import { UserError } from '../../http/response.ts';
import type { Level } from '../../rite/levels.ts';
import { rng, shuffle } from '../../rite/random.ts';
import {
  cellKey,
  slotCells,
  SPELL_LEVELS,
  verseLines,
  type Slot,
  type SpellAnswer,
  type SpellBoard,
  type VerseLine,
} from './board.ts';
import { crossword } from './crossword.ts';
import { LETTERS } from './words/letters-data.ts';
import { CLOSING } from './verse/bank.ts';
import { linesOfWords } from './verse/pairings.ts';
import { wordTiers } from './words/words.ts';

export type SpellDeal = { board: SpellBoard; answer: SpellAnswer };

/** What a set of letters spells, each word by what it is used for. */
type Spelled = {
  /** Words that use every letter. */
  full: string[];
  /** Shorter words that may be dealt. */
  easy: string[];
  rarer: string[];
  /** Every accepted word. */
  all: string[];
};
export function spelledBy(letters: string, level: Level): Spelled {
  const have = new Uint8Array(26);
  for (const letter of letters) have[letter.charCodeAt(0) - 97]++;
  const used = new Uint8Array(26);
  const spelled: Spelled = { full: [], easy: [], rarer: [], all: [] };
  const lines = linesOfWords();
  const { rarer } = SPELL_LEVELS[level];
  for (const [word, tier] of wordTiers()) {
    if (word.length > letters.length) continue;
    used.fill(0);
    let fits = true;
    for (let i = 0; i < word.length && fits; i++) {
      const letter = word.charCodeAt(i) - 97;
      fits = ++used[letter] <= have[letter];
    }
    if (!fits) continue;
    spelled.all.push(word);
    if (tier === 'accepted' || (tier === 'rarer' && rarer === undefined))
      continue;
    if (word.length === letters.length) spelled.full.push(word);
    else if (lines.has(word)) spelled[tier].push(word);
  }
  return spelled;
}

const sets = new Map<Level, string[]>();
/** The sets of letters of a level, each once, in one order for good. */
export function letterSets(level: Level): readonly string[] {
  let known = sets.get(level);
  if (!known) {
    // Each entry ends with the last level its letters serve.
    known = LETTERS[SPELL_LEVELS[level].letters]
      .split(' ')
      .filter((entry) => parseInt(entry.slice(-1), 36) >= level)
      .map((entry) => entry.slice(0, -1));
    sets.set(level, known);
  }
  return known;
}
/**
 * The letters a seed deals. What follows its last dot names another board of
 * the same letters and does not change them.
 */
export function lettersOf(seed: string, level: Level) {
  const known = letterSets(level);
  const dot = seed.lastIndexOf('.');
  const stem = dot > 0 ? seed.slice(0, dot) : seed;
  return known[Math.floor(rng(`letters:${level}:${stem}`)() * known.length)];
}

/** Words for a crossword, the one that uses every letter last. */
function chooseWords(spelled: Spelled, level: Level, random: () => number) {
  const { words, rarer: least = 0 } = SPELL_LEVELS[level];
  const full = spelled.full[Math.floor(random() * spelled.full.length)];
  const rarer = shuffle(spelled.rarer, random);
  const owed = Math.max(0, least - Number(wordTiers().get(full) === 'rarer'));
  const first = rarer.splice(0, owed);
  const rest = shuffle([...spelled.easy, ...rarer], random);
  const chosen = [...first, ...rest.slice(0, words - 1 - first.length)];
  return first.length === owed && chosen.length === words - 1
    ? [...shuffle(chosen, random), full]
    : undefined;
}

/**
 * The letters shown at the start. Each opens a word that has none yet, away
 * from a crossing where it can.
 */
function chooseGiven(
  slots: readonly Slot[],
  words: readonly string[],
  count: number,
  random: () => number,
) {
  const crossed = new Map<string, number>();
  const cells = slots.map((slot, at) =>
    slotCells(slot).map((cell, i) => {
      const key = cellKey(cell);
      crossed.set(key, (crossed.get(key) ?? 0) + 1);
      return { ...cell, key, letter: words[at][i] };
    }),
  );
  const given = new Map<string, SpellBoard['given'][number]>();
  const show = (cell: (typeof cells)[number][number]) =>
    given.set(cell.key, { x: cell.x, y: cell.y, letter: cell.letter });
  const longest = shuffle(cells, random).toSorted(
    (a, b) => b.length - a.length,
  );
  for (const word of longest) {
    if (given.size === count) break;
    if (word.some(({ key }) => given.has(key))) continue;
    const by = shuffle(word, random).toSorted(
      (a, b) => crossed.get(a.key)! - crossed.get(b.key)!,
    );
    show(by[0]);
  }
  for (const word of longest) {
    const single = word.filter(
      ({ key }) => crossed.get(key) === 1 && !given.has(key),
    );
    if (given.size < count && single.length > 1) show(single[0]);
  }
  return given.size === count ? [...given.values()] : undefined;
}

/** A line of the bank as the page draws it, its blank by its slot. */
const verseLine = (line: string, slot: number): VerseLine => {
  const [before, after] = line.split('{}');
  return [before, slot, after].filter((part) => part !== '');
};
/** The verse: a line each for some of the words, and the last for `full`. */
function writeVerse(words: readonly string[], random: () => number) {
  const count = verseLines(words.length) - 1;
  const known = linesOfWords();
  const used = new Set<string>();
  const verse: VerseLine[] = [];
  const last = words.length - 1;
  for (const slot of shuffle([...words.keys()].slice(0, last), random)) {
    if (verse.length === count) break;
    const free = known.get(words[slot])!.filter((line) => !used.has(line));
    const line = free[Math.floor(random() * free.length)];
    if (line === undefined) continue;
    used.add(line);
    verse.push(verseLine(line, slot));
  }
  const closing = CLOSING[Math.floor(random() * CLOSING.length)];
  return verse.length === count
    ? [...verse, verseLine(closing, last)]
    : undefined;
}

/** The letters in an order that is no word. */
function stir(letters: string, full: readonly string[], random: () => number) {
  let order = letters;
  do order = shuffle(letters.split(''), random).join('');
  while (full.includes(order));
  return order;
}

/** How often a set of letters is tried before the seed is given up. */
const TRIES = 400;
/** The puzzle of a seed; `spelled` saves reading the words again. */
export function dealSpell(
  seed: string,
  level: Level,
  {
    letters = lettersOf(seed, level),
    spelled = spelledBy(letters, level),
    tries = TRIES,
  }: { letters?: string; spelled?: Spelled; tries?: number } = {},
): SpellDeal {
  const random = rng(`spell:${level}:${seed}`);
  const { given: count, letters: size } = SPELL_LEVELS[level];
  for (let i = 0; i < tries; i++) {
    const words = chooseWords(spelled, level, random);
    const slots = words && crossword(words, random, size < 8 ? 9 : 10);
    if (!slots) continue;
    const given = chooseGiven(slots, words, count, random);
    const verse = given && writeVerse(words, random);
    if (!verse) continue;
    return {
      board: {
        game: 'spell',
        letters: stir(letters, spelled.full, random),
        slots,
        given,
        verse,
      },
      answer: {
        words,
        extras: spelled.all.filter((word) => !words.includes(word)).toSorted(),
      },
    };
  }
  throw new UserError('No puzzle is ready. Try again.', 503);
}
