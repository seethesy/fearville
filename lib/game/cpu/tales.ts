// The different stories an Evil player tells different people. It pays to
// say something else to somebody who would not believe the first story, and
// it costs a player their good name once two listeners compare notes.
import { bluffScore, lastNight } from './bluff.ts';
import { known } from './hearing.ts';
import { atLeast, isVillager, nameOfRole, rolesInScript } from './lore.ts';
import { ownTeam } from './pact.ts';
import { claimedRoles, isDead, nameIn } from './record.ts';
import { townIssue } from './truth.ts';
import type {
  Archetype,
  Claim,
  Draw,
  Sight,
  Skill,
  Whispered,
} from './types.ts';

/** How much each skill minds that two listeners may compare notes. */
const MINDS: Record<Skill, number> = {
  New: 0,
  Casual: 0.12,
  Skilled: 0.35,
  Expert: 0.45,
};
/** How gladly each kind of player tells somebody another story. */
const BOLD: Record<Archetype, number> = {
  Sleuth: 0,
  Leader: 0,
  Follower: -0.05,
  Quiet: -0.1,
  Bluffer: 0.2,
  Chaotic: 0.15,
  Breaker: 0.1,
};

type RoleLine = Whispered & { claim: Extract<Claim, { kind: 'role' }> };
/** The roles a player told others in private that they have, its team left out. */
const toldAside = (sight: Pick<Sight, 'mind'>) =>
  sight.mind.heard
    .filter(
      (s): s is RoleLine => s.by === sight.mind.seat && s.claim.kind === 'role',
    )
    .map(({ claim: { role }, with: seats }) => ({
      role,
      to: seats.filter((id) => id !== sight.mind.seat && !ownTeam(sight, id)),
    }))
    .filter(({ to }) => to.length);

/** Whether the whole table heard a player say what they are. */
const saidAloud = ({ open, mind }: Pick<Sight, 'open' | 'mind'>) =>
  open.spoken.some((s) => s.by === mind.seat && s.claim.kind === 'role');
/**
 * The other role a player has told these listeners and keeps to with them, or
 * ''. A new player does not remember who heard what.
 */
export function toldThem(
  sight: Pick<Sight, 'open' | 'mind'>,
  others: readonly string[] | null,
): string {
  const { mind } = sight;
  if (!others || !mind.tales || !atLeast(mind.cpu.skill, 'Casual')) return '';
  if (saidAloud(sight)) return '';
  const role = toldAside(sight).findLast(({ to }) =>
    to.some((id) => others.includes(id)),
  )?.role;
  return role && mind.tales[role] ? role : '';
}

/** Who would hear of `role` now and has heard another from this player. */
const knowBetter = (
  sight: Pick<Sight, 'mind'>,
  others: readonly string[] | null,
  role: string,
) =>
  new Set(
    toldAside(sight)
      .filter((t) => t.role !== role)
      .flatMap(({ to }) => to.filter((id) => !others || others.includes(id))),
  ).size;
/** What it costs to claim a role before them. */
export const exposed = (
  sight: Pick<Sight, 'mind'>,
  others: readonly string[] | null,
  role: string,
): number =>
  sight.mind.tales
    ? MINDS[sight.mind.cpu.skill] * Math.min(2, knowBetter(sight, others, role))
    : 0;

/**
 * Another role to tell these listeners, and how much better or worse that is
 * than the usual one. Null when nobody has heard a story yet, or the whole
 * table has, and for players who know that these have.
 */
export function otherTale(
  sight: Sight,
  others: readonly string[] | null,
  draw: Draw,
): { role: string; gain: number; why: string } | null {
  const { mind, open } = sight;
  const { skill, archetype } = mind.cpu;
  if (mind.side !== 'evil' || !others || !mind.bluff) return null;
  const claims = claimedRoles(known(sight));
  const told = toldAside(sight);
  const has = new Set(told.flatMap(({ to }) => to));
  // A new player does not remember who heard what.
  const wary = atLeast(skill, 'Casual');
  if (saidAloud(sight) || !has.size) return null;
  if (wary && others.some((id) => has.has(id))) return null;
  const today = lastNight(sight);
  const role = rolesInScript(open)
    .map((r) => r.id)
    .filter(
      (id) =>
        isVillager(id) &&
        id !== mind.bluff &&
        !Object.values(claims).includes(id) &&
        !Object.values(mind.pact ?? {}).some(([first]) => first === id) &&
        !townIssue({ kind: 'role', role: id }, mind.seat, today, open),
    )
    .map((id) => ({
      id,
      score: bluffScore(sight, id) + 0.1 * draw(`tale ${id}`),
    }))
    .sort((a, b) => b.score - a.score)[0]?.id;
  if (!role) return null;
  const name = nameIn(open);
  // Somebody who has that role themselves knows at once.
  const owner = others.find((id) => claims[id] === mind.bluff);
  const living = [...has].filter((id) => !isDead(open, id));
  const near = open.together.some(
    ({ seats }) =>
      seats.some((id) => others.includes(id)) &&
      seats.some((id) => has.has(id)) &&
      !seats.includes(mind.seat),
  );
  const compare = Math.min(1, 1 - 0.7 ** living.length + (near ? 0.4 : 0));
  const gain =
    (owner && wary ? 0.4 : 0) +
    BOLD[archetype] +
    0.15 * draw('tale') +
    (wary ? 0 : 0.3) -
    MINDS[skill] * compare;
  const first = `${[...has].map(name).join(' and ')} heard that I am the ${nameOfRole(told[0].role)}`;
  return {
    role,
    gain,
    why: !wary
      ? 'I do not remember what I told the others.'
      : owner
        ? `${first}, but ${name(owner)} has that role.`
        : `${first}. I do not think they will compare notes.`,
  };
}

/**
 * Naming somebody to these listeners after naming one of them to that
 * player, so that they suspect each other.
 */
export function playsOff(
  { mind }: Pick<Sight, 'mind'>,
  others: readonly string[] | null,
  target: string,
): number {
  if (!others || mind.side !== 'evil') return 0;
  const told = mind.heard.some(
    ({ by, claim, with: seats }) =>
      by === mind.seat &&
      claim.kind === 'accuse' &&
      others.includes(claim.target) &&
      seats.includes(target),
  );
  return told ? Math.max(0, 0.1 + BOLD[mind.cpu.archetype]) : 0;
}

/**
 * What an Evil player told others before that is not what it says now: another
 * role, or another suspect on the same day. For the log.
 */
export function differs(
  sight: Sight,
  others: readonly string[] | null,
  claim: Claim,
): { to: string[]; claim: Claim } | null {
  const { mind, view } = sight;
  if (
    mind.side !== 'evil' ||
    (claim.kind !== 'role' && claim.kind !== 'accuse')
  )
    return null;
  for (const s of mind.heard.toReversed()) {
    if (s.by !== mind.seat || s.claim.kind !== claim.kind) continue;
    const to = s.with.filter(
      (id) => id !== mind.seat && !others?.includes(id) && !ownTeam(sight, id),
    );
    if (!to.length) continue;
    const other =
      claim.kind === 'role'
        ? s.claim.kind === 'role' && s.claim.role !== claim.role
        : others &&
          s.day === view.day &&
          s.claim.kind === 'accuse' &&
          s.claim.target !== claim.target;
    if (other) return { to, claim: s.claim };
  }
  return null;
}
