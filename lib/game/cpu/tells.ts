// What a player gives away while they speak, and what others make of it. A
// tell is something the whole table could notice. It never says whether the
// player lied: a nervous honest player shows one, too. Only CPU players have
// them, and nothing here is ever read from a person.
import { lies } from './bluff.ts';
import { knowsTeam } from './day.ts';
import { drawsFor } from './draw.ts';
import { claimKey } from './talk-text.ts';
import type {
  Archetype,
  Claim,
  Draw,
  Sight,
  Skill,
  Spoken,
  TellKind,
} from './types.ts';

/** Each kind in the words of somebody who saw it. */
export const TELL_TEXT: Record<TellKind, string> = {
  slow: 'took a long time to answer',
  changed: 'changed their story halfway through',
  detail: 'gave more detail than anybody asked for',
  eyes: 'would not look at anybody',
};
/** How often each skill shows one, when they lie and when they do not. */
const SHOWS: Record<Skill, [lie: number, honest: number]> = {
  New: [0.45, 0.12],
  Casual: [0.35, 0.1],
  Skilled: [0.24, 0.08],
  Expert: [0.14, 0.06],
};
const KINDS: Record<Archetype, [TellKind, TellKind]> = {
  Sleuth: ['detail', 'slow'],
  Leader: ['detail', 'changed'],
  Follower: ['slow', 'eyes'],
  Quiet: ['eyes', 'slow'],
  Bluffer: ['detail', 'changed'],
  Chaotic: ['changed', 'eyes'],
  Breaker: ['slow', 'changed'],
};

/** Whether the player does not believe what they say. */
export function insincere(claim: Claim, sight: Sight): boolean {
  const { mind } = sight;
  const told = (key: string) =>
    mind.results.some((r) => claimKey({ kind: 'result', ...r }) === key);
  const ours = (id: string) => mind.mates.includes(id) || id === mind.boss;
  switch (claim.kind) {
    case 'role':
      return ![mind.role, ...mind.roles].includes(claim.role);
    case 'result':
      return lies(sight) && !told(claimKey(claim));
    case 'accuse':
      return knowsTeam(sight) && !ours(claim.target);
    case 'defend':
      return claim.target === mind.seat
        ? mind.side === 'evil'
        : knowsTeam(sight) && ours(claim.target);
    default:
      return false;
  }
}

/** The tell a player shows as they say something, if any. */
export function tellOf(
  claim: Claim,
  sight: Sight,
  draw: Draw,
): TellKind | undefined {
  const { skill, archetype } = sight.mind.cpu;
  const [lie, honest] = SHOWS[skill];
  if (draw('tell') >= (insincere(claim, sight) ? lie : honest)) return;
  return KINDS[archetype][draw('tell kind') < 0.7 ? 0 : 1];
}

/**
 * What a tell is worth against its player, by who saw it. It is always less
 * than what two claims that cannot both be true are worth to them.
 */
const WEIGHT: Record<Exclude<Skill, 'New'>, number> = {
  Casual: 0.35,
  Skilled: 0.55,
  Expert: 0.75,
};
export type Noticed = {
  seat: string;
  weight: number;
  tell: TellKind;
  text: string;
};
/** What one player makes of every tell they saw. */
export function noticed(
  spoken: readonly Spoken[],
  me: string,
  skill: Skill,
): Noticed[] {
  const times: Record<string, number> = {};
  return spoken.flatMap(({ by, tell, n }) => {
    if (!tell || by === me) return [];
    times[by] = (times[by] ?? 0) + 1;
    const base =
      skill === 'New'
        ? // A new player makes too much of one and does not see the next.
          drawsFor(me, by)(`tell ${n}`) < 0.5
          ? 0.45
          : 0
        : WEIGHT[skill];
    // The second says less than the first, and the fifth nothing new.
    return base && times[by] < 5
      ? [{ seat: by, weight: base / times[by], tell, text: TELL_TEXT[tell] }]
      : [];
  });
}
