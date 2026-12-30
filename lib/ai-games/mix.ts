// Who sits at the table of one AI game: what an admin set for each player,
// how many of each kind the whole table is to have, and the draw that fills
// in what was left open. It is made for each game from that game's own seed.
import { drawsFor, pickOne } from '../game/cpu/draw.ts';
import {
  ARCHETYPES,
  SKILLS,
  type Archetype,
  type CpuSettings,
  type Skill,
} from '../game/cpu/types.ts';
import { plural } from './figures.ts';

/** How a player is to play. '' is drawn for each game. */
export type CpuChoice = Omit<CpuSettings, 'archetype' | 'skill'> & {
  archetype: Archetype | '';
  skill: Skill | '';
};
/** In the mix the open seats are drawn from, or exactly so many. */
export type Share = 'in' | number;
/** Archetypes and skills are mixed apart. What is not here is off. */
export type Mix = {
  archetype: Partial<Record<Archetype, Share>>;
  skill: Partial<Record<Skill, Share>>;
};
export type MixKey = keyof Mix;
export const NO_MIX: Mix = { archetype: {}, skill: {} };
export const KINDS: { [K in MixKey]: readonly CpuSettings[K][] } = {
  archetype: ARCHETYPES,
  skill: SKILLS,
};
/** Never drawn unless it is asked for: it plays to break the rules. */
const TESTER = 'Breaker';

export type Plan<K extends MixKey = MixKey> = {
  /** Of each kind with an exact number, how many open seats still get it. */
  owed: [kind: CpuSettings[K], seats: number][];
  /** What the seats left after those are drawn from. */
  pool: CpuSettings[K][];
  /** How many those are. */
  left: number;
  /** Why no game can be drawn, or ''. */
  issue: string;
};
const listed = (words: readonly string[], and = 'and') =>
  words.length > 1
    ? `${words.slice(0, -1).join(', ')} ${and} ${words.at(-1)}`
    : words.join('');
/** How the open seats are to be filled. A player set by hand counts as one. */
export function planOf<K extends MixKey>(
  key: K,
  seats: readonly Pick<CpuChoice, MixKey>[],
  mix: Mix = NO_MIX,
): Plan<K> {
  const kinds = KINDS[key];
  const share = (kind: string) =>
    (mix[key] as Partial<Record<string, Share>>)[kind];
  const byHand = (kind: string) => seats.filter((s) => s[key] === kind).length;
  const exact = kinds.filter((k) => typeof share(k) === 'number');
  const owed = exact.map((k): [CpuSettings[K], number] => [
    k,
    Math.max(0, Number(share(k)) - byHand(k)),
  ]);
  const chosen = kinds.filter((k) => share(k) === 'in');
  const pool = chosen.length
    ? chosen
    : kinds.filter((k) => k !== TESTER && !exact.includes(k));
  const open = seats.filter((s) => !s[key]).length;
  const left = open - owed.reduce((n, [, seats]) => n + seats, 0);
  const over = exact.find((k) => byHand(k) > Number(share(k)));
  const asked = exact.reduce((n, k) => n + Number(share(k)), 0);
  const issue = over
    ? `Table mix: ${plural(byHand(over), 'player')} set to ${over}, and the mix has ${share(over)}.`
    : left < 0
      ? `Table mix: ${asked} asked for by ${key}, and room for ${asked + left}. Lower ${listed(exact, 'or')}.`
      : left > 0 && !pool.length
        ? `Table mix: ${plural(left, 'seat')} without ${key === 'archetype' ? 'an archetype' : 'a skill'}. Raise a number or put one in the mix.`
        : '';
  return { owed, pool, left: Math.max(0, left), issue };
}
/**
 * The exact numbers a kind can have with the rest of the mix as it is: not
 * fewer than are set by hand, and no more than there are open seats.
 */
export function numbersFor<K extends MixKey>(
  key: K,
  kind: CpuSettings[K],
  seats: readonly Pick<CpuChoice, MixKey>[],
  mix: Mix = NO_MIX,
): number[] {
  const { owed, left } = planOf(key, seats, mix);
  const byHand = seats.filter((s) => s[key] === kind).length;
  const most = byHand + left + (owed.find(([k]) => k === kind)?.[1] ?? 0);
  return Array.from({ length: seats.length }, (_, i) => i + 1).filter(
    (n) => n >= byHand && n <= most,
  );
}
/** How far the mix has got, in words. */
export function leftWords(
  key: MixKey,
  seats: readonly Pick<CpuChoice, MixKey>[],
  mix: Mix = NO_MIX,
): string {
  const { pool, left, issue } = planOf(key, seats, mix);
  return (
    issue ||
    (left
      ? `${left} of ${plural(seats.length, 'seat')} left for ${listed(pool, 'or')}.`
      : `All ${seats.length} seats are taken.`)
  );
}
/** The mix with a kind off, in it or at a number. */
export function withShare(
  mix: Mix,
  key: MixKey,
  kind: string,
  share: Share | undefined,
): Mix {
  const { [kind]: _, ...rest } = mix[key] as Record<string, Share>;
  return {
    ...mix,
    [key]: share === undefined ? rest : { ...rest, [kind]: share },
  };
}
/** Why the players cannot be drawn, or ''. */
export const mixIssue = (
  seats: readonly Pick<CpuChoice, MixKey>[],
  mix?: Mix,
): string =>
  planOf('archetype', seats, mix).issue || planOf('skill', seats, mix).issue;

/** The players of the game with this seed. The same seed draws the same. */
export function drawCpus(
  seats: readonly CpuChoice[],
  mix: Mix | undefined,
  seed: string,
): CpuSettings[] {
  const draw = drawsFor(seed, 'players');
  const drawn = <K extends MixKey>(key: K): CpuSettings[K][] => {
    const { owed, pool, left } = planOf(key, seats, mix);
    const kinds = [
      ...owed.flatMap(([kind, n]) => Array.from({ length: n }, () => kind)),
      ...Array.from({ length: left }, (_, i) =>
        pickOne(pool, draw(`${key} ${i}`)),
      ),
    ];
    // Every order of them is as likely, so that no kind has a seat of its own.
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(draw(`${key} seat ${i}`) * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    return seats.map((s) => s[key] || kinds.shift()!) as CpuSettings[K][];
  };
  const archetypes = drawn('archetype');
  const skills = drawn('skill');
  return seats.map((s, i) => ({
    ...s,
    archetype: archetypes[i],
    skill: skills[i],
  }));
}

/** The mix in a request, without what is off. Null for one that is none. */
export function readMix(input: unknown, players: number): Mix | null {
  const given = (input ?? {}) as Record<string, unknown>;
  const mix = { archetype: {}, skill: {} } as Record<
    MixKey,
    Record<string, Share>
  >;
  for (const key of ['archetype', 'skill'] as const)
    for (const [kind, share] of Object.entries(given[key] ?? {})) {
      const fits =
        share === 'in' ||
        (Number.isInteger(share) &&
          Number(share) >= 1 &&
          Number(share) <= players);
      if (!fits || !(KINDS[key] as readonly string[]).includes(kind))
        return null;
      mix[key][kind] = share as Share;
    }
  return mix;
}
/** Whether anything is mixed. */
export const isMixed = (mix: Mix | undefined): mix is Mix =>
  !!mix && Object.keys({ ...mix.archetype, ...mix.skill }).length > 0;
