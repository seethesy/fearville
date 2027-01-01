// What an accusation rests on, and what it is worth to whoever hears it. A
// voice by itself is worth nothing: three players who say the same thing for
// the same reason are one reason.
import { lastNight } from './bluff.ts';
import { pickOne } from './draw.ts';
import { daysTogether, facts, heardBy } from './hearing.ts';
import { TELL_TEXT } from './tells.ts';
import type { Scales, Thought } from './think.ts';
import type {
  Draw,
  Ground,
  PublicRecord,
  Result,
  Sight,
  Skill,
  Spoken,
} from './types.ts';

type Names = (id: string) => string;

/** The reason as it is said aloud, after "I think Mara is the Horror". */
export function groundText(g: Ground, by: string, name: Names): string {
  switch (g.kind) {
    case 'result':
      return g.by === by
        ? `, because of what I learned on night ${g.night}`
        : `, because of what ${name(g.by)} learned on night ${g.night}`;
    case 'clash':
      if (g.with === by)
        return ', because what they say does not fit what I know';
      return g.with
        ? `, because they and ${name(g.with)} cannot both be telling the truth`
        : ', because what they say cannot all be true';
    case 'vote':
      return `, because of what they did in the vote on ${name(g.on)}`;
    case 'tell':
      return `, because they ${TELL_TEXT[g.tell]}`;
    case 'silent':
      return ', because they have not said what their role is';
    case 'close':
      return `, because they keep talking to ${name(g.to)} alone`;
    case 'hunch':
      return ', but it is only a hunch';
    case 'voice':
      return `, as ${name(g.of)} does`;
  }
}

/** Two accusations of one player with the same key rest on one thing. */
export function groundKey(g: Ground): string {
  switch (g.kind) {
    case 'result':
      return `result ${g.by} ${g.night}`;
    case 'clash':
      return `clash ${g.with ?? ''}`;
    case 'vote':
      return `vote ${g.on}`;
    case 'tell':
      return `tell ${g.tell}`;
    case 'close':
      return `close ${g.to}`;
    // Ten hunches are a hunch.
    case 'silent':
    case 'hunch':
    case 'voice':
      return g.kind;
  }
}

/** Whether a result has nothing to hold against somebody. */
export function clears(r: Result, id: string): boolean {
  switch (r.ability) {
    case 'detective':
      return !r.yes || !r.seats.includes(id);
    case 'judge':
      return !r.seats.includes(id);
    case 'watchman':
      return !r.visitors.includes(id);
    case 'tracker':
      return r.seat !== id || !r.visited.length;
    case 'hoflibrarian':
    case 'teacher':
    case 'mayor':
    case 'carpenter':
      // Whom these speak against depends on what everybody has claimed.
      return false;
    default:
      return true;
  }
}
/** What a player has heard so far that a reason can be held against. */
type Heard = {
  /** What was told of each player's night, by themselves. */
  results: Map<string, Result[]>;
  /** Who said before the whole table what their role is. */
  roles: Set<string>;
  /** Whom this player has accused. */
  accused: Set<string>;
};
const nothing = (): Heard => ({
  results: new Map(),
  roles: new Set(),
  accused: new Set(),
});
function hear(h: Heard, me: string, { by, claim, with: inside }: Spoken) {
  if (claim.kind === 'result') {
    const key = `${by} ${claim.night}`;
    h.results.set(key, [...(h.results.get(key) ?? []), claim.result]);
  } else if (claim.kind === 'role' && !inside) h.roles.add(by);
  else if (claim.kind === 'accuse' && by === me) h.accused.add(claim.target);
}
/**
 * Whether a player who heard all this can tell that the reason given against
 * `target` is not true. They may simply not know.
 */
function untrue(
  g: Ground,
  target: string,
  me: string,
  heard: Heard,
  record: Pick<PublicRecord, 'ballots' | 'together'>,
): boolean {
  switch (g.kind) {
    case 'result': {
      const known = heard.results.get(`${g.by} ${g.night}`);
      // Nobody can have heard of my night from anybody but me.
      return known ? known.every((r) => clears(r, target)) : g.by === me;
    }
    case 'vote':
      return !record.ballots.some(
        (b) =>
          b.target === g.on &&
          (b.by === target || typeof b.votes[target] === 'boolean'),
      );
    case 'silent':
      return heard.roles.has(target);
    case 'close':
      return !daysTogether(record, target, g.to);
    case 'voice':
      return g.of === me && !heard.accused.has(target);
    default:
      return false;
  }
}

// ---------------------------------------------------- whoever hears it

/** Results only an able player can read without being told what they mean. */
const HARD = ['watchman', 'tracker', 'judge'];

/**
 * What every accusation the seat heard is worth to it. Each reason counts
 * once for each player it is held against, however many give it.
 */
export function accusations(s: Scales) {
  const { spoken } = s.record;
  const all = nothing();
  for (const line of s.facts) hear(all, s.me, line);
  const reads = (g: Ground & { kind: 'result' }) =>
    all.results
      .get(`${g.by} ${g.night}`)
      ?.some((r) => s.use.doubt || !HARD.includes(r.ability));
  const worth = (by: string, target: string, g: Ground): number => {
    switch (g.kind) {
      // The reason is somebody else's. Whoever goes along adds nothing to it.
      case 'voice':
        return 0;
      case 'hunch':
        return s.use.hunch;
      case 'result':
        // Whoever has heard the result itself made what they could of it.
        return reads(g)
          ? 0
          : s.use.results * Math.min(s.trust(g.by), s.trust(by));
      case 'clash':
        // Two stories told in private are seen only by whoever heard both.
        if (!g.with && s.use.doubt && !s.clashing(target))
          return 0.35 * s.trust(by);
        return s.use.notice;
      default:
        // The able see all of this for themselves.
        return s.use.notice;
    }
  };
  type Counted = { target: string; weight: number; by: string; g: Ground };
  const reasons = new Map<string, Counted>();
  const given = new Set<string>();
  const first = (key: string) => !given.has(key) && !!given.add(key);
  /** Whether the seat knows of it by itself. If not, all it has is the word of
   * whoever gave the reason. */
  const seen = (target: string, g: Ground) =>
    g.kind === 'result'
      ? all.results.has(`${g.by} ${g.night}`)
      : g.kind === 'clash' && !g.with
        ? s.clashing(target)
        : g.kind !== 'hunch';
  const sofar = nothing();
  for (const [i, line] of spoken.entries()) {
    hear(sofar, s.me, s.facts[i]);
    const { by, claim } = line;
    if (by === s.me || !('target' in claim) || claim.target === by) continue;
    const { target } = claim;
    if (claim.kind === 'defend' && first(`for ${target}`))
      s.add(
        target,
        -s.use.hunch / 2,
        -s.use.hunch / 2,
        `${s.name(by)} speaks up for them`,
      );
    if (claim.kind !== 'accuse') continue;
    // A game from before reasons were given has none.
    const g: Ground = claim.ground ?? { kind: 'hunch' };
    const key = `${target} ${groundKey(g)}`;
    if (!first(`${by} ${key}`)) continue;
    if (untrue(g, target, s.me, sofar, s.record)) {
      caught(s, by, target);
      continue;
    }
    if (target === s.me) {
      againstMe(s, by, g);
      continue;
    }
    const weight = worth(by, target, g);
    if (weight > (reasons.get(key)?.weight ?? 0))
      reasons.set(key, { target, weight, by, g });
  }
  for (const { target, weight, by, g } of reasons.values())
    s.add(target, weight, weight, heardText(s, by, g), {
      ground: seen(target, g) ? g : { kind: 'voice', of: by },
      ...(g.kind !== 'result' && { slight: true }),
    });
}
function heardText(s: Scales, by: string, g: Ground): string {
  if (g.kind === 'result')
    return `${s.name(g.by)}’s result of night ${g.night} speaks against them`;
  return g.kind === 'hunch'
    ? `${s.name(by)} has a hunch about them`
    : `${s.name(by)} says ${groundText(g, by, s.name).replace(/^, because /, '')}`;
}
function caught(s: Scales, by: string, target: string) {
  const sure = Math.min(1, s.use.claims);
  s.add(
    by,
    0.1 + 0.5 * sure,
    0.2 + 0.9 * sure,
    `gave a reason against ${target === s.me ? 'me' : s.name(target)} that is not true`,
    { ground: { kind: 'clash' } },
  );
}
function againstMe(s: Scales, by: string, g: Ground) {
  // Whoever has only a hunch, or goes along with others, may mean no harm.
  const own = g.kind === 'voice' || g.kind === 'hunch' ? 0.5 : 1;
  s.add(
    by,
    0.25 * own,
    0.4 * own,
    `${s.name(by)} accuses me, and I know I am not the Horror`,
    { ground: { kind: 'clash', with: s.me } },
  );
}

// ---------------------------------------------------- whoever says it

/** How often an Evil player gives a reason that others can check. */
const RASH: Record<Skill, number> = {
  New: 0.3,
  Casual: 0.15,
  Skilled: 0.05,
  Expert: 0,
};
/** The strongest thing that speaks against a seat, with the reason for it. */
export const ownGround = (t: Thought, seat: string): Ground =>
  t.why[seat]?.find((r) => r.weight > 0)?.ground ?? { kind: 'hunch' };

/**
 * The reason a player gives who wants somebody executed for another: what
 * does speak against them, or something made up. Able ones make up only what
 * nobody can check.
 */
export function pretext(
  sight: Sight,
  thought: Thought,
  draw: Draw,
  target: string,
): Ground {
  const { mind, open } = sight;
  const label = (l: string) => draw(`pretext ${target} ${l}`);
  if (label('rash') < RASH[mind.cpu.skill]) {
    const voted = open.ballots.map((b) => b.target).filter((x) => x !== target);
    const learns = Object.keys(thought.claims).filter(
      (id) => id !== target && !mind.mates.includes(id) && id !== mind.boss,
    );
    const night = lastNight(sight);
    const made: Ground[] = [
      ...voted.map((on): Ground => ({ kind: 'vote', on })),
      ...(night ? learns : []).map((by): Ground => ({
        kind: 'result',
        by,
        night,
      })),
    ];
    if (made.length) return pickOne(made, label('which'));
  }
  const real = ownGround(thought, target);
  if (real.kind !== 'hunch') return real;
  const own = mind.made.findLast(
    ({ result }) => !VAGUE.includes(result.ability) && !clears(result, target),
  );
  return own ? { kind: 'result', by: mind.seat, night: own.night } : real;
}
/** Results that say nothing of one player by themselves. */
const VAGUE = ['mayor', 'carpenter', 'hoflibrarian', 'teacher'];

/** Whether a player made up the reason they give. */
export function invented(
  { mind, open }: Pick<Sight, 'mind' | 'open'>,
  target: string,
  g: Ground,
): boolean {
  const heard = nothing();
  for (const line of facts(heardBy({ mind, open })))
    // What they said of their own night may be made up, too.
    if (line.by !== mind.seat || line.claim.kind !== 'result')
      hear(heard, mind.seat, line);
  for (const { night, result } of mind.results) {
    const key = `${mind.seat} ${night}`;
    heard.results.set(key, [...(heard.results.get(key) ?? []), result]);
  }
  return g.kind === 'result' && !heard.results.has(`${g.by} ${g.night}`)
    ? true
    : untrue(g, target, mind.seat, heard, open);
}
