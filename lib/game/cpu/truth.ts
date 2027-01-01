// Which claims cannot both be true, and which the whole table can see are
// untrue. Both read only what everybody has seen and heard.
import {
  isVillager,
  NIGHT,
  nameOfRole,
  rolesInScript,
  teamOf,
} from './lore.ts';
import { factKey, facts } from './hearing.ts';
import { claimedRoles, nameIn, neighborsOf } from './record.ts';
import { claimKey } from './talk-text.ts';
import type { Claim, Heard, PublicRecord, Result, Spoken } from './types.ts';

export type Contradiction = {
  kind: 'same-role' | 'own-words' | 'results';
  /** The two claims, by their place in what was said. */
  claims: [number, number];
  /** Whoever cannot both be telling the truth. */
  speakers: string[];
  reason: string;
  /** Who passed either claim on, if they did not all hear it themselves. */
  via?: string[];
};

/** Whom a result says its player visited that night. */
export function visited(r: Result): string[] {
  switch (r.ability) {
    case 'detective':
    case 'judge':
      return r.seats;
    case 'watchman':
    case 'tracker':
    case 'mortician':
    case 'apothecary':
    case 'exorcist':
    case 'doctor':
    case 'bodydouble':
    case 'hofmedium':
      return [r.seat];
    default:
      return [];
  }
}

function clash(
  a: Heard,
  b: Heard,
  name: (id: string) => string,
): Omit<Contradiction, 'claims'> | null {
  const [x, y] = [a.claim, b.claim];
  if (x.kind === 'role' && y.kind === 'role') {
    if (a.by === b.by)
      return x.role === y.role
        ? null
        : {
            kind: 'own-words',
            speakers: [a.by],
            reason:
              a.via || b.via || a.with || b.with
                ? `told some they are the ${nameOfRole(x.role)} and others the ${nameOfRole(y.role)}`
                : `claimed the ${nameOfRole(x.role)} and then the ${nameOfRole(y.role)}`,
          };
    return x.role === y.role
      ? {
          kind: 'same-role',
          speakers: [a.by, b.by],
          reason: `${name(a.by)} and ${name(b.by)} both claim the ${nameOfRole(x.role)}`,
        }
      : null;
  }
  if (x.kind === 'role' && y.kind === 'result')
    return roleAndResult(a, b, name);
  if (x.kind === 'result' && y.kind === 'role')
    return roleAndResult(b, a, name);
  if (x.kind === 'result' && y.kind === 'result')
    return twoResults(a, b, name) ?? twoResults(b, a, name);
  return null;
}
function roleAndResult(
  a: Spoken,
  b: Spoken,
  name: (id: string) => string,
): Omit<Contradiction, 'claims'> | null {
  if (a.claim.kind !== 'role' || b.claim.kind !== 'result') return null;
  const { role } = a.claim;
  const r = b.claim.result;
  if (a.by === b.by)
    return r.ability === role
      ? null
      : {
          kind: 'own-words',
          speakers: [a.by],
          reason: `claims the ${nameOfRole(role)} but tells what the ${nameOfRole(r.ability)} learns`,
        };
  if (
    (r.ability === 'hoflibrarian' || r.ability === 'teacher') &&
    r.role === role &&
    !r.seats.includes(a.by)
  )
    return {
      kind: 'results',
      speakers: [a.by, b.by],
      reason: `${name(b.by)} places the ${nameOfRole(role)} elsewhere than ${name(a.by)}`,
    };
  return null;
}
// What one followed or watched against where the other says they were.
function twoResults(
  a: Spoken,
  b: Spoken,
  name: (id: string) => string,
): Omit<Contradiction, 'claims'> | null {
  if (a.claim.kind !== 'result' || b.claim.kind !== 'result') return null;
  if (a.claim.night !== b.claim.night) return null;
  // Whoever has two stories of one night made one of them up.
  if (a.by === b.by)
    return {
      kind: 'own-words',
      speakers: [a.by],
      reason: `tells night ${a.claim.night} in two ways`,
    };
  const r = a.claim.result;
  const went = visited(b.claim.result);
  if (!went.length) return null;
  const denied =
    (r.ability === 'tracker' &&
      r.seat === b.by &&
      went.some((id) => !r.visited.includes(id))) ||
    (r.ability === 'watchman' &&
      went.includes(r.seat) &&
      !r.visitors.includes(b.by));
  return denied
    ? {
        kind: 'results',
        speakers: [a.by, b.by],
        reason: `${name(a.by)} did not see ${name(b.by)} where they say they were on night ${a.claim.night}`,
      }
    : null;
}

/** How many of the claims made so far `claim` would clash with. */
export function clashesWith(
  claim: Claim,
  by: string,
  record: Pick<PublicRecord, 'seats' | 'spoken'>,
): number {
  const said = { n: record.spoken.length + 1, day: 0, by, claim };
  const told = new Set<string>();
  let clashes = 0;
  for (const s of facts(record.spoken)) {
    const key = factKey(s);
    if (told.has(key)) continue;
    told.add(key);
    if (clash(s, said, String)) clashes++;
  }
  return clashes;
}

const found = new WeakMap<
  readonly Spoken[],
  { heard: number; list: Contradiction[] }
>();
/** Every pair of claims that cannot both be true. What somebody passed on is
 * held against whoever is said to have told them (`facts`). */
export function claimContradictions(
  spoken: readonly Heard[],
  record: Pick<PublicRecord, 'seats'>,
): Contradiction[] {
  // The list only grows, so what was compared before stands.
  const kept = found.get(spoken) ?? { heard: 0, list: [] };
  if (kept.heard === spoken.length) return kept.list;
  const name = nameIn(record as PublicRecord);
  const seen = new Set<string>();
  const told = spoken.filter((s) => {
    if (s.claim.kind !== 'role' && s.claim.kind !== 'result') return false;
    const key = factKey(s);
    return !seen.has(key) && !!seen.add(key);
  });
  const list = [...kept.list];
  told.forEach((b, i) => {
    if (b.n <= kept.heard) return;
    for (const a of told.slice(0, i)) {
      const c = clash(a, b, name);
      const via = [a.via, b.via].filter((id) => id !== undefined);
      if (c)
        list.push({ ...c, claims: [a.n, b.n], ...(via.length && { via }) });
    }
  });
  found.set(spoken, { heard: spoken.length, list });
  return list;
}

// ------------------------------------------------- what the town is sure of

/** Alive when `night` began, as the table saw it. */
const livedInto = (record: PublicRecord, id: string, night: number) =>
  !record.deaths.some((d) => d.seat === id && d.n < night);

function resultIssue(
  r: Result,
  night: number,
  by: string,
  today: number,
  record: PublicRecord,
): string {
  const acts = NIGHT[r.ability];
  if (night > today) return 'that night has not been';
  if (night < acts.from || (acts.once && night > 1))
    return 'that role does not act on that night';
  if (!livedInto(record, by, night)) return 'they were dead that night';
  const went = visited(r);
  if (went.includes(by)) return 'nobody visits themselves';
  if (new Set(went).size !== went.length) return 'one player twice';
  const living = (id: string) => livedInto(record, id, night);
  if (!['detective', 'judge'].includes(r.ability))
    for (const id of went)
      if (living(id) === !!acts.dead)
        return acts.dead ? 'that player was alive' : 'that player was dead';
  switch (r.ability) {
    case 'carpenter':
      return r.gap >= 1 && r.gap <= Math.floor(record.seats.length / 2)
        ? ''
        : 'no two seats are that far apart';
    case 'teacher': {
      const near = neighborsOf(record, by);
      return r.seats.every((id) => near.includes(id))
        ? ''
        : 'those are not their neighbors';
    }
    case 'hoflibrarian':
      return r.seats.includes(by)
        ? 'they are one of the two'
        : isVillager(r.role)
          ? ''
          : 'a Librarian learns of a Villager';
    case 'watchman':
      return r.visitors.every((id) => living(id) && id !== by && id !== r.seat)
        ? ''
        : 'the dead visit nobody';
    case 'tracker':
      return r.visited.every((id) => id !== r.seat)
        ? ''
        : 'nobody visits themselves';
    case 'doctor':
      return record.deaths.some(
        (d) => d.seat === r.seat && d.n === night && d.at === 'night',
      )
        ? 'that player died that night'
        : '';
  }
  return '';
}

/** The seat a role has been shown to be at, or ''. */
function provenAt(record: PublicRecord, role: string): string {
  return record.declared.find((d) => d.role === role && d.worked)?.by ?? '';
}

/**
 * Why everybody at the table can tell that a claim by `by` is untrue, or ''
 * while they cannot. `today` is the last night that is over.
 */
export function townIssue(
  claim: Claim,
  by: string,
  today: number,
  record: PublicRecord,
): string {
  const dead = (id: string) => record.deaths.some((d) => d.seat === id);
  switch (claim.kind) {
    case 'role': {
      const { role } = claim;
      if (!rolesInScript(record).some((r) => r.id === role))
        return 'that role is not in this script';
      if (teamOf(role) === 'traveler' && !record.counts.neutral)
        return 'no Traveler is in this game';
      const at = provenAt(record, role);
      if (at && at !== by) return 'another player has shown they hold it';
      const said = record.spoken.some(
        (s) => s.by === by && s.claim.kind === 'role' && s.claim.role !== role,
      );
      return said ? 'they claimed another role before' : '';
    }
    case 'result': {
      const own = claimedRoles(record)[by];
      if (own && own !== claim.result.ability)
        return 'their claimed role learns something else';
      const before = record.spoken.some(
        (s) =>
          s.by === by &&
          s.claim.kind === 'result' &&
          s.claim.night === claim.night &&
          claimKey(s.claim) !== claimKey(claim),
      );
      if (before) return 'they told that night differently before';
      return resultIssue(claim.result, claim.night, by, today, record);
    }
    case 'accuse':
      return claim.of === 'horror' && dead(claim.target)
        ? 'a dead Horror would have ended the game'
        : '';
    case 'vote':
      return dead(claim.target) ? 'the dead are not nominated' : '';
    default:
      return '';
  }
}
