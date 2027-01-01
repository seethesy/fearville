// What keeps a lie from giving itself away. The best answer for Evil is often
// of one kind: a far-off number for the Carpenter, a Yes for the Lamplighter.
// Told every time, that kind alone would show that the ability fails. So each
// answer is of a kind, a working ability tells each kind so often, and a
// failed one tells none much more often than that. It reads the real game,
// like the measure it limits (evil.ts).
import { alignment } from '../engine/shared.ts';
import {
  apothecaryAnswer,
  exorcistAnswer,
  morticianFinds,
  seenVisitors,
  trackedVisits,
} from '../hof.ts';
import { seats, team } from '../hms.ts';
import { registersEvil } from '../rules/shared.ts';
import { CURSES, type Game, type Player } from '../types.ts';
import type { Weighed } from './evil.ts';

/**
 * How likely a working ability is to say each kind of thing, out of 1. A kind
 * that is missing is one it never says.
 */
export type Usual = Record<string, number>;

/** How often each kind comes up in a list. */
function shares(kinds: readonly string[]): Usual {
  const usual: Usual = {};
  for (const k of kinds) usual[k] = (usual[k] ?? 0) + 1 / kinds.length;
  return usual;
}

/** The kinds of answer that name however many there are. */
export const howMany = (named: { length: number }) =>
  named.length > 1 ? 'more' : named.length ? 'one' : 'none';
/** A Tracker's answer, where the player who was visited may die tonight. */
export const wentTo = (ids: string[], dying: ReadonlySet<string>) =>
  ids.some((id) => dying.has(id)) ? 'dying' : howMany(ids);
/** A curse its player can see, one they cannot, or none. */
export const curseKind = (id: string) => {
  const curse = CURSES.find((c) => c.id === id);
  return curse ? (curse.hidden ? 'hidden' : 'seen') : 'none';
};

/** How many ways there are to take `k` of `n`. */
const ways = (n: number, k: number): number =>
  n < k ? 0 : k === 0 ? 1 : (ways(n - 1, k - 1) * n) / k;
/** How near the two nearest sit, over every way to seat this many Evil. */
export function gapOdds(at: number, evil: number): Usual {
  const apart = (least: number) => {
    const open = at - (least - 1) * evil;
    return ((at / open) * ways(open, evil)) / ways(at, evil);
  };
  const most = Math.floor(at / 2);
  const odds = Array.from({ length: most + 1 }, (_, i) =>
    at - i * evil < evil ? 0 : apart(i + 1),
  );
  return Object.fromEntries(
    Array.from({ length: most }, (_, i) => [
      String(i + 1),
      odds[i] - odds[i + 1],
    ]),
  );
}

/**
 * What a working ability would likely say at this table now. One that looks
 * into a single player: what it would say of each of the others. Null where
 * there is nothing to keep to, because an answer cannot be told for a lie.
 */
export function usualAnswers(
  ability: string,
  g: Game,
  me: Player,
  now: {
    /** The player they used it on dies tonight. */
    dies: boolean;
    dying: ReadonlySet<string>;
    /** The kind of the true answer. */
    real?: string;
  },
): Usual | null {
  const { dies, dying, real } = now;
  const seated = seats(g).filter((p) => p.id !== me.id);
  const living = seated.filter((p) => p.publicAlive);
  switch (ability) {
    case 'apothecary':
      return shares(living.map(apothecaryAnswer));
    case 'watchman':
      // Whoever came to somebody who dies will have to answer for it, so it
      // keeps to one name or several as it was.
      if (dies) return { [real === 'more' ? 'more' : 'one']: 1 };
      return shares(
        living
          .filter((p) => !dying.has(p.id))
          .map((p) => howMany(seenVisitors(g, p.id, me.id))),
      );
    case 'tracker':
      return shares(living.map((p) => wentTo(trackedVisits(g, p.id), dying)));
    case 'mortician':
      return shares(
        seated.map((p) => howMany(morticianFinds(g, p.id, me.id).roles)),
      );
    case 'exorcist':
      return shares(living.map((p) => curseKind(exorcistAnswer(g, p))));
    case 'carpenter': {
      const evil = seats(g).filter((p) => registersEvil(g, p)).length;
      return gapOdds(seated.length + 1, Math.max(2, evil));
    }
    case 'hoflibrarian': {
      // The player the clue is about is Good, and anybody may be the other.
      const evil = seated.filter((p) => alignment(p) === 'evil').length;
      const one = evil / Math.max(1, seated.length - 1);
      return { 'none Evil': 1 - one, 'one Evil': one };
    }
    case 'mayor':
      // Two of the three are real. One may be the second role of a Fractured
      // player, whom nobody hears claim it.
      return { '2 real': 0.9, '1 real': 0.1 };
    case 'teacher':
      return shares(seated.map((p) => team(p.role)));
    default:
      return null;
  }
}

/**
 * The kind of answer to give: the best for Evil as often as it may be told,
 * then the next best, until one is sure to be. `most` is how many times as
 * often as a working ability a failed one may tell a kind, and `roll` the
 * seed's number from 0 to 1. Null where no kind is usual.
 */
export function kindToTell(
  ranked: readonly (Weighed & { kind?: string })[],
  usual: Usual,
  most: number,
  roll: number,
): string | null {
  const kinds = [...new Set(ranked.map((o) => o.kind ?? ''))];
  let left = 1;
  const told = kinds.map((kind) => {
    const share = Math.min(left, most * (usual[kind] ?? 0));
    left -= share;
    return { kind, share };
  });
  let at = roll * (1 - left);
  for (const { kind, share } of told) {
    if (share && at < share) return kind;
    at -= share;
  }
  return told.findLast((x) => x.share)?.kind ?? null;
}
