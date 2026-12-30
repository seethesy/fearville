import type { SpellBoard } from './board.ts';
import { digestOf } from './digest.ts';

/**
 * The board as the page holds it: every word only as a digest, which is
 * enough to judge a cast at once and without a connection.
 */
export type SpellView = SpellBoard & {
  salt: string;
  /** The digest of each slot's word. */
  words: string[];
  /** The digests of the extra words, in the order of the digests. */
  extras: string[];
};
export type SpellPlay = {
  /** The word of each slot that has been found. */
  placed: (string | undefined)[];
  /** The extra words found, first one first. */
  extras: string[];
  /** How often each placed word was cast again. */
  again: Record<string, number>;
};
export const startSpell = (view: SpellView): SpellPlay => ({
  placed: view.slots.map(() => undefined),
  extras: [],
  again: {},
});

/** Fewer letters than this are never a word here. */
export const SHORTEST = 3;
/** Casts of placed words an attempt keeps; what follows changes nothing. */
export const MOST_AGAIN = 99;

export type Cast =
  | { outcome: 'right'; slot: number; play: SpellPlay }
  | { outcome: 'again'; slot: number; play: SpellPlay }
  | { outcome: 'extra'; play: SpellPlay }
  | { outcome: 'wrong' };

/**
 * What a word does. Right and extra words count once. A placed word cast
 * again is told apart, and costs nothing; everything else is wrong, a known
 * extra word included, and leaves no trace.
 */
export function castSpell(
  view: SpellView,
  play: SpellPlay,
  word: string,
): Cast {
  if (word.length < SHORTEST || !/^[a-z]+$/.test(word))
    return { outcome: 'wrong' };
  const before = play.placed.indexOf(word);
  if (before >= 0) {
    const total = Object.values(play.again).reduce((sum, n) => sum + n, 0);
    const again = { ...play.again, [word]: (play.again[word] ?? 0) + 1 };
    return {
      outcome: 'again',
      slot: before,
      play: total < MOST_AGAIN ? { ...play, again } : play,
    };
  }
  const digest = digestOf(view.salt, word);
  const slot = view.words.indexOf(digest);
  if (slot >= 0)
    return {
      outcome: 'right',
      slot,
      play: { ...play, placed: play.placed.with(slot, word) },
    };
  return view.extras.includes(digest) && !play.extras.includes(word)
    ? { outcome: 'extra', play: { ...play, extras: [...play.extras, word] } }
    : { outcome: 'wrong' };
}
export const spellSolved = ({ placed }: SpellPlay) => placed.every(Boolean);
